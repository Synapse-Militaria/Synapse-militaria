const neon = require('../neon');
const { errorHTTP, verificarPassword } = require('./armaController');
const { validarCuenta } = require('../utils/validarCuenta');
const { actualizarPassword } = require('../utils/password');
const { enviarCorreo } = require('../services/correo');
const plantillas = require('../services/plantillasCorreo');

const NO_DISPONIBLE = 'Servicio de autenticación no disponible temporalmente.';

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

async function cambiarPassword(req, res) {
  const { password_actual, password_nueva } = req.body || {};
  if (
    typeof password_actual !== 'string' ||
    typeof password_nueva !== 'string' ||
    !password_actual ||
    !password_nueva
  ) {
    throw errorHTTP(400, 'Ingresa tu contraseña actual y la nueva.');
  }

  const resultado = await consultar(
    'SELECT id, email, nombre, password_hash FROM usuarios WHERE id = $1 AND cuenta_activa = true',
    [req.usuario.id]
  );
  const cuenta = resultado.rows?.[0];
  if (!cuenta) throw errorHTTP(401, 'La sesión venció. Inicia sesión nuevamente.');

  const coincide = await verificarPassword(password_actual, cuenta.password_hash);
  if (!coincide) throw errorHTTP(400, 'La contraseña actual no es correcta.');

  const problema = validarCuenta({ email: cuenta.email, password: password_nueva });
  if (problema) throw errorHTTP(400, problema);

  if (password_nueva === password_actual) {
    throw errorHTTP(400, 'La nueva contraseña debe ser distinta de la actual.');
  }

  await ejecutarEnTransaccion(async client => {
    try {
      await actualizarPassword(cuenta.id, password_nueva, client);
    } catch (error) {
      if (error.status) throw error;
      throw errorHTTP(503, NO_DISPONIBLE);
    }
    await consultar(
      'UPDATE recuperaciones_password SET usado_en = now() WHERE usuario_id = $1 AND usado_en IS NULL',
      [cuenta.id],
      client
    );
  });

  const { asunto, html, texto } = plantillas.passwordCambiada({ nombre: cuenta.nombre, fecha: new Date() });
  await enviarCorreo({ para: cuenta.email, nombre: cuenta.nombre, asunto, html, texto });

  res.json({ success: true, data: { message: 'Contraseña actualizada.' } });
}

module.exports = { cambiarPassword };
