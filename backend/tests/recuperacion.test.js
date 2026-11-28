const { test, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const neon = require('../neon');
const { app } = require('../app');
const { enviarCorreo, construirEnlace } = require('../services/correo');
const { recuperacion: plantillaRecuperacion } = require('../services/plantillasCorreo');

// Ninguna prueba llama a Brevo ni a una base de datos real.
const fetchOriginal = globalThis.fetch;
const poolOriginal = neon.pool;
const VARIABLES = ['BREVO_API_KEY', 'CORREO_REMITENTE', 'URL_PUBLICA', 'NODE_ENV'];

const CLAVE_BREVO_FICTICIA = 'xkeysib-ficticia-solo-pruebas-000000';
const REMITENTE_PRUEBA = 'no-responder@ejemplo.cl';
const URL_PUBLICA_PRUEBA = 'https://ejemplo.vercel.app/';
const CLAVE_NUEVA_VALIDA = 'Clave-Recuperada-2026!';
const HASH_INICIAL = `scrypt:${'ab'.repeat(16)}:${'cd'.repeat(64)}`;
const MENSAJE_RECUPERAR = 'Si el correo está registrado, te enviaremos un enlace para restablecer la contraseña.';
const ERROR_ENLACE = 'El enlace no es válido o ya venció. Solicita uno nuevo.';

let server;
let base;
let envOriginal;

before(async () => {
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

// Intercepta solo llamadas externas (Brevo) y deja pasar las peticiones HTTP al servidor local de pruebas.
function simularBrevo({ status = 201, error = null } = {}) {
  const envios = [];
  mock.method(globalThis, 'fetch', async (url, opciones) => {
    if (typeof url === 'string' && url.startsWith(base)) {
      return fetchOriginal(url, opciones);
    }
    envios.push({ url, opciones, body: opciones?.body ? JSON.parse(opciones.body) : null });
    if (error) throw error;
    return new Response(JSON.stringify({ messageId: 'simulado' }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  return envios;
}

// Simula tablas usuarios y recuperaciones_password en memoria con transacciones BEGIN/COMMIT/ROLLBACK.
function simularNeon({ falloConsulta = false, falloEnTransaccion = false } = {}) {
  const usuarios = [
    { id: 1, nombre: 'Ana Archivo', email: 'ana.archivo@synapse-militaria.cl', password_hash: HASH_INICIAL, cuenta_activa: true },
    { id: 2, nombre: 'Cuenta Inactiva', email: 'inactiva@synapse-militaria.cl', password_hash: HASH_INICIAL, cuenta_activa: false },
  ];
  const tokens = [];
  const consultasCliente = [];
  const releases = [];
  let siguienteIdToken = 1;

  async function ejecutar(sql, params = [], estado) {
    if (falloConsulta) throw new Error('connect ECONNREFUSED 10.0.0.5:5432 detalle interno');
    const uLista = estado.usuarios;
    const tLista = estado.tokens;

    if (sql.includes('SELECT id, nombre, email FROM usuarios WHERE email = $1 AND cuenta_activa = true')) {
      return {
        rows: uLista
          .filter(u => u.email === params[0] && u.cuenta_activa)
          .map(({ id, nombre, email }) => ({ id, nombre, email })),
      };
    }

    if (sql.startsWith('UPDATE recuperaciones_password SET usado_en = now() WHERE usuario_id = $1 AND usado_en IS NULL')) {
      if (falloEnTransaccion && estado.enTransaccion) {
        throw new Error('terminating connection due to administrator command');
      }
      const ahora = new Date();
      for (const item of tLista) {
        if (item.usuario_id === params[0] && item.usado_en === null) item.usado_en = ahora;
      }
      return { rows: [] };
    }

    if (sql.startsWith('INSERT INTO recuperaciones_password')) {
      const fila = {
        id: siguienteIdToken++,
        usuario_id: params[0],
        token_hash: params[1],
        vence_en: new Date(Date.now() + 30 * 60 * 1000),
        usado_en: null,
        creado_en: new Date(),
      };
      tLista.push(fila);
      return { rows: [fila] };
    }

    if (sql.includes('FROM recuperaciones_password r') && sql.includes('JOIN usuarios u')) {
      const ahora = Date.now();
      const fila = tLista.find(item => {
        if (item.token_hash !== params[0]) return false;
        if (item.usado_en !== null) return false;
        if (item.vence_en.getTime() <= ahora) return false;
        const usuario = uLista.find(u => u.id === item.usuario_id);
        return Boolean(usuario?.cuenta_activa);
      });
      if (!fila) return { rows: [] };
      const usuario = uLista.find(u => u.id === fila.usuario_id);
      return { rows: [{ id: fila.id, usuario_id: fila.usuario_id, email: usuario.email, nombre: usuario.nombre }] };
    }

    if (sql === 'UPDATE usuarios SET password_hash = $1 WHERE id = $2') {
      const usuario = uLista.find(u => u.id === params[1]);
      if (usuario) usuario.password_hash = params[0];
      return { rowCount: usuario ? 1 : 0 };
    }

    if (sql === 'UPDATE recuperaciones_password SET usado_en = now() WHERE id = $1') {
      const fila = tLista.find(item => item.id === params[0]);
      if (fila) fila.usado_en = new Date();
      return { rowCount: fila ? 1 : 0 };
    }

    throw new Error(`Consulta no esperada en la prueba: ${sql}`);
  }

  const consulta = mock.method(neon, 'query', (sql, params = []) =>
    ejecutar(sql, params, { usuarios, tokens, enTransaccion: false })
  );

  neon.pool = {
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

async function pedir(ruta, body) {
  const respuesta = await fetchOriginal(`${base}${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const texto = await respuesta.text();
  return { status: respuesta.status, texto, json: JSON.parse(texto) };
}

function sinSecretosEnTexto(texto, { token, hash, password } = {}) {
  assert.ok(!texto.includes(CLAVE_BREVO_FICTICIA), 'no debe exponer BREVO_API_KEY');
  assert.ok(!texto.includes('scrypt:'), 'no debe exponer hashes de contraseña');
  assert.ok(!texto.includes('password_hash'), 'no debe mencionar password_hash');
  assert.ok(!texto.includes('token_hash'), 'no debe mencionar token_hash');
  if (token) assert.ok(!texto.includes(token), 'no debe exponer el token');
  if (hash) assert.ok(!texto.includes(hash), 'no debe exponer el hash del token');
  if (password) assert.ok(!texto.includes(password), 'no debe exponer la contraseña');
}

// --- Servicio de correo y plantillas ---

test('enviarCorreo arma la petición a Brevo con cabeceras y cuerpo correctos', async () => {
  const envios = simularBrevo({ status: 201 });
  const ok = await enviarCorreo({
    para: 'destinatario@ejemplo.cl',
    nombre: 'Ana Archivo',
    asunto: 'Asunto de prueba',
    html: '<p>Hola</p>',
    texto: 'Hola',
  });

  assert.equal(ok, true);
  assert.equal(envios.length, 1);
  assert.equal(envios[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(envios[0].opciones.method, 'POST');
  assert.equal(envios[0].opciones.headers['api-key'], CLAVE_BREVO_FICTICIA);
  assert.equal(envios[0].opciones.headers['content-type'], 'application/json');
  assert.equal(envios[0].opciones.headers.accept, 'application/json');
  assert.ok(envios[0].opciones.signal instanceof AbortSignal);
  assert.deepEqual(envios[0].body, {
    sender: { name: 'Synapse-Militaria', email: REMITENTE_PRUEBA },
    to: [{ email: 'destinatario@ejemplo.cl', name: 'Ana Archivo' }],
    subject: 'Asunto de prueba',
    htmlContent: '<p>Hola</p>',
    textContent: 'Hola',
  });
});

test('enviarCorreo devuelve false sin llamar a Brevo si faltan variables', async () => {
  const envios = simularBrevo();

  delete process.env.BREVO_API_KEY;
  assert.equal(await enviarCorreo({ para: 'a@ejemplo.cl', nombre: 'A', asunto: 'X', html: 'X', texto: 'X' }), false);

  process.env.BREVO_API_KEY = CLAVE_BREVO_FICTICIA;
  delete process.env.CORREO_REMITENTE;
  assert.equal(await enviarCorreo({ para: 'a@ejemplo.cl', nombre: 'A', asunto: 'X', html: 'X', texto: 'X' }), false);

  assert.equal(envios.length, 0);
});

test('enviarCorreo devuelve false si Brevo responde error o falla la conexión, sin exponer clave ni destinatario', async () => {
  const errores = [];
  mock.method(console, 'error', (...args) => errores.push(args.join(' ')));
  const destinatario = 'privado.destinatario@ejemplo.cl';

  simularBrevo({ status: 401 });
  assert.equal(await enviarCorreo({ para: destinatario, nombre: 'A', asunto: 'X', html: 'X', texto: 'X' }), false);

  mock.restoreAll();
  mock.method(console, 'error', (...args) => errores.push(args.join(' ')));
  simularBrevo({ error: Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }) });
  assert.equal(await enviarCorreo({ para: destinatario, nombre: 'A', asunto: 'X', html: 'X', texto: 'X' }), false);

  const salida = errores.join('\n');
  assert.equal(errores.length, 2);
  assert.ok(!salida.includes(CLAVE_BREVO_FICTICIA));
  assert.ok(!salida.includes(destinatario));
});

test('construirEnlace evita barras finales duplicadas con URL_PUBLICA', () => {
  process.env.URL_PUBLICA = 'https://synapse.vercel.app///';
  assert.equal(construirEnlace('/restablecer?token=abc'), 'https://synapse.vercel.app/restablecer?token=abc');
  assert.equal(construirEnlace('restablecer?token=abc'), 'https://synapse.vercel.app/restablecer?token=abc');
});

test('plantilla recuperacion escapa caracteres HTML en el nombre e incluye enlace y texto plano', () => {
  const enlace = 'https://ejemplo.vercel.app/restablecer?token=abc123';
  const { asunto, html, texto } = plantillaRecuperacion({
    nombre: '<script>alert("x")</script> & \'Ana\'',
    enlace,
  });

  assert.ok(asunto.length > 0);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;Ana&#39;'));
  assert.ok(html.includes(enlace));
  assert.ok(html.includes('30 minutos'));
  assert.ok(texto.includes(enlace));
  assert.ok(texto.includes('30 minutos'));
});

// --- POST /api/auth/recuperar ---

test('POST /api/auth/recuperar rechaza correos inválidos con 400 sin consultar Neon ni Brevo', async () => {
  const { consulta } = simularNeon();
  const envios = simularBrevo();

  for (const body of [{}, { email: 'sin-arroba' }, { email: 123 }, { email: `${'a'.repeat(250)}@x.cl` }]) {
    const { status, json } = await pedir('/api/auth/recuperar', body);
    assert.equal(status, 400);
    assert.equal(json.success, false);
  }
  assert.equal(consulta.mock.callCount(), 0);
  assert.equal(envios.length, 0);
});

test('POST /api/auth/recuperar responde igual para correo existente, inexistente e inactivo, y solo guarda hash y envía correo al activo', async () => {
  const { tokens } = simularNeon();
  const envios = simularBrevo();

  const inexistente = await pedir('/api/auth/recuperar', { email: 'nadie@synapse-militaria.cl' });
  const inactiva = await pedir('/api/auth/recuperar', { email: 'inactiva@synapse-militaria.cl' });
  assert.equal(inexistente.status, 200);
  assert.equal(inactiva.status, 200);
  assert.equal(inexistente.json.data.message, MENSAJE_RECUPERAR);
  assert.deepEqual(inexistente.json, inactiva.json);
  assert.equal(tokens.length, 0);
  assert.equal(envios.length, 0);

  const existente = await pedir('/api/auth/recuperar', { email: '  ANA.ARCHIVO@Synapse-Militaria.CL ' });
  assert.equal(existente.status, 200);
  assert.deepEqual(existente.json, inexistente.json);
  assert.equal(tokens.length, 1);
  assert.equal(envios.length, 1);

  const matchEnlace = envios[0].body.textContent.match(/https:\/\/ejemplo\.vercel\.app\/restablecer\?token=([a-f0-9]{64})/);
  assert.ok(matchEnlace, 'el correo debe contener el enlace sin barra duplicada y un token hex de 64 caracteres');
  const tokenEnviado = matchEnlace[1];
  assert.notEqual(tokens[0].token_hash, tokenEnviado);
  assert.equal(tokens[0].token_hash, sha256(tokenEnviado));
  assert.equal(tokens[0].usado_en, null);
  sinSecretosEnTexto(existente.texto, { token: tokenEnviado, hash: tokens[0].token_hash });

  // Una segunda solicitud marca el token anterior como usado.
  await pedir('/api/auth/recuperar', { email: 'ana.archivo@synapse-militaria.cl' });
  assert.equal(tokens.length, 2);
  assert.ok(tokens[0].usado_en instanceof Date);
  assert.equal(tokens[1].usado_en, null);
});

test('POST /api/auth/recuperar responde 503 sin detalles internos si Postgres falla', async () => {
  simularNeon({ falloConsulta: true });
  const envios = simularBrevo();

  const { status, texto, json } = await pedir('/api/auth/recuperar', { email: 'ana.archivo@synapse-militaria.cl' });
  assert.equal(status, 503);
  assert.equal(json.success, false);
  assert.ok(!/ECONNREFUSED|10\.0\.0\.5|detalle interno/.test(texto));
  assert.equal(envios.length, 0);
});

// --- POST /api/auth/restablecer ---

test('POST /api/auth/restablecer actualiza la contraseña con token válido, invalida el token y no inicia sesión', async () => {
  const { usuarios, tokens, consultasCliente, releases } = simularNeon();
  const envios = simularBrevo();

  await pedir('/api/auth/recuperar', { email: 'ana.archivo@synapse-militaria.cl' });
  const token = envios[0].body.textContent.match(/token=([a-f0-9]{64})/)[1];
  const tokenHash = sha256(token);

  const ok = await pedir('/api/auth/restablecer', { token, password: CLAVE_NUEVA_VALIDA });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json, {
    success: true,
    data: { message: 'Contraseña actualizada. Ya puedes iniciar sesión.' },
  });
  assert.equal(ok.json.data.token, undefined);
  assert.notEqual(usuarios[0].password_hash, HASH_INICIAL);
  assert.match(usuarios[0].password_hash, /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/);
  assert.ok(tokens[0].usado_en instanceof Date);
  assert.equal(consultasCliente[0], 'BEGIN');
  assert.equal(consultasCliente.at(-1), 'COMMIT');
  assert.equal(releases.length, 1);
  assert.equal(releases[0].mock.callCount(), 1);
  sinSecretosEnTexto(ok.texto, { token, hash: tokenHash, password: CLAVE_NUEVA_VALIDA });

  // El mismo token ya no puede volver a usarse.
  const reuso = await pedir('/api/auth/restablecer', { token, password: 'Otra-Clave-Segura-2026!' });
  assert.equal(reuso.status, 400);
  assert.equal(reuso.json.message, ERROR_ENLACE);
  sinSecretosEnTexto(reuso.texto, { token, hash: tokenHash });
});

test('POST /api/auth/restablecer rechaza con 400 tokens mal formados, inexistentes, vencidos o ya usados', async () => {
  const { tokens } = simularNeon();
  const tokenVencido = 'a'.repeat(64);
  const tokenUsado = 'b'.repeat(64);
  const tokenInexistente = 'c'.repeat(64);

  tokens.push(
    { id: 10, usuario_id: 1, token_hash: sha256(tokenVencido), vence_en: new Date(Date.now() - 60_000), usado_en: null },
    { id: 11, usuario_id: 1, token_hash: sha256(tokenUsado), vence_en: new Date(Date.now() + 60_000), usado_en: new Date() }
  );

  for (const token of [undefined, '', 'corto', 'z'.repeat(64), tokenInexistente, tokenVencido, tokenUsado]) {
    const { status, json } = await pedir('/api/auth/restablecer', { token, password: CLAVE_NUEVA_VALIDA });
    assert.equal(status, 400, String(token));
    assert.equal(json.success, false);
    assert.equal(json.message, ERROR_ENLACE);
  }
});

test('POST /api/auth/restablecer rechaza contraseñas inválidas con 400 sin modificar la cuenta ni el token', async () => {
  const { usuarios, tokens, consultasCliente } = simularNeon();
  const token = 'd'.repeat(64);
  tokens.push({ id: 20, usuario_id: 1, token_hash: sha256(token), vence_en: new Date(Date.now() + 60_000), usado_en: null });

  for (const [password, esperado] of [
    ['corta', /entre 12 y 128 caracteres/],
    ['Admin123', /no puede ser admin123/],
    ['xx-ANA.ARCHIVO-2026', /parte del correo antes de la @/],
  ]) {
    const { status, json } = await pedir('/api/auth/restablecer', { token, password });
    assert.equal(status, 400, password);
    assert.match(json.message, esperado);
  }

  assert.equal(usuarios[0].password_hash, HASH_INICIAL);
  assert.equal(tokens[0].usado_en, null);
  assert.equal(consultasCliente.length, 0);
});

test('POST /api/auth/restablecer hace ROLLBACK y llama a release() si falla a mitad de la transacción', async () => {
  const { usuarios, tokens, consultasCliente, releases } = simularNeon({ falloEnTransaccion: true });
  const token = 'e'.repeat(64);
  tokens.push({ id: 30, usuario_id: 1, token_hash: sha256(token), vence_en: new Date(Date.now() + 60_000), usado_en: null });

  const { status, texto, json } = await pedir('/api/auth/restablecer', { token, password: CLAVE_NUEVA_VALIDA });
  assert.equal(status, 503);
  assert.equal(json.success, false);
  assert.equal(consultasCliente[0], 'BEGIN');
  assert.equal(consultasCliente.at(-1), 'ROLLBACK');
  assert.equal(releases.length, 1);
  assert.equal(releases[0].mock.callCount(), 1);
  assert.equal(usuarios[0].password_hash, HASH_INICIAL);
  assert.equal(tokens[0].usado_en, null);
  sinSecretosEnTexto(texto, { token, hash: sha256(token), password: CLAVE_NUEVA_VALIDA });
});

test('recuperar y restablecer tienen su propio limitador separado de login', async () => {
  process.env.NODE_ENV = 'production-simulada';
  const { consulta } = simularNeon();

  for (let i = 0; i < 3; i += 1) assert.equal((await pedir('/api/auth/recuperar', {})).status, 400);
  for (let i = 0; i < 2; i += 1) assert.equal((await pedir('/api/auth/restablecer', {})).status, 400);

  const bloqueado = await pedir('/api/auth/recuperar', {});
  assert.equal(bloqueado.status, 429);

  // Login usa su propia instancia: no queda bloqueado.
  const login = await pedir('/api/auth/login', {});
  assert.equal(login.status, 400);
  assert.equal(consulta.mock.callCount(), 0);
});