const { createHash, randomBytes } = require('node:crypto');
const neon = require('../neon');
const { errorHTTP } = require('./armaController');
const { validarCuenta, normalizarEmail } = require('../utils/validarCuenta');
const { actualizarPassword } = require('../utils/password');
const { enviarCorreo, construirEnlace } = require('../services/correo');
const plantillas = require('../services/plantillasCorreo');

const NO_DISPONIBLE = 'Servicio de autenticación no disponible temporalmente.';
const MENSAJE_RECUPERAR = 'Si el correo está registrado, te enviaremos un enlace para restablecer la contraseña.';
const ERROR_ENLACE = 'El enlace no es válido o ya venció. Solicita uno nuevo.';

function hashearToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function consultar(sql, params, cliente = neon) {
  try {
    return await cliente.query(sql, params);
  } catch {
    throw errorHTTP(503, NO_DISPONIBLE);
  }
}

async function ejecutarEnTransaccion(operacion) {
  if (typeof neon.pool?.connect !== 'function') throw errorHTTP(503, NO_DISPONIBLE);
  let client;
  try {
    client = await neon.pool.connect();
  } catch {
    throw errorHTTP(503, NO_DISPONIBLE);
  }
  try {
    await consultar('BEGIN', undefined, client);
    const resultado = await operacion(client);
    await consultar('COMMIT', undefined, client);
    return resultado;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Si la conexión falló, se preserva el error original.
    }
    throw error;
  } finally {
    client.release();
  }
}

async function recuperar(req, res) {
  const email = req.body?.email;
  if (typeof email !== 'string') throw errorHTTP(400, 'Ingresa un correo electrónico válido.');
  const emailNormalizado = normalizarEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalizado) || emailNormalizado.length > 254) {
    throw errorHTTP(400, 'Ingresa un correo electrónico válido.');
  }

  const resultado = await consultar(
    'SELECT id, nombre, email FROM usuarios WHERE email = $1 AND cuenta_activa = true',
    [emailNormalizado]
  );
  const cuenta = resultado.rows?.[0];

  if (cuenta) {
    await consultar(
      'UPDATE recuperaciones_password SET usado_en = now() WHERE usuario_id = $1 AND usado_en IS NULL',
      [cuenta.id]
    );

    const token = randomBytes(32).toString('hex');
    const tokenHash = hashearToken(token);

    await consultar(
      "INSERT INTO recuperaciones_password (usuario_id, token_hash, vence_en) VALUES ($1, $2, now() + interval '30 minutes')",
      [cuenta.id, tokenHash]
    );

    const enlace = construirEnlace(`/restablecer?token=${token}`);
    const { asunto, html, texto } = plantillas.recuperacion({ nombre: cuenta.nombre, enlace });
    await enviarCorreo({ para: cuenta.email, nombre: cuenta.nombre, asunto, html, texto });
  }

  res.json({ success: true, data: { message: MENSAJE_RECUPERAR } });
}

async function restablecer(req, res) {
  const { token, password } = req.body || {};
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
    throw errorHTTP(400, ERROR_ENLACE);
  }

  const tokenHash = hashearToken(token);
  const resultado = await consultar(
    `SELECT r.id, r.usuario_id, u.email, u.nombre
     FROM recuperaciones_password r
     JOIN usuarios u ON u.id = r.usuario_id
     WHERE r.token_hash = $1
       AND r.usado_en IS NULL
       AND r.vence_en > now()
       AND u.cuenta_activa = true`,
    [tokenHash]
  );
  const registro = resultado.rows?.[0];
  if (!registro) throw errorHTTP(400, ERROR_ENLACE);

  const problema = validarCuenta({ email: registro.email, password });
  if (problema) throw errorHTTP(400, problema);

  await ejecutarEnTransaccion(async client => {
    try {
      await actualizarPassword(registro.usuario_id, password, client);
    } catch (error) {
      if (error.status) throw error;
      throw errorHTTP(503, NO_DISPONIBLE);
    }
    await consultar(
      'UPDATE recuperaciones_password SET usado_en = now() WHERE id = $1',
      [registro.id],
      client
    );
    await consultar(
      'UPDATE recuperaciones_password SET usado_en = now() WHERE usuario_id = $1 AND usado_en IS NULL',
      [registro.usuario_id],
      client
    );
  });

  const { asunto, html, texto } = plantillas.passwordCambiada({ nombre: registro.nombre, fecha: new Date() });
  await enviarCorreo({ para: registro.email, nombre: registro.nombre, asunto, html, texto });

  res.json({ success: true, data: { message: 'Contraseña actualizada. Ya puedes iniciar sesión.' } });
}

module.exports = { recuperar, restablecer, hashearToken };