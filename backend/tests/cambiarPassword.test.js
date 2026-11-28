const { test, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const neon = require('../neon');
const { app } = require('../app');
const { crearHash, verificarPassword } = require('../controllers/armaController');
const { firmarToken } = require('../config/jwt');

// Ninguna prueba llama a una base de datos real ni a Brevo.
const fetchOriginal = globalThis.fetch;
const poolOriginal = neon.pool;
const VARIABLES = ['NODE_ENV', 'BREVO_API_KEY', 'CORREO_REMITENTE'];

const CLAVE_ACTUAL = 'Clave-Actual-Segura-2026!';
const CLAVE_NUEVA = 'Clave-Nueva-Segura-2026!';
const EMAIL_USUARIO = 'ana.archivo@synapse-militaria.cl';

let server;
let base;
let envOriginal;
let hashActual;

before(async () => {
  hashActual = await crearHash(CLAVE_ACTUAL);
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise(resolve => server.close(resolve)));

beforeEach(() => {
  envOriginal = Object.fromEntries(VARIABLES.map(nombre => [nombre, process.env[nombre]]));
  process.env.NODE_ENV = 'test';
  delete process.env.BREVO_API_KEY;
  delete process.env.CORREO_REMITENTE;
  neon.pool = {};
  // Falla si algo intenta llamar a un servicio externo (como Brevo).
  mock.method(globalThis, 'fetch', async (url, opciones) => {
    if (typeof url === 'string' && url.startsWith(base)) {
      return fetchOriginal(url, opciones);
    }
    throw new Error(`No se esperaba ninguna llamada externa: ${url}`);
  });
});

afterEach(() => {
  mock.restoreAll();
  neon.pool = poolOriginal;
  for (const [nombre, valor] of Object.entries(envOriginal)) {
    if (valor === undefined) delete process.env[nombre];
    else process.env[nombre] = valor;
  }
});

function simularNeon({ falloConsulta = false, falloEnSelectCuenta = false, falloEnUpdate = false, sinPool = false } = {}) {
  const usuarios = [
    { id: 1, nombre: 'Ana Archivo', email: EMAIL_USUARIO, rol: 'Usuario', password_hash: hashActual, cuenta_activa: true },
  ];
  const tokens = [
    { id: 10, usuario_id: 1, usado_en: null },
    { id: 11, usuario_id: 1, usado_en: null },
    { id: 12, usuario_id: 99, usado_en: null },
  ];
  const consultasCliente = [];
  const releases = [];

  async function ejecutar(sql, params = [], estado) {
    if (falloConsulta) throw new Error('connect ECONNREFUSED 10.0.0.5:5432 detalle interno');
    const uLista = estado.usuarios;
    const tLista = estado.tokens;

    if (sql.includes('SELECT u.id, u.nombre, u.email, r.nombre AS rol FROM usuarios u JOIN roles r')) {
      return {
        rows: uLista
          .filter(u => u.id === params[0] && u.cuenta_activa)
          .map(({ id, nombre, email, rol }) => ({ id, nombre, email, rol })),
      };
    }

    if (sql.includes('SELECT id, email, nombre, password_hash FROM usuarios WHERE id = $1 AND cuenta_activa = true')) {
      if (falloEnSelectCuenta) throw new Error('terminating connection due to administrator command');
      return {
        rows: uLista
          .filter(u => u.id === params[0] && u.cuenta_activa)
          .map(({ id, email, nombre, password_hash }) => ({ id, email, nombre, password_hash })),
      };
    }

    if (sql === 'UPDATE usuarios SET password_hash = $1 WHERE id = $2') {
      if (falloEnUpdate && estado.enTransaccion) {
        throw new Error('terminating connection due to administrator command');
      }
      const usuario = uLista.find(u => u.id === params[1]);
      if (usuario) usuario.password_hash = params[0];
      return { rowCount: usuario ? 1 : 0 };
    }

    if (sql.startsWith('UPDATE recuperaciones_password SET usado_en = now() WHERE usuario_id = $1 AND usado_en IS NULL')) {
      const ahora = new Date();
      for (const item of tLista) {
        if (item.usuario_id === params[0] && item.usado_en === null) item.usado_en = ahora;
      }
      return { rows: [] };
    }

    throw new Error(`Consulta no esperada en la prueba: ${sql}`);
  }

  const consulta = mock.method(neon, 'query', (sql, params = []) =>
    ejecutar(sql, params, { usuarios, tokens, enTransaccion: false })
  );

  neon.pool = sinPool ? null : {
    connect: mock.fn(async () => {
      if (falloConsulta) throw new Error('connect ECONNREFUSED 10.0.0.5:5432 detalle interno');
      const release = mock.fn();
      releases.push(release);
      let copiaUsuarios = null;
      let copiaTokens = null;
      return {
        query: mock.fn(async (sql, params = []) => {
          consultasCliente.push(sql);
          if (sql === 'BEGIN') {
            copiaUsuarios = usuarios.map(u => ({ ...u }));
            copiaTokens = tokens.map(t => ({ ...t }));
            return { rows: [] };
          }
          if (sql === 'COMMIT') {
            usuarios.splice(0, usuarios.length, ...copiaUsuarios);
            tokens.splice(0, tokens.length, ...copiaTokens);
            return { rows: [] };
          }
          if (sql === 'ROLLBACK') {
            copiaUsuarios = null;
            copiaTokens = null;
            return { rows: [] };
          }
          return ejecutar(sql, params, { usuarios: copiaUsuarios, tokens: copiaTokens, enTransaccion: true });
        }),
        release,
      };
    }),
  };

  return { consulta, usuarios, tokens, consultasCliente, releases };
}

function tokenDeUsuario(usuario = { id: 1, email: EMAIL_USUARIO, rol: 'Usuario' }) {
  return firmarToken(usuario).token;
}

async function pedir(ruta, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const respuesta = await fetchOriginal(`${base}${ruta}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const texto = await respuesta.text();
  return { status: respuesta.status, texto, json: JSON.parse(texto) };
}

test('POST /api/auth/cambiar-password actualiza el hash, invalida tokens pendientes y hace COMMIT sin devolver hash ni token', async () => {
  const { usuarios, tokens, consultasCliente, releases } = simularNeon();
  const jwt = tokenDeUsuario();

  const { status, texto, json } = await pedir('/api/auth/cambiar-password', {
    password_actual: CLAVE_ACTUAL,
    password_nueva: CLAVE_NUEVA,
  }, jwt);

  assert.equal(status, 200);
  assert.deepEqual(json, { success: true, data: { message: 'Contraseña actualizada.' } });
  assert.equal(json.data.token, undefined);
  assert.equal(json.data.password_hash, undefined);
  assert.ok(!texto.includes('scrypt:'));
  assert.ok(!texto.includes(CLAVE_ACTUAL));
  assert.ok(!texto.includes(CLAVE_NUEVA));

  assert.notEqual(usuarios[0].password_hash, hashActual);
  assert.match(usuarios[0].password_hash, /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/);
  assert.equal(await verificarPassword(CLAVE_NUEVA, usuarios[0].password_hash), true);
  assert.equal(await verificarPassword(CLAVE_ACTUAL, usuarios[0].password_hash), false);

  assert.ok(tokens[0].usado_en instanceof Date);
  assert.ok(tokens[1].usado_en instanceof Date);
  assert.equal(tokens[2].usado_en, null, 'no debe tocar tokens de otras cuentas');
  assert.equal(consultasCliente[0], 'BEGIN');
  assert.equal(consultasCliente.at(-1), 'COMMIT');
  assert.equal(releases.length, 1);
  assert.equal(releases[0].mock.callCount(), 1);
});

test('POST /api/auth/cambiar-password responde 400 sin cambios si la contraseña actual no es correcta', async () => {
  const { usuarios, tokens, consultasCliente } = simularNeon();
  const jwt = tokenDeUsuario();

  const { status, json } = await pedir('/api/auth/cambiar-password', {
    password_actual: 'Clave-Equivocada-2026!',
    password_nueva: CLAVE_NUEVA,
  }, jwt);

  assert.equal(status, 400);
  assert.equal(json.success, false);
  assert.equal(json.message, 'La contraseña actual no es correcta.');
  assert.equal(usuarios[0].password_hash, hashActual);
  assert.equal(tokens[0].usado_en, null);
  assert.equal(consultasCliente.length, 0);
});

test('POST /api/auth/cambiar-password responde 400 si la nueva contraseña no cumple las reglas', async () => {
  const { usuarios, consultasCliente } = simularNeon();
  const jwt = tokenDeUsuario();

  for (const [password_nueva, esperado] of [
    ['corta', /entre 12 y 128 caracteres/],
    ['Admin123', /no puede ser admin123/],
    ['xx-ANA.ARCHIVO-2026', /parte del correo antes de la @/],
  ]) {
    const { status, json } = await pedir('/api/auth/cambiar-password', {
      password_actual: CLAVE_ACTUAL,
      password_nueva,
    }, jwt);
    assert.equal(status, 400, password_nueva);
    assert.match(json.message, esperado);
  }

  assert.equal(usuarios[0].password_hash, hashActual);
  assert.equal(consultasCliente.length, 0);
});

test('POST /api/auth/cambiar-password responde 400 si la nueva contraseña es igual a la actual', async () => {
  const { usuarios, consultasCliente } = simularNeon();
  const jwt = tokenDeUsuario();

  const { status, json } = await pedir('/api/auth/cambiar-password', {
    password_actual: CLAVE_ACTUAL,
    password_nueva: CLAVE_ACTUAL,
  }, jwt);

  assert.equal(status, 400);
  assert.equal(json.success, false);
  assert.equal(json.message, 'La nueva contraseña debe ser distinta de la actual.');
  assert.equal(usuarios[0].password_hash, hashActual);
  assert.equal(consultasCliente.length, 0);
});

test('POST /api/auth/cambiar-password responde 400 si faltan datos o no son texto', async () => {
  const { usuarios, consultasCliente } = simularNeon();
  const jwt = tokenDeUsuario();

  for (const body of [
    {},
    { password_actual: CLAVE_ACTUAL },
    { password_nueva: CLAVE_NUEVA },
    { password_actual: '', password_nueva: CLAVE_NUEVA },
    { password_actual: CLAVE_ACTUAL, password_nueva: '' },
    { password_actual: 123456, password_nueva: CLAVE_NUEVA },
    { password_actual: CLAVE_ACTUAL, password_nueva: ['clave'] },
  ]) {
    const { status, json } = await pedir('/api/auth/cambiar-password', body, jwt);
    assert.equal(status, 400, JSON.stringify(body));
    assert.equal(json.success, false);
    assert.equal(json.message, 'Ingresa tu contraseña actual y la nueva.');
  }

  assert.equal(usuarios[0].password_hash, hashActual);
  assert.equal(consultasCliente.length, 0);
});

test('POST /api/auth/cambiar-password responde 401 sin token', async () => {
  const { consulta } = simularNeon();

  const { status, json } = await pedir('/api/auth/cambiar-password', {
    password_actual: CLAVE_ACTUAL,
    password_nueva: CLAVE_NUEVA,
  });

  assert.equal(status, 401);
  assert.equal(json.success, false);
  assert.equal(consulta.mock.callCount(), 0);
});

test('POST /api/auth/cambiar-password hace ROLLBACK y llama a release() si falla el UPDATE', async () => {
  const { usuarios, tokens, consultasCliente, releases } = simularNeon({ falloEnUpdate: true });
  const jwt = tokenDeUsuario();

  const { status, texto, json } = await pedir('/api/auth/cambiar-password', {
    password_actual: CLAVE_ACTUAL,
    password_nueva: CLAVE_NUEVA,
  }, jwt);

  assert.equal(status, 503);
  assert.equal(json.success, false);
  assert.equal(json.message, 'Servicio de autenticación no disponible temporalmente.');
  assert.ok(!/administrator command|detalle interno/.test(texto));
  assert.equal(consultasCliente[0], 'BEGIN');
  assert.equal(consultasCliente.at(-1), 'ROLLBACK');
  assert.equal(releases.length, 1);
  assert.equal(releases[0].mock.callCount(), 1);
  assert.equal(usuarios[0].password_hash, hashActual);
  assert.equal(tokens[0].usado_en, null);
});

test('POST /api/auth/cambiar-password responde 503 sin detalles internos si Postgres está caído o sin NEON_URI', async () => {
  const jwt = tokenDeUsuario();

  simularNeon({ falloConsulta: true });
  const caidoAuth = await pedir('/api/auth/cambiar-password', {
    password_actual: CLAVE_ACTUAL,
    password_nueva: CLAVE_NUEVA,
  }, jwt);
  assert.equal(caidoAuth.status, 503);
  assert.equal(caidoAuth.json.message, 'Servicio de autenticación no disponible temporalmente.');
  assert.ok(!/ECONNREFUSED|10\.0\.0\.5|detalle interno/.test(caidoAuth.texto));

  mock.restoreAll();
  simularNeon({ falloEnSelectCuenta: true });
  const caidoCuenta = await pedir('/api/auth/cambiar-password', {
    password_actual: CLAVE_ACTUAL,
    password_nueva: CLAVE_NUEVA,
  }, jwt);
  assert.equal(caidoCuenta.status, 503);
  assert.equal(caidoCuenta.json.message, 'Servicio de autenticación no disponible temporalmente.');
  assert.ok(!/administrator command/.test(caidoCuenta.texto));

  mock.restoreAll();
  simularNeon({ sinPool: true });
  const sinPool = await pedir('/api/auth/cambiar-password', {
    password_actual: CLAVE_ACTUAL,
    password_nueva: CLAVE_NUEVA,
  }, jwt);
  assert.equal(sinPool.status, 503);
  assert.equal(sinPool.json.message, 'Servicio de autenticación no disponible temporalmente.');
});

test('POST /api/auth/cambiar-password tiene su propio limitador separado de login', async () => {
  process.env.NODE_ENV = 'production-simulada';
  const { consulta } = simularNeon();

  for (let i = 0; i < 5; i += 1) {
    assert.equal((await pedir('/api/auth/cambiar-password', {})).status, 401);
  }

  const bloqueado = await pedir('/api/auth/cambiar-password', {});
  assert.equal(bloqueado.status, 429);

  // Login usa su propia instancia y no queda bloqueado.
  const login = await pedir('/api/auth/login', {});
  assert.equal(login.status, 400);
  assert.equal(consulta.mock.callCount(), 0);
});
