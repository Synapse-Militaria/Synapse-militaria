const express = require('express');
const mongoose = require('mongoose');
const conectarDB = require('./config/database');
const neon = require('./neon');
const { armas, reportes, catalogoController, auth, errorHTTP, responderError } = require('./controllers/armaController');
const { crearLimitadorLogin } = require('./middleware/loginLimiter');
const { requerirRol } = require('./middleware/requerirRol');
const usuarios = require('./controllers/usuarioController');
const registro = require('./controllers/registroController');
const { firmarSubida } = require('./controllers/cloudinaryController');
const recuperacion = require('./controllers/recuperacionController');
const cuenta = require('./controllers/cuentaController');

const app = express();
const origenes = (process.env.FRONTEND_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173')
  .split(',').map(value => value.trim()).filter(Boolean);

app.disable('x-powered-by');
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && origenes.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '1mb' }));

function validarId(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) return next(errorHTTP(400, 'El identificador debe ser un ObjectId de MongoDB válido.'));
  next();
}

app.get('/', (req, res) => {
  const conectado = mongoose.connection.readyState === 1;
  res.status(conectado ? 200 : 503).json({ success: conectado, mensaje: 'Synapse-Militaria — Express y MongoDB', estado: conectado ? 'Online' : 'Sin conexión a MongoDB' });
});

const LIMITE_ESTADO_POSTGRES_MS = 3000;

async function estadoPostgres() {
  if (!neon.pool) return 'no configurada';
  let temporizador;
  const limite = new Promise((_, rechazar) => {
    temporizador = setTimeout(() => rechazar(new Error('tiempo agotado')), LIMITE_ESTADO_POSTGRES_MS);
  });
  try {
    // async () => ... también convierte en rechazo un error lanzado de forma síncrona.
    await Promise.race([(async () => neon.query('SELECT 1'))(), limite]);
    return 'conectada';
  } catch {
    // No se exponen hosts, URIs ni mensajes internos.
    return 'sin conexión';
  } finally {
    clearTimeout(temporizador);
  }
}

app.get('/api/estado', async (req, res) => {
  const mongodb = mongoose.connection.readyState === 1 ? 'conectada' : 'sin conexión';
  const postgresql = await estadoPostgres();
  res.json({ success: true, bases: { mongodb, postgresql } });
});

app.post('/api/auth/login', crearLimitadorLogin(), auth.login);
// Instancia propia del limitador: los intentos de registro no cuentan para el login ni al revés.
app.post('/api/auth/registro', crearLimitadorLogin(), registro.registrar);
app.post('/api/auth/logout', auth.autenticar, auth.logout);
// Instancia propia del limitador para recuperación y restablecimiento, separada del login y del registro.
const limitadorRecuperacion = crearLimitadorLogin();
app.post('/api/auth/recuperar', limitadorRecuperacion, recuperacion.recuperar);
app.post('/api/auth/restablecer', limitadorRecuperacion, recuperacion.restablecer);
// Instancia propia del limitador para el cambio de contraseña con sesión iniciada.
app.post('/api/auth/cambiar-password', crearLimitadorLogin(), auth.autenticar, cuenta.cambiarPassword);
app.post('/api/multimedia/firma', auth.autenticar, requerirRol('Administrador General', 'Administrador'), firmarSubida);
app.get('/api/reportes/armas-por-pais', reportes.armasPorPais);

app.get('/api/armas', armas.getArmas);
app.get('/api/armas/buscar', armas.buscarArmas);
app.get('/api/armas/:id/conflictos', validarId, armas.getConflictos);
app.get('/api/armas/:id', validarId, armas.getArma);
app.post('/api/armas', auth.autenticar, requerirRol('Administrador General', 'Administrador'), armas.createArma);
app.put('/api/armas/:id', auth.autenticar, requerirRol('Administrador General', 'Administrador'), validarId, armas.updateArma);
app.delete('/api/armas/:id', auth.autenticar, requerirRol('Administrador General', 'Administrador'), validarId, armas.deleteArma);

for (const tipo of ['conflictos', 'paises']) {
  const controller = catalogoController(tipo);
  app.get(`/api/${tipo}`, controller.listar);
  app.get(`/api/${tipo}/:id`, validarId, controller.obtener);
  app.post(`/api/${tipo}`, auth.autenticar, requerirRol('Administrador General', 'Administrador'), controller.crear);
  app.put(`/api/${tipo}/:id`, auth.autenticar, requerirRol('Administrador General', 'Administrador'), validarId, controller.actualizar);
  app.delete(`/api/${tipo}/:id`, auth.autenticar, requerirRol('Administrador General', 'Administrador'), validarId, controller.eliminar);
}

app.get('/api/usuarios', auth.autenticar, requerirRol('Administrador General'), usuarios.listar);
app.post('/api/usuarios', auth.autenticar, requerirRol('Administrador General'), usuarios.crear);
app.patch('/api/usuarios/:id', auth.autenticar, requerirRol('Administrador General'), usuarios.actualizar);
app.delete('/api/usuarios/:id', auth.autenticar, requerirRol('Administrador General'), usuarios.eliminar);

app.use((req, res, next) => next(errorHTTP(404, 'Ruta no encontrada.')));
app.use(responderError);

async function iniciar() {
  await conectarDB();
  const port = Number(process.env.PORT) || 3000;
  return app.listen(port, () => console.log(`Backend disponible en http://localhost:${port}`));
}

if (require.main === module) {
  iniciar().catch(error => {
    console.error('No se pudo iniciar el backend. Comprueba MONGO_URI y que MongoDB esté encendido.');
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { app, iniciar };
