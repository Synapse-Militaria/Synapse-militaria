// Agrega historia, papel_conflictos y fuentes a los países de Paises_Facciones a partir de los datos
// locales (frontend/src/data/historiaPaises.js, incorporados en mockData.js), comparando por _id.
//   npm run migrar:historia                         modo de prueba: solo lee y muestra qué se agregaría
//   npm run migrar:historia -- --aplicar            respaldo obligatorio y luego $set de lo que falta
//   npm run migrar:historia -- --revertir <archivo> modo de prueba de la reversión
//   npm run migrar:historia -- --revertir <archivo> --aplicar   respaldo y $unset de lo agregado
// Nunca pisa textos existentes: solo escribe los campos que el documento no tiene.
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const mongoose = require('mongoose');
const { Pool } = require('pg');
const { Pais, Conflicto } = require('../models/armaModel');
const respaldo = require('./respaldo');

const RAIZ = path.resolve(__dirname, '..', '..');
const BACKUPS = path.join(RAIZ, 'backups');
const DATOS = path.join(RAIZ, 'frontend', 'src', 'data', 'mockData.js');
const MIGRACION = 'historia-paises-2026-11-28';
const CAMPOS = ['historia', 'papel_conflictos', 'fuentes'];
const CAMPOS_PAIS = `_id nombre ${CAMPOS.join(' ')}`;

class ErrorMigracion extends Error {}

function leerArgumentos(args) {
  const opciones = { aplicar: false, revertir: null };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--aplicar' && !opciones.aplicar) {
      opciones.aplicar = true;
    } else if (arg === '--revertir' && !opciones.revertir && args[i + 1] && !args[i + 1].startsWith('--')) {
      opciones.revertir = args[++i];
    } else {
      throw new ErrorMigracion('Uso: npm run migrar:historia -- [--revertir <archivo>] [--aplicar].');
    }
  }
  return opciones;
}

function leerConfiguracion(env, aplicar) {
  const claves = ['MONGO_URI'];
  if (aplicar) claves.push('NEON_URI'); // El respaldo obligatorio también lee PostgreSQL.
  const faltan = claves.filter(clave => !env[clave]?.trim());
  if (faltan.length) throw new ErrorMigracion(`Falta configurar: ${faltan.join(', ')}.`);
  return { mongoUri: env.MONGO_URI.trim() };
}

// La salida solo muestra nombres de países: nunca URIs, hosts, correos, tokens ni identificadores.
function sanearTexto(valor, config) {
  let texto = String(valor ?? '');
  if (config?.mongoUri) texto = texto.replaceAll(config.mongoUri, '[oculto]');
  return texto.replace(/\b[\w+.-]+:\/\/\S+/g, '[dirección oculta]')
    .replace(/\b[\w.+-]+@[\w.-]+\.\w+/g, '[correo oculto]')
    .replace(/\b(?:[a-z\d-]+\.)+(?:mongodb\.net|neon\.tech)\b/gi, '[host oculto]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[token oculto]')
    .replace(/\b[a-f\d]{24,}\b/gi, '[valor oculto]')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ').slice(0, 200);
}

const vacio = valor => valor == null || valor === '' || (Array.isArray(valor) && !valor.length);
const esObjectId = valor => typeof valor === 'string' && /^[a-f\d]{24}$/i.test(valor);

// Forma comparable de cada campo (los ObjectId leídos de Atlas pasan a texto).
function normalizarCampo(campo, valor) {
  if (campo === 'historia') return typeof valor === 'string' ? valor : null;
  if (!Array.isArray(valor)) return null;
  if (campo === 'papel_conflictos') return valor.map(item => ({ id_evento: String(item?.id_evento ?? ''), papel: String(item?.papel ?? '') }));
  return valor.map(item => ({ titulo: String(item?.titulo ?? ''), url: String(item?.url ?? '') }));
}

const iguales = (campo, a, b) => JSON.stringify(normalizarCampo(campo, a)) === JSON.stringify(normalizarCampo(campo, b));

async function cargarCatalogo() {
  const { countries } = await import(pathToFileURL(DATOS).href);
  return countries;
}

// Compara cada país local con datos de historia contra su documento de Atlas (por _id).
function planificar(paisesAtlas, paisesLocales, idsConflictos) {
  const existentes = new Set(idsConflictos.map(String));
  const porId = new Map(paisesAtlas.map(pais => [String(pais._id), pais]));
  const conDatos = paisesLocales.filter(pais => !vacio(pais.historia) || !vacio(pais.papel_conflictos) || !vacio(pais.fuentes));
  const locales = new Set(conDatos.map(pais => String(pais._id)));
  const lotes = conDatos.map(local => {
    const actual = porId.get(String(local._id));
    if (!actual) return { pais: local, enAtlas: false, campos: {}, estado: {}, omitidos: 0 };
    const campos = {};
    const estado = {};
    let omitidos = 0;
    for (const campo of CAMPOS) {
      if (!vacio(actual[campo])) { estado[campo] = 'existente'; continue; }
      let valor = normalizarCampo(campo, local[campo]);
      if (campo === 'papel_conflictos' && valor) {
        // Solo los papeles cuyo conflicto existe en Eventos_Conflictos.
        const validos = valor.filter(item => esObjectId(item.id_evento) && existentes.has(item.id_evento));
        omitidos = valor.length - validos.length;
        valor = validos;
      }
      if (vacio(valor)) { estado[campo] = 'sin-datos'; continue; }
      campos[campo] = valor;
      estado[campo] = 'nuevo';
    }
    return { pais: actual, enAtlas: true, campos, estado, omitidos };
  });
  // Países de Atlas sin datos locales (por ejemplo, creados desde el panel): se listan sin cambios.
  for (const pais of paisesAtlas) {
    if (!locales.has(String(pais._id))) lotes.push({ pais, enAtlas: true, sinDatosLocales: true, campos: {}, estado: {}, omitidos: 0 });
  }
  return lotes.sort((a, b) => String(a.pais.nombre).localeCompare(String(b.pais.nombre), 'es'));
}

function describir(lote, campo) {
  if (!lote.enAtlas) return 'no está en Atlas';
  if (lote.sinDatosLocales) return 'sin datos locales';
  const estado = lote.estado[campo];
  if (estado === 'existente') return 'ya tiene';
  if (estado === 'sin-datos') return campo === 'papel_conflictos' && lote.omitidos ? `${lote.omitidos} omitidos` : 'sin datos';
  if (campo === 'historia') return 'se agregaría';
  const cantidad = lote.campos[campo].length;
  return `${cantidad} se agregaría${cantidad === 1 ? '' : 'n'}${campo === 'papel_conflictos' && lote.omitidos ? ` (${lote.omitidos} omitidos)` : ''}`;
}

function mostrarPlan(lotes, log, config) {
  log.table(lotes.map(lote => ({
    País: sanearTexto(lote.pais.nombre, config),
    Historia: describir(lote, 'historia'),
    'Papel en conflictos': describir(lote, 'papel_conflictos'),
    Fuentes: describir(lote, 'fuentes'),
  })));
  const conCambios = lotes.filter(lote => Object.keys(lote.campos).length);
  return {
    paises: lotes.length,
    conCambios: conCambios.length,
    historia: conCambios.filter(lote => lote.campos.historia).length,
    papeles: conCambios.reduce((total, lote) => total + (lote.campos.papel_conflictos?.length ?? 0), 0),
    fuentes: conCambios.reduce((total, lote) => total + (lote.campos.fuentes?.length ?? 0), 0),
  };
}

// Condición de "campo ausente" para no pisar un texto escrito entre la lectura y la escritura.
function filtroAusentes(id, campos) {
  const filtro = { _id: id };
  for (const campo of campos) filtro[campo] = { $in: campo === 'historia' ? [null, ''] : [null, []] };
  return filtro;
}

async function crearRegistro(carpeta, fecha) {
  await fs.mkdir(carpeta, { recursive: true });
  const prefijo = `migracion-historia-${respaldo.nombreRespaldo(fecha)}`;
  let ruta;
  for (let sufijo = 1; ; sufijo += 1) {
    ruta = path.join(carpeta, `${prefijo}${sufijo === 1 ? '' : `-${sufijo}`}.json`);
    try {
      await fs.writeFile(ruta, `${JSON.stringify({ migracion: MIGRACION, cambios: [] }, null, 2)}\n`, { flag: 'wx', mode: 0o600, flush: true });
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  return {
    ruta,
    async escribir(cambios) {
      const temporal = `${ruta}.${randomUUID()}.tmp`;
      try {
        await fs.writeFile(temporal, `${JSON.stringify({ migracion: MIGRACION, cambios }, null, 2)}\n`, { flag: 'wx', mode: 0o600, flush: true });
        await fs.rename(temporal, ruta);
      } finally {
        await fs.unlink(temporal).catch(() => {});
      }
    },
  };
}

async function aplicarMigracion(lotes, { modelo, migraciones, registro, fecha, log, config }) {
  const cambios = [];
  let omitidos = 0;
  for (const lote of lotes) {
    const nombres = Object.keys(lote.campos);
    if (!nombres.length) continue;
    const entrada = { _id: String(lote.pais._id), campos: lote.campos };
    // El archivo de reversión se guarda antes de escribir en Atlas.
    await registro.escribir([...cambios, entrada]);
    let resultado;
    try {
      resultado = await modelo.updateOne(filtroAusentes(entrada._id, nombres), { $set: lote.campos });
    } catch {
      throw new ErrorMigracion('Atlas no confirmó una actualización. Revisa el archivo de reversión antes de reintentar.');
    }
    if (resultado.acknowledged === false) {
      throw new ErrorMigracion('Atlas no confirmó una actualización. Revisa el archivo de reversión antes de reintentar.');
    }
    if (resultado.matchedCount !== 1) {
      await registro.escribir(cambios);
      omitidos += 1;
      log.warn(`${sanearTexto(lote.pais.nombre, config)}: se omitió porque sus datos cambiaron durante la migración.`);
      continue;
    }
    cambios.push(entrada);
  }
  if (cambios.length) {
    await migraciones.updateOne(
      { _id: MIGRACION },
      { $setOnInsert: { completada_en: fecha }, $set: { ultima_ejecucion: fecha, ultimo_archivo: path.basename(registro.ruta), paises_actualizados: cambios.length }, $unset: { revertida_en: '' } },
      { upsert: true },
    );
  }
  return { actualizados: cambios.length, omitidos };
}

async function leerCambios(archivo) {
  let contenido;
  try {
    contenido = JSON.parse(await fs.readFile(archivo, 'utf8'));
  } catch {
    throw new ErrorMigracion('No se pudo leer el archivo de reversión como JSON.');
  }
  const cambios = contenido?.cambios;
  if (contenido?.migracion !== MIGRACION || !Array.isArray(cambios) || cambios.some(cambio => !esObjectId(cambio?._id) ||
    !cambio.campos || typeof cambio.campos !== 'object' || !Object.keys(cambio.campos).length ||
    Object.keys(cambio.campos).some(campo => !CAMPOS.includes(campo)))) {
    throw new ErrorMigracion('El archivo de reversión no corresponde a esta migración.');
  }
  return cambios;
}

// Solo se quita un campo si todavía tiene exactamente el valor que agregó la migración.
function planReversion(paises, cambios) {
  const porId = new Map(paises.map(pais => [String(pais._id), pais]));
  return cambios.map(cambio => {
    const pais = porId.get(cambio._id);
    const quitar = pais ? Object.keys(cambio.campos).filter(campo => iguales(campo, pais[campo], cambio.campos[campo])) : [];
    const editados = pais ? Object.keys(cambio.campos).filter(campo => !quitar.includes(campo)) : [];
    return { pais, cambio, quitar, editados };
  }).filter(lote => lote.pais);
}

async function revertirCampos(lotes, { modelo, migraciones, fecha, log, config }) {
  let quitados = 0;
  for (const { pais, quitar } of lotes) {
    if (!quitar.length) continue;
    const resultado = await modelo.updateOne({ _id: pais._id }, { $unset: Object.fromEntries(quitar.map(campo => [campo, ''])) });
    if (resultado.acknowledged === false) throw new ErrorMigracion('Atlas no confirmó una reversión.');
    if (resultado.matchedCount === 1) quitados += quitar.length;
    else log.warn(`${sanearTexto(pais.nombre, config)}: no se encontró durante la reversión.`);
  }
  if (quitados) await migraciones.updateOne({ _id: MIGRACION }, { $set: { revertida_en: fecha } });
  return quitados;
}

async function ejecutarRespaldo({ env, db, base, fecha }) {
  const uri = new URL(env.NEON_URI);
  uri.searchParams.delete('sslmode');
  uri.searchParams.delete('uselibpqcompat');
  const pool = new Pool({ connectionString: uri.href, ssl: { rejectUnauthorized: true }, connectionTimeoutMillis: 5000 });
  pool.on('error', () => {});
  try {
    await respaldo.crearRespaldo({ base, db, pool, fecha });
  } finally {
    await pool.end().catch(() => {});
  }
}

async function ejecutar(args, {
  env = process.env,
  modelos = { Pais, Conflicto },
  conectar = async uri => {
    await mongoose.connect(uri, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10_000 });
    return mongoose.connection.db;
  },
  cerrar = () => mongoose.disconnect(),
  respaldar = ejecutarRespaldo,
  cargarPaises = cargarCatalogo,
  carpetaBackups = BACKUPS,
  fecha = new Date(),
  log = console,
} = {}) {
  const { aplicar, revertir } = leerArgumentos(args);
  const config = leerConfiguracion(env, aplicar);
  const cambios = revertir ? await leerCambios(revertir) : null;
  const locales = revertir ? [] : await cargarPaises();
  try {
    let db;
    try {
      db = await conectar(config.mongoUri);
    } catch {
      throw new ErrorMigracion('No se pudo conectar a Atlas para leer los países.');
    }
    const migraciones = () => db.collection('Migraciones_Catalogo');
    async function respaldoPrevio() {
      try {
        await respaldar({ env, db, base: carpetaBackups, fecha });
      } catch {
        throw new ErrorMigracion('Falló el respaldo obligatorio. Operación detenida.');
      }
    }

    if (revertir) {
      let paises;
      try {
        paises = await modelos.Pais.find({ _id: { $in: [...new Set(cambios.map(cambio => cambio._id))] } }, CAMPOS_PAIS).lean();
      } catch {
        throw new ErrorMigracion('No se pudieron leer los países de Atlas.');
      }
      const lotes = planReversion(paises, cambios);
      log.table(lotes.map(({ pais, quitar, editados }) => ({
        País: sanearTexto(pais.nombre, config),
        'Se quitaría': quitar.join(', ') || '—',
        'Editado después (se conserva)': editados.join(', ') || '—',
      })));
      const previstos = lotes.reduce((total, lote) => total + lote.quitar.length, 0);
      if (!aplicar || !previstos) return { previstos, quitados: 0, prueba: !aplicar };
      await respaldoPrevio();
      const quitados = await revertirCampos(lotes, { modelo: modelos.Pais, migraciones: migraciones(), fecha, log, config });
      log.log(`Campos quitados: ${quitados}.`);
      return { previstos, quitados };
    }

    if (aplicar) await respaldoPrevio();
    let paises;
    let conflictos;
    try {
      paises = await modelos.Pais.find({}, CAMPOS_PAIS).sort({ nombre: 1 }).lean();
      conflictos = await modelos.Conflicto.find({}, '_id').lean();
    } catch {
      throw new ErrorMigracion('No se pudieron leer los países o conflictos de Atlas.');
    }
    const lotes = planificar(paises, locales, conflictos.map(conflicto => conflicto._id));
    const resumen = mostrarPlan(lotes, log, config);
    if (!aplicar) return resumen;
    if (!resumen.conCambios) {
      log.log('No hay campos que agregar: la migración ya está aplicada.');
      return { ...resumen, actualizados: 0, omitidos: 0 };
    }

    const registro = await crearRegistro(carpetaBackups, fecha);
    log.log(`Archivo de reversión: backups/${path.basename(registro.ruta)}`);
    const resultado = await aplicarMigracion(lotes, { modelo: modelos.Pais, migraciones: migraciones(), registro, fecha, log, config });
    log.table([resultado]);
    return { ...resumen, ...resultado, archivo: registro.ruta };
  } finally {
    await cerrar();
  }
}

async function main() {
  try {
    const resultado = await ejecutar(process.argv.slice(2));
    if (resultado.omitidos || (!resultado.prueba && resultado.quitados < resultado.previstos)) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof ErrorMigracion ? error.message : 'No se pudo completar la migración de la historia de los países.');
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = { ejecutar, main, planificar, planReversion, filtroAusentes, crearRegistro, leerCambios, MIGRACION };
