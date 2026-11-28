const { test, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const neon = require('../neon');
const { app } = require('../app');
const { crearHash } = require('../controllers/armaController');
const { firmarToken } = require('../config/jwt');
const plantillas = require('../services/plantillasCorreo');

// Ninguna prueba llama a Brevo ni a una base de datos real.
const fetchOriginal = globalThis.fetch;
const poolOriginal = neon.pool;
const VARIABLES = ['BREVO_API_KEY', 'CORREO_REMITENTE', 'URL_PUBLICA', 'NODE_ENV'];

const CLAVE_BREVO_FICTICIA = 'xkeysib-ficticia-solo-pruebas-000000';
const REMITENTE_PRUEBA = 'no-responder@ejemplo.cl';
const URL_PUBLICA_PRUEBA = 'https://ejemplo.vercel.app/';
const EMAIL_USUARIO = 'ana.archivo@synapse-militaria.cl';
const CLAVE_ACTUAL = 'Clave-Actual-Segura-2026!';
const CLAVE_NUEVA = 'Clave-Nueva-Segura-2026!';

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
  process.env.BREVO_API_KEY = CLAVE_BREVO_FICTICIA;
  process.env.CORREO_REMITENTE = REMITENTE_PRUEBA;
  process.env.URL_PUBLICA = URL_PUBLICA_PRUEBA;
  process.env.NODE_ENV = 'test';
  neon.pool = {};
});

afterEach(() => {
  mock.restoreAll();
  neon.pool = poolOriginal;
  for (const [nombre, valor] of Object.entries(envOriginal)) {
    if (valor === undefined) delete process.env[nombre];
    else process.env[nombre] = valor;
  }
});

function sha256(texto) {
  return createHash('sha256').update(texto).digest('hex');
}

function simularBrevo({ status = 201, error = null, eventos = null } = {}) {
  const envios = [];
  mock.method(globalThis, 'fetch', async (url, opciones) => {
    if (typeof url === 'string' && url.startsWith(base)) {
      return fetchOriginal(url, opciones);
    }
    if (eventos) eventos.push('BREVO');
    envios.push({ url, opciones, body: opciones?.body ? JSON.parse(opciones.body) : null });
    if (error) throw error;
    return new Response(JSON.stringify({ messageId: 'simulado' }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  return envios;
}

function simularNeon({ falloEnUpdate = false, eventos = null } = {}) {
  const usuarios = [
    { id: 1, nombre: 'Ana Archivo', email: EMAIL_USUARIO, rol: 'Usuario', password_hash: hashActual, cuenta_activa: true },
  ];
  const tokens = [];

  async function ejecutar(sql, params = [], estado) {
    const uLista = estado.usuarios;
    const tLista = estado.tokens;

    if (sql === 'SELECT id FROM roles WHERE nombre = $1') {
      return { rows: params[0] === 'Usuario' ? [{ id: 3 }] : [] };
    }

    if (sql.startsWith('INSERT INTO usuarios')) {
      const [nombre, email, password_hash] = params;
      const fila = { id: uLista.length + 1, nombre, email, rol: 'Usuario', password_hash, cuenta_activa: true };
      uLista.push(fila);
      return { rows: [{ id: fila.id, nombre, email }] };
    }

    if (sql.includes('SELECT u.id, u.nombre, u.email, r.nombre AS rol FROM usuarios u JOIN roles r')) {
      return {
        rows: uLista
          .filter(u => u.id === params[0] && u.cuenta_activa)
          .map(({ id, nombre, email, rol }) => ({ id, nombre, email, rol })),
      };
    }

    if (sql.includes('SELECT id, email, nombre, password_hash FROM usuarios WHERE id = $1 AND cuenta_activa = true')) {
      return {
        rows: uLista
          .filter(u => u.id === params[0] && u.cuenta_activa)
          .map(({ id, email, nombre, password_hash }) => ({ id, email, nombre, password_hash })),
      };
    }

    if (sql.includes('FROM recuperaciones_password r') && sql.includes('JOIN usuarios u')) {
      const ahora = Date.now();
      const fila = tLista.find(item => item.token_hash === params[0] && item.usado_en === null && item.vence_en.getTime() > ahora);
      if (!fila) return { rows: [] };
      const usuario = uLista.find(u => u.id === fila.usuario_id && u.cuenta_activa);
      if (!usuario) return { rows: [] };
      return { rows: [{ id: fila.id, usuario_id: fila.usuario_id, email: usuario.email, nombre: usuario.nombre }] };
    }

    if (sql === 'UPDATE usuarios SET password_hash = $1 WHERE id = $2') {
      if (falloEnUpdate && estado.enTransaccion) {
        throw new Error('terminating connection due to administrator command');
      }
      const usuario = uLista.find(u => u.id === params[1]);
      if (usuario) usuario.password_hash = params[0];
      return { rowCount: usuario ? 1 : 0 };
    }

    if (sql.startsWith('UPDATE recuperaciones_password SET usado_en = now()')) {
      const ahora = new Date();
      for (const item of tLista) {
        if (sql.includes('WHERE id = $1') && item.id === params[0]) item.usado_en = ahora;
        if (sql.includes('WHERE usuario_id = $1') && item.usuario_id === params[0] && item.usado_en === null) item.usado_en = ahora;
      }
      return { rows: [] };
    }

    throw new Error(`Consulta no esperada en la prueba: ${sql}`);
  }

  mock.method(neon, 'query', (sql, params = []) =>
    ejecutar(sql, params, { usuarios, tokens, enTransaccion: false })
  );

  neon.pool = {
    connect: mock.fn(async () => {
      let copiaUsuarios = null;
      let copiaTokens = null;
      return {
        query: mock.fn(async (sql, params = []) => {
          if (sql === 'BEGIN') {
            if (eventos) eventos.push('BEGIN');
            copiaUsuarios = usuarios.map(u => ({ ...u }));
            copiaTokens = tokens.map(t => ({ ...t }));
            return { rows: [] };
          }
          if (sql === 'COMMIT') {
            if (eventos) eventos.push('COMMIT');
            usuarios.splice(0, usuarios.length, ...copiaUsuarios);
            tokens.splice(0, tokens.length, ...copiaTokens);
            return { rows: [] };
          }
          if (sql === 'ROLLBACK') {
            if (eventos) eventos.push('ROLLBACK');
            copiaUsuarios = null;
            copiaTokens = null;
            return { rows: [] };
          }
          return ejecutar(sql, params, { usuarios: copiaUsuarios, tokens: copiaTokens, enTransaccion: true });
        }),
        release: mock.fn(),
      };
    }),
  };

  return { usuarios, tokens };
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

// --- Plantillas ---

test('plantilla bienvenida escapa el nombre e incluye rango Soldado, enlace y texto plano', () => {
  const { asunto, html, texto } = plantillas.bienvenida({
    nombre: '<script>alert("x")</script> & \'Ana\'',
  });

  assert.ok(asunto.length > 0);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;Ana&#39;'));
  assert.ok(html.includes('Soldado (Usuario)'));
  assert.ok(html.includes('https://ejemplo.vercel.app'));
  assert.ok(!html.includes('https://ejemplo.vercel.app/'));
  assert.ok(texto.includes('Soldado (Usuario)'));
  assert.ok(texto.includes('https://ejemplo.vercel.app'));
});

test('plantilla passwordCambiada escapa el nombre, muestra fecha en es-CL (America/Santiago), enlace /ingresar y texto plano', () => {
  // 2026-07-15T18:30:00Z corresponde a 15-07-2026 14:30 en America/Santiago (UTC-4).
  const fecha = new Date('2026-07-15T18:30:00.000Z');
  const { asunto, html, texto } = plantillas.passwordCambiada({
    nombre: '<b>Ana</b> & "Test"',
    fecha,
  });

  assert.ok(asunto.length > 0);
  assert.ok(!html.includes('<b>'));
  assert.ok(html.includes('&lt;b&gt;Ana&lt;/b&gt; &amp; &quot;Test&quot;'));
  assert.match(html, /15[-/]07[-/]2026.*14:30/);
  assert.match(texto, /15[-/]07[-/]2026.*14:30/);
  assert.ok(html.includes('https://ejemplo.vercel.app/ingresar'));
  assert.ok(texto.includes('https://ejemplo.vercel.app/ingresar'));
  assert.ok(html.includes('¿Olvidó su contraseña?'));
  assert.ok(texto.includes('¿Olvidó su contraseña?'));
});

// --- Registro: correo de bienvenida ---

test('POST /api/auth/registro envía bienvenida y responde 201 sin hash incluso si Brevo falla', async () => {
  simularNeon();
  const enviosOk = simularBrevo({ status: 201 });

  const ok = await pedir('/api/auth/registro', {
    nombre: 'Nueva Lectora',
    email: 'nueva@synapse-militaria.cl',
    password: CLAVE_ACTUAL,
  });
  assert.equal(ok.status, 201);
  assert.equal(enviosOk.length, 1);
  assert.equal(enviosOk[0].body.to[0].email, 'nueva@synapse-militaria.cl');
  assert.ok(enviosOk[0].body.textContent.includes('Soldado (Usuario)'));
  assert.ok(!ok.texto.includes('scrypt:'));
  assert.ok(!ok.texto.includes('password_hash'));
  assert.ok(!ok.texto.includes(CLAVE_BREVO_FICTICIA));

  // Si Brevo falla, el registro igual responde 201.
  mock.restoreAll();
  mock.method(console, 'error', () => {});
  simularNeon();
  const enviosFallo = simularBrevo({ status: 500 });

  const conFallo = await pedir('/api/auth/registro', {
    nombre: 'Segunda Lectora',
    email: 'segunda@synapse-militaria.cl',
    password: CLAVE_ACTUAL,
  });
  assert.equal(conFallo.status, 201);
  assert.equal(enviosFallo.length, 1);
  assert.ok(!conFallo.texto.includes('scrypt:'));
});

// --- Cambiar contraseña: aviso después del COMMIT ---

test('POST /api/auth/cambiar-password envía aviso después del COMMIT y responde 200 aunque Brevo falle', async () => {
  const eventos = [];
  simularNeon({ eventos });
  const envios = simularBrevo({ status: 201, eventos });
  const jwt = firmarToken({ id: 1, email: EMAIL_USUARIO, rol: 'Usuario' }).token;

  const ok = await pedir('/api/auth/cambiar-password', {
    password_actual: CLAVE_ACTUAL,
    password_nueva: CLAVE_NUEVA,
  }, jwt);

  assert.equal(ok.status, 200);
  assert.equal(envios.length, 1);
  assert.equal(envios[0].body.to[0].email, EMAIL_USUARIO);
  assert.ok(envios[0].body.textContent.includes('https://ejemplo.vercel.app/ingresar'));
  assert.ok(eventos.indexOf('COMMIT') !== -1 && eventos.indexOf('COMMIT') < eventos.indexOf('BREVO'));
  assert.equal(ok.json.data.token, undefined);
  assert.ok(!ok.texto.includes('scrypt:'));

  // Si Brevo falla, igual responde 200.
  mock.restoreAll();
  mock.method(console, 'error', () => {});
  simularNeon();
  const enviosFallo = simularBrevo({ error: new Error('timeout simulado') });

  const conFallo = await pedir('/api/auth/cambiar-password', {
    password_actual: CLAVE_ACTUAL,
    password_nueva: CLAVE_NUEVA,
  }, jwt);
  assert.equal(conFallo.status, 200);
  assert.equal(enviosFallo.length, 1);
  assert.equal(conFallo.json.data.token, undefined);
  assert.ok(!conFallo.texto.includes('scrypt:'));
});

test('POST /api/auth/cambiar-password no envía aviso si la transacción falla', async () => {
  const eventos = [];
  simularNeon({ falloEnUpdate: true, eventos });
  const envios = simularBrevo({ status: 201, eventos });
  const jwt = firmarToken({ id: 1, email: EMAIL_USUARIO, rol: 'Usuario' }).token;

  const resp = await pedir('/api/auth/cambiar-password', {
    password_actual: CLAVE_ACTUAL,
    password_nueva: CLAVE_NUEVA,
  }, jwt);

  assert.equal(resp.status, 503);
  assert.equal(envios.length, 0);
  assert.ok(eventos.includes('ROLLBACK'));
  assert.ok(!eventos.includes('BREVO'));
});

// --- Restablecer contraseña: aviso después del COMMIT ---

test('POST /api/auth/restablecer envía aviso después del COMMIT y responde 200 aunque Brevo falle', async () => {
  const eventos = [];
  const { tokens } = simularNeon({ eventos });
  const envios = simularBrevo({ status: 201, eventos });
  const tokenPlano = 'a'.repeat(64);
  tokens.push({ id: 1, usuario_id: 1, token_hash: sha256(tokenPlano), vence_en: new Date(Date.now() + 60_000), usado_en: null });

  const ok = await pedir('/api/auth/restablecer', { token: tokenPlano, password: CLAVE_NUEVA });

  assert.equal(ok.status, 200);
  assert.equal(envios.length, 1);
  assert.equal(envios[0].body.to[0].email, EMAIL_USUARIO);
  assert.ok(envios[0].body.textContent.includes('https://ejemplo.vercel.app/ingresar'));
  assert.ok(eventos.indexOf('COMMIT') !== -1 && eventos.indexOf('COMMIT') < eventos.indexOf('BREVO'));
  assert.equal(ok.json.data.token, undefined);
  assert.ok(!ok.texto.includes('scrypt:'));
  assert.ok(!ok.texto.includes(tokenPlano));

  // Si Brevo falla, igual responde 200.
  mock.restoreAll();
  mock.method(console, 'error', () => {});
  const { tokens: tokens2 } = simularNeon();
  const enviosFallo = simularBrevo({ status: 500 });
  const tokenPlano2 = 'b'.repeat(64);
  tokens2.push({ id: 2, usuario_id: 1, token_hash: sha256(tokenPlano2), vence_en: new Date(Date.now() + 60_000), usado_en: null });

  const conFallo = await pedir('/api/auth/restablecer', { token: tokenPlano2, password: CLAVE_NUEVA });
  assert.equal(conFallo.status, 200);
  assert.equal(enviosFallo.length, 1);
  assert.equal(conFallo.json.data.token, undefined);
  assert.ok(!conFallo.texto.includes('scrypt:'));
});

test('POST /api/auth/restablecer no envía aviso si la transacción falla', async () => {
  const eventos = [];
  const { tokens } = simularNeon({ falloEnUpdate: true, eventos });
  const envios = simularBrevo({ status: 201, eventos });
  const tokenPlano = 'c'.repeat(64);
  tokens.push({ id: 3, usuario_id: 1, token_hash: sha256(tokenPlano), vence_en: new Date(Date.now() + 60_000), usado_en: null });

  const resp = await pedir('/api/auth/restablecer', { token: tokenPlano, password: CLAVE_NUEVA });

  assert.equal(resp.status, 503);
  assert.equal(envios.length, 0);
  assert.ok(eventos.includes('ROLLBACK'));
  assert.ok(!eventos.includes('BREVO'));
});
