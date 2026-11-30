const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');
const {
  ErrorRespaldo, verificarVariables, leerRespaldosMaximos, nombreRespaldo,
  limpiarTemporales, aplicarRetencion, crearRespaldo, ejecutar,
} = require('../scripts/respaldo');

// Ninguna prueba se conecta a una base real: mongoose.connection.db y el pool de Neon se simulan,
// y los respaldos se escriben en una carpeta temporal de os.tmpdir() que se borra al terminar.
const { ObjectId, EJSON } = mongoose.mongo.BSON;
const HASH = `scrypt:${'a1'.repeat(16)}:${'b2'.repeat(64)}`;
const EMAIL = 'general@ejemplo.cl';
const URI_MONGO = 'mongodb+srv://usuario-simulado:clave-simulada@cluster-simulado.example.net/synapse-militaria';
const URI_NEON = 'postgresql://usuario-simulado:clave-simulada@host-simulado.example.net/neondb';
const ID_ARMA = new ObjectId('6713f1a0c9d8e20015a4b101');
const FECHA = new Date(2026, 10, 27, 9, 5, 7);

let base;
beforeEach(async () => { base = await fsp.mkdtemp(path.join(os.tmpdir(), 'respaldo-test-')); });
afterEach(async () => {
  mock.restoreAll();
  await fsp.rm(base, { recursive: true, force: true });
});

function simularMongo(colecciones = {
  Armas: [{ _id: ID_ARMA, nombre: 'M1 Garand', creado: new Date('2026-11-01T10:00:00Z') }, { _id: new ObjectId(), nombre: 'Mosin-Nagant' }],
  Paises_Facciones: [{ _id: new ObjectId(), nombre: 'Estados Unidos' }],
  Eventos_Conflictos: [],
}) {
  const leidas = [];
  return {
    leidas,
    db: {
      databaseName: 'synapse-militaria',
      listCollections: () => ({ toArray: async () => [
        ...Object.keys(colecciones).map(name => ({ name, type: 'collection' })),
        { name: 'vista_resumen', type: 'view' },
        { name: 'system.views', type: 'collection' },
      ] }),
      collection: nombre => ({ find: () => ({ toArray: async () => { leidas.push(nombre); return colecciones[nombre].map(documento => ({ ...documento })); } }) }),
    },
  };
}

function simularNeon({ fallarEn } = {}) {
  const tablas = {
    roles: [{ id: 1, nombre: 'Administrador General' }, { id: 3, nombre: 'Usuario' }],
    usuarios: [{ id: 1, nombre: 'General', email: EMAIL, password_hash: HASH, rol_id: 1, cuenta_activa: true, ultimo_acceso: null, creado_en: new Date('2026-11-01T10:00:00Z') }],
    recuperaciones_password: [],
    'tabla "rara"': [{ codigo: 'x' }],
  };
  const consultas = [];
  let releases = 0;
  const cliente = {
    async query(sql) {
      consultas.push(sql);
      if (fallarEn && sql.includes(fallarEn)) throw new Error('connect ECONNREFUSED host-simulado.example.net:5432');
      if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)) return { rows: [] };
      if (sql.includes("table_type = 'BASE TABLE'")) return { rows: Object.keys(tablas).sort().map(table_name => ({ table_name })) };
      if (sql.includes("constraint_type = 'PRIMARY KEY'")) return { rows: ['recuperaciones_password', 'roles', 'usuarios'].map(table_name => ({ table_name, column_name: 'id' })) };
      if (sql.includes('DISTINCT ON (table_name)')) return { rows: [...['recuperaciones_password', 'roles', 'usuarios'].map(table_name => ({ table_name, column_name: 'id' })), { table_name: 'tabla "rara"', column_name: 'codigo' }] };
      const tabla = sql.match(/^SELECT \* FROM "((?:[^"]|"")+)"/)?.[1].replaceAll('""', '"');
      if (tabla in tablas) return { rows: structuredClone(tablas[tabla]) };
      throw new Error(`Consulta no esperada en la prueba: ${sql}`);
    },
    release: () => { releases += 1; },
  };
  return { pool: { connect: async () => cliente }, consultas, releases: () => releases };
}

const entradas = async carpeta => (await fsp.readdir(carpeta)).sort();
const leerJson = archivo => JSON.parse(fs.readFileSync(archivo, 'utf8'));

test('crea la carpeta con mongodb/, postgres/, schema.sql y resumen.json con las cantidades correctas', async () => {
  const { db, leidas } = simularMongo();
  const { pool, consultas, releases } = simularNeon();
  const { nombre, carpeta, resumen } = await crearRespaldo({ base, db, pool, fecha: FECHA });

  assert.equal(nombre, '2026-11-27_09-05-07');
  assert.equal(carpeta, path.join(base, nombre));
  assert.deepEqual(await entradas(base), [nombre]);
  assert.deepEqual(await entradas(carpeta), ['mongodb', 'postgres', 'resumen.json', 'schema.sql']);
  assert.deepEqual(await entradas(path.join(carpeta, 'mongodb')), ['Armas.json', 'Eventos_Conflictos.json', 'Paises_Facciones.json']);
  assert.deepEqual(await entradas(path.join(carpeta, 'postgres')), ['recuperaciones_password.json', 'roles.json', 'tabla _22rara_22.json', 'usuarios.json'].map(n => n.replace(' ', '_20')));
  assert.deepEqual(leidas.sort(), ['Armas', 'Eventos_Conflictos', 'Paises_Facciones'], 'no lee vistas ni colecciones system.*');
  assert.equal(fs.readFileSync(path.join(carpeta, 'schema.sql'), 'utf8'), fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'schema.sql'), 'utf8'));

  assert.deepEqual(leerJson(path.join(carpeta, 'resumen.json')), resumen);
  assert.equal(resumen.fecha, FECHA.toISOString());
  assert.deepEqual(resumen.mongodb, { base: 'synapse-militaria', colecciones: { Armas: 2, Eventos_Conflictos: 0, Paises_Facciones: 1 }, total_documentos: 3 });
  assert.deepEqual(resumen.postgresql, { tablas: { recuperaciones_password: 0, roles: 2, 'tabla "rara"': 1, usuarios: 1 }, total_filas: 4 });
  assert.equal(leerJson(path.join(carpeta, 'postgres', 'roles.json')).length, 2);

  // Nombres entre comillas dobles (con escape) y orden estable por la clave primaria o la primera columna.
  assert.ok(consultas.includes('SELECT * FROM "usuarios" ORDER BY "id"'));
  assert.ok(consultas.includes('SELECT * FROM "tabla ""rara""" ORDER BY "codigo"'));
  assert.equal(consultas.at(-1), 'COMMIT');
  assert.equal(releases(), 1);
});

test('el JSON de MongoDB usa EJSON y conserva ObjectId y fechas', async () => {
  const { db } = simularMongo();
  const { carpeta } = await crearRespaldo({ base, db, pool: simularNeon().pool, fecha: FECHA });
  const texto = fs.readFileSync(path.join(carpeta, 'mongodb', 'Armas.json'), 'utf8');
  assert.match(texto, /"\$oid": "6713f1a0c9d8e20015a4b101"/);
  assert.match(texto, /"\$date": \{\s*"\$numberLong": "\d+"/);
  const documentos = EJSON.parse(texto, { relaxed: false });
  assert.ok(documentos[0]._id instanceof ObjectId);
  assert.ok(documentos[0]._id.equals(ID_ARMA));
  assert.ok(documentos[0].creado instanceof Date);
});

test('dos ejecuciones seguidas crean dos carpetas distintas sin sobrescribir', async () => {
  const primera = await crearRespaldo({ base, db: simularMongo().db, pool: simularNeon().pool, fecha: FECHA });
  const original = fs.readFileSync(path.join(primera.carpeta, 'resumen.json'), 'utf8');
  const segunda = await crearRespaldo({ base, db: simularMongo().db, pool: simularNeon().pool, fecha: FECHA });
  assert.equal(primera.nombre, '2026-11-27_09-05-07');
  assert.equal(segunda.nombre, '2026-11-27_09-05-07-2');
  assert.deepEqual(await entradas(base), [primera.nombre, segunda.nombre]);
  assert.equal(fs.readFileSync(path.join(primera.carpeta, 'resumen.json'), 'utf8'), original);
});

test('el nombre usa la hora local y no contiene ":"', () => {
  assert.equal(nombreRespaldo(new Date(2026, 0, 2, 3, 4, 5)), '2026-01-02_03-04-05');
  assert.ok(!nombreRespaldo().includes(':'));
});

test('la retención deja solo los N más recientes y no borra carpetas ni archivos con otro nombre', async () => {
  const respaldos = ['2026-11-01_10-00-00', '2026-11-02_10-00-00', '2026-11-02_10-00-00-2', '2026-11-03_08-30-00', '2026-11-04_23-59-59'];
  for (const nombre of respaldos) await fsp.mkdir(path.join(base, nombre));
  const otros = ['notas', '2026-11-01', 'backup-viejo', '.tmp-cualquier-cosa'];
  for (const nombre of otros) await fsp.mkdir(path.join(base, nombre));
  await fsp.writeFile(path.join(base, '2026-10-01_10-00-00'), 'archivo, no carpeta');
  await fsp.writeFile(path.join(base, 'synapse-militaria-20261101T000000Z.archive.gz'), 'respaldo de Compose');

  const borrados = await aplicarRetencion(base, 2);
  assert.deepEqual(borrados.sort(), ['2026-11-01_10-00-00', '2026-11-02_10-00-00', '2026-11-02_10-00-00-2']);
  assert.deepEqual(await entradas(base), ['.tmp-cualquier-cosa', '2026-10-01_10-00-00', '2026-11-01', '2026-11-03_08-30-00', '2026-11-04_23-59-59', 'backup-viejo', 'notas', 'synapse-militaria-20261101T000000Z.archive.gz']);
});

test('la retención nunca borra el respaldo recién creado, aunque tenga un nombre más antiguo', async () => {
  for (const nombre of ['2026-12-01_10-00-00', '2026-12-02_10-00-00', '2026-11-27_09-05-07']) await fsp.mkdir(path.join(base, nombre));
  const borrados = await aplicarRetencion(base, 2, { conservar: '2026-11-27_09-05-07' });
  assert.deepEqual(borrados, ['2026-12-01_10-00-00']);
  assert.deepEqual(await entradas(base), ['2026-11-27_09-05-07', '2026-12-02_10-00-00']);
});

test('RESPALDOS_MAXIMOS usa 10 por defecto y como mínimo 1', () => {
  assert.equal(leerRespaldosMaximos({}), 10);
  assert.equal(leerRespaldosMaximos({ RESPALDOS_MAXIMOS: '3' }), 3);
  assert.equal(leerRespaldosMaximos({ RESPALDOS_MAXIMOS: '0' }), 1);
  assert.equal(leerRespaldosMaximos({ RESPALDOS_MAXIMOS: '-4' }), 1);
  assert.equal(leerRespaldosMaximos({ RESPALDOS_MAXIMOS: 'muchos' }), 10);
});

test('al empezar borra solo las carpetas .tmp-* de respaldos que no terminaron', async () => {
  await fsp.mkdir(path.join(base, '.tmp-2026-11-01_10-00-00', 'mongodb'), { recursive: true });
  await fsp.mkdir(path.join(base, '.tmp-otra-cosa'));
  assert.deepEqual(await limpiarTemporales(base), ['.tmp-2026-11-01_10-00-00']);
  assert.deepEqual(await entradas(base), ['.tmp-otra-cosa']);
});

test('si falla a la mitad no queda carpeta final ni .tmp y la transacción hace ROLLBACK', async () => {
  const { pool, consultas, releases } = simularNeon({ fallarEn: 'FROM "usuarios"' });
  await fsp.mkdir(path.join(base, '2026-11-01_10-00-00'));
  await assert.rejects(crearRespaldo({ base, db: simularMongo().db, pool, fecha: FECHA }), error => {
    assert.ok(error instanceof ErrorRespaldo);
    assert.equal(error.message, 'No se pudo leer las tablas de PostgreSQL.');
    assert.ok(!error.message.includes('host-simulado'));
    return true;
  });
  assert.deepEqual(await entradas(base), ['2026-11-01_10-00-00'], 'solo queda el respaldo anterior');
  assert.equal(consultas.at(-1), 'ROLLBACK');
  assert.ok(!consultas.includes('COMMIT'));
  assert.equal(releases(), 1);
});

test('la lectura de PostgreSQL usa una transacción REPEATABLE READ READ ONLY', async () => {
  const { pool, consultas } = simularNeon();
  await crearRespaldo({ base, db: simularMongo().db, pool, fecha: FECHA });
  assert.equal(consultas[0], 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  assert.ok(consultas.every(sql => !/^\s*(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE)\b/i.test(sql)));
});

for (const [falta, env] of [
  ['MONGO_URI', { NEON_URI: URI_NEON }],
  ['NEON_URI', { MONGO_URI: URI_MONGO }],
  ['MONGO_URI y NEON_URI', {}],
]) {
  test(`si falta ${falta} termina con un error claro sin conectarse`, async () => {
    const conectarMongo = mock.fn(async () => simularMongo().db);
    const obtenerPool = mock.fn(() => simularNeon().pool);
    await assert.rejects(ejecutar({ base, env, conectarMongo, obtenerPool, log: () => {}, avisar: () => {} }), new RegExp(`^ErrorRespaldo: Falta configurar ${falta} `));
    assert.throws(() => verificarVariables({ ...env, MONGO_URI: env.MONGO_URI ?? '   ' }), /Falta configurar/);
    assert.equal(conectarMongo.mock.callCount(), 0);
    assert.equal(obtenerPool.mock.callCount(), 0);
    assert.deepEqual(await entradas(base), []);
  });
}

test('ejecutar crea el respaldo, aplica la retención y resumen.json no contiene URIs, correos ni hashes', async () => {
  for (const nombre of ['2026-11-01_10-00-00', '2026-11-02_10-00-00']) await fsp.mkdir(path.join(base, nombre));
  await fsp.mkdir(path.join(base, '.tmp-2026-11-26_10-00-00'));
  const salida = [];
  const avisos = [];
  const conectarMongo = mock.fn(async () => simularMongo().db);
  const resultado = await ejecutar({
    base, fecha: FECHA, env: { MONGO_URI: URI_MONGO, NEON_URI: URI_NEON, RESPALDOS_MAXIMOS: '2' },
    conectarMongo, obtenerPool: () => simularNeon().pool, log: linea => salida.push(linea), avisar: linea => avisos.push(linea),
  });

  assert.equal(conectarMongo.mock.calls[0].arguments[0], URI_MONGO);
  assert.deepEqual(resultado.borrados, ['2026-11-01_10-00-00']);
  assert.deepEqual(await entradas(base), ['2026-11-02_10-00-00', '2026-11-27_09-05-07']);
  assert.match(avisos.join('\n'), /Se borraron 1 carpeta\(s\) temporal\(es\)/);
  assert.match(salida.join('\n'), /PostgreSQL · usuarios\s+1 filas/);
  assert.match(salida.join('\n'), /Respaldos antiguos borrados: 1/);

  const texto = fs.readFileSync(path.join(resultado.carpeta, 'resumen.json'), 'utf8') + salida.join('\n');
  for (const sensible of [URI_MONGO, URI_NEON, 'cluster-simulado', 'host-simulado', 'clave-simulada', EMAIL, HASH, 'scrypt:']) {
    assert.ok(!texto.includes(sensible), `no debe incluir ${sensible}`);
  }
  // El respaldo sí guarda los datos completos de las tablas (por eso backups/ está en .gitignore).
  assert.equal(leerJson(path.join(resultado.carpeta, 'postgres', 'usuarios.json'))[0].email, EMAIL);
});

test('si MongoDB no conecta, el error no muestra la URI ni el host y no queda carpeta', async () => {
  const conectarMongo = async () => { throw new Error(`querySrv ENOTFOUND _mongodb._tcp.cluster-simulado.example.net (${URI_MONGO})`); };
  await assert.rejects(ejecutar({ base, env: { MONGO_URI: URI_MONGO, NEON_URI: URI_NEON }, conectarMongo, obtenerPool: () => simularNeon().pool, log: () => {}, avisar: () => {} }), error => {
    assert.equal(error.message, 'No se pudo conectar con MongoDB.');
    return true;
  });
  assert.deepEqual(await entradas(base), []);
});
