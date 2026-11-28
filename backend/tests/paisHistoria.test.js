const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { app } = require('../app');
const { firmarToken } = require('../config/jwt');
const neon = require('../neon');
const { Pais, Arma } = require('../models/armaModel');

const ID_URSS = '6713f1a0c9d8e20015a4b002';
const conflicto = sufijo => `6713f1a0c9d8e20015a4b${sufijo}`;
const historia = {
  historia: 'Historia de prueba.',
  papel_conflictos: [{ id_evento: conflicto('206'), papel: 'Papel de prueba en la Guerra Civil.' }, { id_evento: conflicto('204'), papel: 'Papel de prueba en Afganistán.' }],
  fuentes: [{ titulo: 'Wikipedia: Unión Soviética', url: 'https://es.wikipedia.org/wiki/Uni%C3%B3n_Sovi%C3%A9tica' }],
};
const pais = (extra = {}) => new Pais({ _id: ID_URSS, nombre: 'Unión Soviética', codigo_iso: 'SU', region: 'Europa y Asia', ...historia, ...extra });
const errores = async documento => (await documento.validate().then(() => null, error => error))?.errors ?? {};

test('un país con historia, papel en conflictos y fuentes válidos pasa la validación', async () => {
  assert.deepEqual(await errores(pais()), {});
  assert.deepEqual(await errores(pais({ fuentes: [{ titulo: 'Ruta local', url: '/fuentes/local' }, { titulo: 'Sin enlace' }] })), {});
});

test('un país sin los campos nuevos sigue validando y no guarda arreglos vacíos', async () => {
  const nuevo = new Pais({ nombre: 'País creado desde el panel' });
  assert.deepEqual(await errores(nuevo), {});
  const objeto = nuevo.toObject();
  for (const campo of ['historia', 'papel_conflictos', 'fuentes']) assert.ok(!(campo in objeto), campo);
});

test('la validación aplica los límites de largo, la url y los campos obligatorios', async () => {
  assert.ok((await errores(pais({ historia: 'a'.repeat(2001) }))).historia);
  assert.deepEqual(await errores(pais({ historia: 'a'.repeat(2000) })), {});
  assert.ok((await errores(pais({ papel_conflictos: [{ id_evento: conflicto('206'), papel: 'a'.repeat(501) }] })))['papel_conflictos.0.papel']);
  assert.ok((await errores(pais({ papel_conflictos: [{ papel: 'Sin conflicto' }] })))['papel_conflictos.0.id_evento']);
  assert.ok((await errores(pais({ papel_conflictos: [{ id_evento: conflicto('206') }] })))['papel_conflictos.0.papel']);
  assert.ok((await errores(pais({ papel_conflictos: [{ id_evento: 'no-es-un-id', papel: 'x' }] })))['papel_conflictos.0.id_evento']);
  assert.ok((await errores(pais({ fuentes: [{ url: 'https://es.wikipedia.org' }] })))['fuentes.0.titulo']);
  for (const url of ['ftp://servidor/archivo', 'javascript:alert(1)', 'https://con espacios']) {
    assert.ok((await errores(pais({ fuentes: [{ titulo: 'Fuente', url }] })))['fuentes.0.url'], url);
  }
});

test('un id_evento repetido en papel_conflictos no valida', async () => {
  const repetido = await errores(pais({ papel_conflictos: [{ id_evento: conflicto('206'), papel: 'Uno' }, { id_evento: conflicto('206'), papel: 'Dos' }] }));
  assert.match(repetido.papel_conflictos?.message ?? '', /una sola vez/);
});

async function servidor(t) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('GET /api/paises y GET /api/paises/:id devuelven historia, papel_conflictos y fuentes', async t => {
  const base = await servidor(t);
  t.mock.method(Pais, 'findById', async () => pais());
  t.mock.method(Pais, 'find', () => ({ sort: async () => [pais()] }));
  for (const ruta of [`/api/paises/${ID_URSS}`, '/api/paises']) {
    const respuesta = await fetch(`${base}${ruta}`);
    assert.equal(respuesta.status, 200);
    const { data } = await respuesta.json();
    const registro = Array.isArray(data) ? data[0] : data;
    assert.equal(registro.historia, historia.historia, ruta);
    assert.deepEqual(registro.papel_conflictos, historia.papel_conflictos, ruta);
    assert.deepEqual(registro.fuentes, historia.fuentes, ruta);
  }
});

test('PUT /api/paises/:id desde el panel (sin los campos nuevos) no borra la historia guardada', async t => {
  const base = await servidor(t);
  const poolOriginal = neon.pool;
  neon.pool = {};
  t.after(() => { neon.pool = poolOriginal; });
  t.mock.method(neon, 'query', async () => ({ rows: [{ id: 1, email: 'admin@ejemplo.cl', rol: 'Administrador General' }] }));
  const existente = pais();
  t.mock.method(Pais, 'findById', async () => existente);
  const guardar = t.mock.method(Pais.prototype, 'save', async function () { return this; });
  t.mock.method(Arma, 'updateMany', async () => ({ acknowledged: true }));

  // Lo mismo que envía el formulario de países (toDocument): sin historia, papel_conflictos ni fuentes.
  const body = { _id: ID_URSS, nombre: 'Unión Soviética (URSS)', tipo_faccion: 'Estado', codigo_iso: 'SU', anio_fundacion: 1922, existe_actualmente: false, bandera: 'SU', region: 'Europa y Asia' };
  const token = firmarToken({ id: 1, email: 'admin@ejemplo.cl', rol: 'Administrador General' }).token;
  const respuesta = await fetch(`${base}/api/paises/${ID_URSS}`, {
    method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal(respuesta.status, 200);
  const { data } = await respuesta.json();
  assert.equal(guardar.mock.callCount(), 1);
  assert.equal(data.nombre, 'Unión Soviética (URSS)');
  assert.equal(data.historia, historia.historia);
  assert.deepEqual(data.papel_conflictos, historia.papel_conflictos);
  assert.deepEqual(data.fuentes, historia.fuentes);
  assert.equal(existente.historia, historia.historia);
});
