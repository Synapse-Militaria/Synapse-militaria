const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ejecutar, MIGRACION } = require('../scripts/migrarHistoria');

const env = { MONGO_URI: 'conexion-mongo-ficticia-uri-secreta', NEON_URI: 'conexion-pg-ficticia' };
const conflicto = sufijo => `6713f1a0c9d8e20015a4b${sufijo}`;
const TODOS_LOS_CONFLICTOS = ['201', '202', '203', '204', '205', '206', '207', '208', '209', '210', '211', '212'].map(conflicto);
const noLlamar = () => assert.fail('La operación no debía ejecutarse.');

let catalogo;
async function paisesLocales() {
  catalogo ??= await import('../../frontend/src/data/mockData.js');
  return catalogo.countries;
}

// Países de Atlas tal como quedaron con el seed anterior: sin historia, papel_conflictos ni fuentes.
async function atlasInicial() {
  return (await paisesLocales()).map(({ _id, nombre, codigo_iso }) => ({ _id, nombre, codigo_iso }));
}

const vacio = valor => valor == null || valor === '' || (Array.isArray(valor) && !valor.length);
function cumple(documento, filtro) {
  return Object.entries(filtro).every(([campo, condicion]) => {
    if (campo === '_id') return condicion?.$in ? condicion.$in.includes(documento._id) : documento._id === String(condicion);
    // Solo se usa { $in: [null, ''] } o { $in: [null, []] }: "el campo está ausente o vacío".
    return condicion.$in && vacio(documento[campo]);
  });
}

async function preparar(t, { documentos, conflictos = TODOS_LOS_CONFLICTOS } = {}) {
  const raiz = await fs.mkdtemp(path.join(os.tmpdir(), 'synapse-historia-'));
  t.after(() => fs.rm(raiz, { recursive: true, force: true }));
  const carpetaBackups = path.join(raiz, 'backups');
  const atlas = new Map((documentos ?? await atlasInicial()).map(documento => [documento._id, structuredClone(documento)]));
  const secuencia = [];
  const escrituras = [];
  const registroMigraciones = [];
  const salida = [];
  const Pais = {
    find(filtro) {
      secuencia.push('leer países');
      const resultado = async () => [...atlas.values()].filter(documento => cumple(documento, filtro)).map(documento => structuredClone(documento));
      return { sort: () => ({ lean: resultado }), lean: resultado };
    },
    async updateOne(filtro, cambio) {
      secuencia.push('escribir');
      escrituras.push({ filtro, cambio });
      const documento = atlas.get(String(filtro._id));
      if (!documento || !cumple(documento, filtro)) return { acknowledged: true, matchedCount: 0 };
      Object.assign(documento, structuredClone(cambio.$set ?? {}));
      for (const campo of Object.keys(cambio.$unset ?? {})) delete documento[campo];
      return { acknowledged: true, matchedCount: 1 };
    },
  };
  const Conflicto = { find() { secuencia.push('leer conflictos'); return { lean: async () => conflictos.map(_id => ({ _id })) }; } };
  const db = { collection: nombre => ({ updateOne: async (...argumentos) => { assert.equal(nombre, 'Migraciones_Catalogo'); registroMigraciones.push(argumentos); } }) };
  const registrar = valor => salida.push(valor);
  const opciones = {
    env, carpetaBackups, modelos: { Pais, Conflicto },
    fecha: new Date(2026, 10, 28, 12, 0, 0),
    cargarPaises: paisesLocales,
    conectar: async () => { secuencia.push('conectar'); return db; },
    cerrar: async () => { secuencia.push('cerrar'); },
    respaldar: async () => { secuencia.push('respaldo'); },
    log: { log: registrar, table: registrar, warn: registrar },
  };
  return { atlas, opciones, secuencia, escrituras, registroMigraciones, salida, carpetaBackups };
}

const archivos = async carpeta => (await fs.readdir(carpeta).catch(() => [])).filter(nombre => nombre.startsWith('migracion-historia-'));

test('el modo de prueba solo lee, lista los 8 países del mapa y no muestra datos sensibles', async t => {
  const { opciones, secuencia, escrituras, registroMigraciones, salida, carpetaBackups } = await preparar(t);
  const resumen = await ejecutar([], { ...opciones, respaldar: noLlamar, env: { ...env, NEON_URI: '' } });
  assert.deepEqual(secuencia, ['conectar', 'leer países', 'leer conflictos', 'cerrar']);
  assert.equal(escrituras.length, 0);
  assert.equal(registroMigraciones.length, 0);
  assert.deepEqual(await archivos(carpetaBackups), []);
  const filas = salida[0];
  assert.deepEqual(filas.map(fila => fila.País).sort(), (await paisesLocales()).map(pais => pais.nombre).sort());
  assert.equal(filas.length, 8);
  const urss = filas.find(fila => fila.País === 'Unión Soviética');
  assert.deepEqual(urss, { País: 'Unión Soviética', Historia: 'se agregaría', 'Papel en conflictos': '5 se agregarían', Fuentes: '6 se agregarían' });
  assert.deepEqual(resumen, { paises: 8, conCambios: 8, historia: 8, papeles: 25, fuentes: 33 });
  const texto = JSON.stringify(salida);
  assert.ok(!texto.includes(env.MONGO_URI) && !texto.includes('6713f1a0'), 'sin URIs ni identificadores');
});

test('--aplicar exige el respaldo y NEON_URI antes de escribir', async t => {
  const { opciones, escrituras } = await preparar(t);
  await assert.rejects(ejecutar(['--aplicar'], { ...opciones, env: { MONGO_URI: env.MONGO_URI } }), /Falta configurar: NEON_URI/);
  await assert.rejects(ejecutar(['--aplicar'], { ...opciones, respaldar: async () => { throw new Error('disco lleno'); } }), /Falló el respaldo obligatorio/);
  assert.equal(escrituras.length, 0);
});

test('--aplicar respalda primero, solo agrega los campos ausentes y no pisa textos editados', async t => {
  const documentos = await atlasInicial();
  const eeuu = documentos.find(documento => documento.codigo_iso === 'US');
  eeuu.historia = 'Historia editada a mano en Atlas.';
  const { atlas, opciones, secuencia, registroMigraciones, carpetaBackups } = await preparar(t, { documentos });
  const resultado = await ejecutar(['--aplicar'], opciones);
  assert.deepEqual(secuencia.slice(0, 4), ['conectar', 'respaldo', 'leer países', 'leer conflictos']);
  assert.equal(resultado.actualizados, 8);
  assert.equal(atlas.get(eeuu._id).historia, 'Historia editada a mano en Atlas.');
  assert.equal(atlas.get(eeuu._id).papel_conflictos.length, 6);
  const urss = [...atlas.values()].find(documento => documento.codigo_iso === 'SU');
  assert.match(urss.historia, /^La Unión Soviética se fundó en 1922/);
  assert.equal(urss.papel_conflictos.length, 5);
  assert.equal(urss.fuentes.length, 6);

  // Archivo de reversión con los _id y solo los campos agregados.
  const [archivo] = await archivos(carpetaBackups);
  const reversion = JSON.parse(await fs.readFile(path.join(carpetaBackups, archivo), 'utf8'));
  assert.equal(reversion.migracion, MIGRACION);
  assert.equal(reversion.cambios.length, 8);
  assert.deepEqual(Object.keys(reversion.cambios.find(cambio => cambio._id === eeuu._id).campos), ['papel_conflictos', 'fuentes']);

  // Queda registrada en Migraciones_Catalogo.
  assert.equal(registroMigraciones.length, 1);
  const [filtro, cambio, opcionesUpdate] = registroMigraciones[0];
  assert.deepEqual(filtro, { _id: MIGRACION });
  assert.ok(cambio.$setOnInsert.completada_en instanceof Date);
  assert.equal(cambio.$set.paises_actualizados, 8);
  assert.deepEqual(opcionesUpdate, { upsert: true });
});

test('--aplicar ignora los papeles cuyo conflicto no existe en Eventos_Conflictos', async t => {
  const { atlas, opciones, salida } = await preparar(t, { conflictos: TODOS_LOS_CONFLICTOS.filter(id => id !== conflicto('204')) });
  await ejecutar(['--aplicar'], opciones);
  const urss = [...atlas.values()].find(documento => documento.codigo_iso === 'SU');
  assert.equal(urss.papel_conflictos.length, 4);
  assert.ok(urss.papel_conflictos.every(papel => papel.id_evento !== conflicto('204')));
  assert.equal(salida[0].find(fila => fila.País === 'Unión Soviética')['Papel en conflictos'], '4 se agregarían (1 omitidos)');
});

test('la migración es idempotente: la segunda ejecución no escribe nada', async t => {
  const { opciones, escrituras, registroMigraciones, carpetaBackups, salida } = await preparar(t);
  await ejecutar(['--aplicar'], opciones);
  const despuesDeLaPrimera = { escrituras: escrituras.length, migraciones: registroMigraciones.length, archivos: (await archivos(carpetaBackups)).length };
  const segunda = await ejecutar(['--aplicar'], opciones);
  assert.equal(segunda.conCambios, 0);
  assert.equal(segunda.actualizados, 0);
  assert.deepEqual({ escrituras: escrituras.length, migraciones: registroMigraciones.length, archivos: (await archivos(carpetaBackups)).length }, despuesDeLaPrimera);
  assert.ok(salida.includes('No hay campos que agregar: la migración ya está aplicada.'));
  assert.ok(salida.at(-2).every(fila => fila.Historia === 'ya tiene'));
});

test('si un país cambia entre la lectura y la escritura se omite y no queda en el archivo de reversión', async t => {
  const { opciones, carpetaBackups } = await preparar(t);
  const updateOne = opciones.modelos.Pais.updateOne;
  // La URSS cambia en Atlas justo antes de escribir: el filtro de campos ausentes ya no coincide.
  opciones.modelos.Pais.updateOne = async (filtro, cambio) => filtro._id === '6713f1a0c9d8e20015a4b002' ? { acknowledged: true, matchedCount: 0 } : updateOne(filtro, cambio);
  const resultado = await ejecutar(['--aplicar'], opciones);
  assert.equal(resultado.omitidos, 1);
  assert.equal(resultado.actualizados, 7);
  const [archivo] = await archivos(carpetaBackups);
  const { cambios } = JSON.parse(await fs.readFile(path.join(carpetaBackups, archivo), 'utf8'));
  assert.ok(!cambios.some(cambio => cambio._id === '6713f1a0c9d8e20015a4b002'));
});

test('--revertir es de prueba por defecto y con --aplicar hace $unset solo de lo que agregó la migración', async t => {
  const documentos = await atlasInicial();
  const eeuu = documentos.find(documento => documento.codigo_iso === 'US');
  eeuu.historia = 'Historia editada a mano en Atlas.';
  const { atlas, opciones, escrituras, carpetaBackups, secuencia } = await preparar(t, { documentos });
  await ejecutar(['--aplicar'], opciones);
  const [archivo] = await archivos(carpetaBackups);
  const ruta = path.join(carpetaBackups, archivo);

  // Un texto agregado por la migración y editado después se conserva al revertir.
  const urss = [...atlas.values()].find(documento => documento.codigo_iso === 'SU');
  urss.historia = 'Historia corregida después de la migración.';

  const escriturasAntes = escrituras.length;
  const prueba = await ejecutar(['--revertir', ruta], { ...opciones, respaldar: noLlamar });
  assert.equal(escrituras.length, escriturasAntes, 'el modo de prueba de la reversión no escribe');
  assert.equal(prueba.prueba, true);

  secuencia.length = 0;
  const reversion = await ejecutar(['--revertir', ruta, '--aplicar'], opciones);
  assert.deepEqual(secuencia.slice(0, 3), ['conectar', 'leer países', 'respaldo']);
  assert.equal(reversion.quitados, reversion.previstos);
  const unsets = escrituras.slice(escriturasAntes).map(({ cambio }) => cambio);
  assert.ok(unsets.every(cambio => cambio.$unset && !cambio.$set));
  // Estados Unidos: la historia editada a mano no la agregó la migración y se conserva.
  assert.equal(atlas.get(eeuu._id).historia, 'Historia editada a mano en Atlas.');
  assert.ok(!('papel_conflictos' in atlas.get(eeuu._id)) && !('fuentes' in atlas.get(eeuu._id)));
  // URSS: se quitan papel y fuentes, pero la historia corregida después se conserva.
  assert.equal(urss.historia, 'Historia corregida después de la migración.');
  assert.ok(!('papel_conflictos' in urss) && !('fuentes' in urss));
  // El resto vuelve a quedar sin los campos.
  const alemania = [...atlas.values()].find(documento => documento.codigo_iso === 'DE');
  assert.deepEqual(Object.keys(alemania).sort(), ['_id', 'codigo_iso', 'nombre']);
});

test('--revertir rechaza archivos que no son de esta migración', async t => {
  const { opciones, carpetaBackups } = await preparar(t);
  await fs.mkdir(carpetaBackups, { recursive: true });
  const ruta = path.join(carpetaBackups, 'otro.json');
  await fs.writeFile(ruta, JSON.stringify([{ _id: '6713f1a0c9d8e20015a4b002', url_nueva: 'x' }]));
  await assert.rejects(ejecutar(['--revertir', ruta], opciones), /no corresponde a esta migración/);
  await fs.writeFile(ruta, JSON.stringify({ migracion: MIGRACION, cambios: [{ _id: '6713f1a0c9d8e20015a4b002', campos: { nombre: 'x' } }] }));
  await assert.rejects(ejecutar(['--revertir', ruta], opciones), /no corresponde a esta migración/);
  await assert.rejects(ejecutar(['--desconocido'], opciones), /Uso: npm run migrar:historia/);
});
