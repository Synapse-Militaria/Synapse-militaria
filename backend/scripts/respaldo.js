// Respaldo de solo lectura de MongoDB (Atlas) y PostgreSQL (Neon) en backups/AAAA-MM-DD_HH-mm-ss.
// Cada ejecución crea una carpeta nueva: se escribe primero en backups/.tmp-<nombre> y solo se
// renombra al terminar sin errores. Después conserva los RESPALDOS_MAXIMOS más recientes.
// Los archivos contienen los datos tal cual (incluidos correos y hashes): backups/ está en .gitignore.
const fsp = require('node:fs/promises');
const path = require('node:path');
const mongoose = require('mongoose');

const { EJSON } = mongoose.mongo.BSON;
const RAIZ = path.resolve(__dirname, '..', '..');
const CARPETA_BASE = path.join(RAIZ, 'backups');
const SCHEMA = path.join(RAIZ, 'database', 'schema.sql');
const PREFIJO_TMP = '.tmp-';
// Nombre de un respaldo terminado: fecha y hora local, con sufijo -2, -3... si se repite el segundo.
const PATRON_RESPALDO = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}(-\d+)?$/;
const RESPALDOS_POR_DEFECTO = 10;

class ErrorRespaldo extends Error {
  constructor(message, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = 'ErrorRespaldo';
  }
}

// Los mensajes de los drivers pueden incluir hosts o usuarios: se reemplazan por la etapa que falló.
async function etapa(descripcion, accion) {
  try {
    return await accion();
  } catch (error) {
    if (error instanceof ErrorRespaldo) throw error;
    throw new ErrorRespaldo(`No se pudo ${descripcion}.`, error);
  }
}

function verificarVariables(env = process.env) {
  const faltan = ['MONGO_URI', 'NEON_URI'].filter(nombre => !String(env[nombre] ?? '').trim());
  if (faltan.length) {
    throw new ErrorRespaldo(`Falta configurar ${faltan.join(' y ')} en el .env (o en las variables de entorno). No se hizo ningún respaldo.`);
  }
}

function leerRespaldosMaximos(env = process.env) {
  const valor = String(env.RESPALDOS_MAXIMOS ?? '').trim();
  if (!valor) return RESPALDOS_POR_DEFECTO;
  if (!/^-?\d+$/.test(valor)) return RESPALDOS_POR_DEFECTO;
  return Math.max(1, Number(valor));
}

const dos = numero => String(numero).padStart(2, '0');

// Hora local y sin ":" para que el nombre también sea válido en Windows.
function nombreRespaldo(fecha = new Date()) {
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}_${dos(fecha.getHours())}-${dos(fecha.getMinutes())}-${dos(fecha.getSeconds())}`;
}

async function existe(ruta) {
  try {
    await fsp.lstat(ruta);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

// Nunca reutiliza un nombre: si ya hay un respaldo (o un temporal) con ese nombre, agrega -2, -3...
async function nombreDisponible(base, nombre) {
  for (let intento = 1; ; intento += 1) {
    const candidato = intento === 1 ? nombre : `${nombre}-${intento}`;
    if (!await existe(path.join(base, candidato)) && !await existe(path.join(base, PREFIJO_TMP + candidato))) return candidato;
  }
}

// Solo borra carpetas temporales creadas por este script (.tmp-<nombre de respaldo>).
async function limpiarTemporales(base = CARPETA_BASE) {
  if (!await existe(base)) return [];
  const entradas = await fsp.readdir(base, { withFileTypes: true });
  const temporales = entradas
    .filter(entrada => entrada.isDirectory() && entrada.name.startsWith(PREFIJO_TMP) && PATRON_RESPALDO.test(entrada.name.slice(PREFIJO_TMP.length)))
    .map(entrada => entrada.name);
  for (const nombre of temporales) await fsp.rm(path.join(base, nombre), { recursive: true, force: true });
  return temporales;
}

// Conserva los `maximo` respaldos más recientes (por nombre, que sigue el orden cronológico).
// Solo considera carpetas reales con nombre de respaldo terminado; nunca toca otros archivos o carpetas.
async function aplicarRetencion(base = CARPETA_BASE, maximo = RESPALDOS_POR_DEFECTO, { conservar } = {}) {
  if (!await existe(base)) return [];
  const limite = Math.max(1, Math.floor(Number(maximo)) || 1);
  const entradas = await fsp.readdir(base, { withFileTypes: true });
  const respaldos = entradas
    .filter(entrada => entrada.isDirectory() && PATRON_RESPALDO.test(entrada.name) && entrada.name !== conservar)
    .map(entrada => entrada.name)
    .sort()
    .reverse();
  // El respaldo recién creado siempre se conserva y cuenta dentro del límite.
  const aConservar = conservar ? limite - 1 : limite;
  const borrar = respaldos.slice(aConservar);
  for (const nombre of borrar) await fsp.rm(path.join(base, nombre), { recursive: true, force: true });
  return borrar;
}

// Evita nombres de archivo inválidos o rutas fuera de la carpeta (por ejemplo "/" o "..").
function nombreArchivo(nombre) {
  const seguro = String(nombre).replace(/[^A-Za-z0-9._-]/g, caracter => encodeURIComponent(caracter).replaceAll('%', '_'));
  return /^\.+$/.test(seguro) ? `_${seguro}` : seguro;
}

async function respaldarMongo(destino, db = mongoose.connection.db) {
  return etapa('leer las colecciones de MongoDB', async () => {
    const colecciones = (await db.listCollections({}, { nameOnly: false }).toArray())
      .filter(coleccion => (coleccion.type ?? 'collection') === 'collection' && !coleccion.name.startsWith('system.'))
      .map(coleccion => coleccion.name)
      .sort();
    const cantidades = {};
    for (const nombre of colecciones) {
      const documentos = await db.collection(nombre).find({}).toArray();
      // EJSON canónico (relaxed: false) conserva ObjectId, fechas y tipos numéricos de BSON.
      await fsp.writeFile(path.join(destino, `${nombreArchivo(nombre)}.json`), EJSON.stringify(documentos, null, 2, { relaxed: false }), { flag: 'wx' });
      cantidades[nombre] = documentos.length;
    }
    return { base: db.databaseName, cantidades };
  });
}

const comillas = identificador => `"${String(identificador).replaceAll('"', '""')}"`;

const SQL_TABLAS = "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name";
const SQL_CLAVES = `SELECT tc.table_name, kcu.column_name
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu
  ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema AND kcu.table_name = tc.table_name
WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY'
ORDER BY tc.table_name, kcu.ordinal_position`;
const SQL_PRIMERAS_COLUMNAS = "SELECT DISTINCT ON (table_name) table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position";

async function respaldarPostgres(destino, pool) {
  if (!pool || typeof pool.connect !== 'function') throw new ErrorRespaldo('No se pudo preparar la conexión a PostgreSQL. Revisa el formato de NEON_URI.');
  const cliente = await etapa('conectar con PostgreSQL', () => pool.connect());
  try {
    return await etapa('leer las tablas de PostgreSQL', async () => {
      // Instantánea consistente de solo lectura: todas las tablas se leen en el mismo momento.
      await cliente.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const tablas = (await cliente.query(SQL_TABLAS)).rows.map(fila => fila.table_name);
      const claves = new Map();
      for (const { table_name, column_name } of (await cliente.query(SQL_CLAVES)).rows) {
        if (!claves.has(table_name)) claves.set(table_name, []);
        claves.get(table_name).push(column_name);
      }
      const primeras = new Map((await cliente.query(SQL_PRIMERAS_COLUMNAS)).rows.map(fila => [fila.table_name, fila.column_name]));
      const cantidades = {};
      for (const tabla of tablas) {
        // Orden estable: por la clave primaria o, si no tiene, por la primera columna.
        const orden = claves.get(tabla) ?? (primeras.has(tabla) ? [primeras.get(tabla)] : []);
        const sql = `SELECT * FROM ${comillas(tabla)}${orden.length ? ` ORDER BY ${orden.map(comillas).join(', ')}` : ''}`;
        const { rows } = await cliente.query(sql);
        await fsp.writeFile(path.join(destino, `${nombreArchivo(tabla)}.json`), JSON.stringify(rows, null, 2), { flag: 'wx' });
        cantidades[tabla] = rows.length;
      }
      await cliente.query('COMMIT');
      return { cantidades };
    });
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    cliente.release();
  }
}

const sumar = cantidades => Object.values(cantidades).reduce((total, cantidad) => total + cantidad, 0);

async function crearRespaldo({ base = CARPETA_BASE, db = mongoose.connection.db, pool, schema = SCHEMA, fecha = new Date() } = {}) {
  await etapa('crear la carpeta de respaldos', () => fsp.mkdir(base, { recursive: true }));
  const nombre = await nombreDisponible(base, nombreRespaldo(fecha));
  const temporal = path.join(base, PREFIJO_TMP + nombre);
  await etapa('crear la carpeta temporal del respaldo', () => fsp.mkdir(temporal));
  try {
    await fsp.mkdir(path.join(temporal, 'mongodb'));
    await fsp.mkdir(path.join(temporal, 'postgres'));
    const mongo = await respaldarMongo(path.join(temporal, 'mongodb'), db);
    const postgres = await respaldarPostgres(path.join(temporal, 'postgres'), pool);
    await etapa('copiar database/schema.sql', () => fsp.copyFile(schema, path.join(temporal, 'schema.sql')));
    // Solo cantidades: nada de URIs, hosts, correos ni hashes.
    const resumen = {
      fecha: fecha.toISOString(),
      mongodb: { base: mongo.base, colecciones: mongo.cantidades, total_documentos: sumar(mongo.cantidades) },
      postgresql: { tablas: postgres.cantidades, total_filas: sumar(postgres.cantidades) },
    };
    await etapa('escribir resumen.json', () => fsp.writeFile(path.join(temporal, 'resumen.json'), `${JSON.stringify(resumen, null, 2)}\n`, { flag: 'wx' }));
    // Comprueba otra vez justo antes de renombrar: nunca se reemplaza un respaldo existente.
    const final = path.join(base, nombre);
    if (await existe(final)) throw new ErrorRespaldo('Ya existe una carpeta con el nombre del respaldo; no se sobrescribió.');
    await etapa('terminar el respaldo (renombrar la carpeta temporal)', () => fsp.rename(temporal, final));
    return { nombre, carpeta: final, resumen };
  } catch (error) {
    await fsp.rm(temporal, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

function mostrarResumen({ carpeta, resumen }, borrados, log = console.log) {
  const relativa = path.relative(process.cwd(), carpeta) || carpeta;
  const filas = [
    ...Object.entries(resumen.mongodb.colecciones).map(([nombre, cantidad]) => [`MongoDB · ${nombre}`, cantidad, 'documentos']),
    ...Object.entries(resumen.postgresql.tablas).map(([nombre, cantidad]) => [`PostgreSQL · ${nombre}`, cantidad, 'filas']),
  ];
  const ancho = Math.max(0, ...filas.map(([nombre]) => nombre.length));
  log(`Respaldo creado en ${relativa}`);
  log(`Base de MongoDB: ${resumen.mongodb.base}`);
  for (const [nombre, cantidad, unidad] of filas) log(`  ${nombre.padEnd(ancho)}  ${String(cantidad).padStart(6)} ${unidad}`);
  log(`  Total MongoDB: ${resumen.mongodb.total_documentos} documentos · Total PostgreSQL: ${resumen.postgresql.total_filas} filas`);
  log(`Respaldos antiguos borrados: ${borrados.length}`);
}

// Flujo completo. Las dependencias se pueden reemplazar en las pruebas.
async function ejecutar({
  base = CARPETA_BASE,
  env = process.env,
  conectarMongo = uri => mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 }).then(() => mongoose.connection.db),
  obtenerPool = () => require('../neon').pool,
  fecha = new Date(),
  log = console.log,
  avisar = console.warn,
} = {}) {
  // Se comprueba antes de cargar neon.js, que se conecta solo al importarse si hay NEON_URI.
  verificarVariables(env);
  const maximo = leerRespaldosMaximos(env);
  const temporales = await limpiarTemporales(base);
  if (temporales.length) avisar(`Se borraron ${temporales.length} carpeta(s) temporal(es) de respaldos que no terminaron.`);
  const pool = obtenerPool();
  if (!pool) throw new ErrorRespaldo('No se pudo preparar la conexión a PostgreSQL. Revisa el formato de NEON_URI.');
  const db = await etapa('conectar con MongoDB', () => conectarMongo(env.MONGO_URI));
  const respaldo = await crearRespaldo({ base, db, pool, fecha });
  const borrados = await etapa('aplicar la retención de respaldos', () => aplicarRetencion(base, maximo, { conservar: respaldo.nombre }));
  mostrarResumen(respaldo, borrados, log);
  return { ...respaldo, borrados };
}

async function main() {
  try {
    await ejecutar();
  } catch (error) {
    process.exitCode = 1;
    console.error(error instanceof ErrorRespaldo ? error.message : 'El respaldo falló por un error inesperado.');
    console.error('No quedó ninguna carpeta de respaldo a medias.');
  } finally {
    await mongoose.disconnect().catch(() => {});
    // Solo se cierra el pool si neon.js llegó a cargarse.
    const neonCargado = require.cache[require.resolve('../neon')];
    await neonCargado?.exports.pool?.end().catch(() => {});
  }
}

if (require.main === module) main();

module.exports = {
  ErrorRespaldo,
  PATRON_RESPALDO,
  verificarVariables,
  leerRespaldosMaximos,
  nombreRespaldo,
  limpiarTemporales,
  aplicarRetencion,
  respaldarMongo,
  respaldarPostgres,
  crearRespaldo,
  ejecutar,
  main,
};
