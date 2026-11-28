const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const mongoose = require('mongoose');
const { Pool } = require('pg');
const { Arma } = require('../models/armaModel');
const { firmarParametros } = require('../utils/cloudinary');
const respaldo = require('./respaldo');

const RAIZ = path.resolve(__dirname, '..', '..');
const IMAGENES = path.join(RAIZ, 'frontend', 'public', 'images');
const BACKUPS = path.join(RAIZ, 'backups');
const PREFIJO_ID = 'synapse-militaria/catalogo-migrado/';
const WIKIMEDIA = new Set(['commons.wikimedia.org', 'upload.wikimedia.org']);
const API_CLOUDINARY = 'https://api.cloudinary.com/v1_1';
const CDN_CLOUDINARY = 'https://res.cloudinary.com';
const MAX_BYTES = 10_000_000;
const USER_AGENT = 'Synapse-Militaria/1.0 (migracion de fotografias del catalogo academico)';
const CAMPOS_ARMA = '_id nombre multimedia._id multimedia.url_archivo';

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
      throw new ErrorMigracion('Uso: npm run migrar:imagenes -- [--revertir <archivo>] [--aplicar].');
    }
  }
  return opciones;
}

function leerConfiguracion(env, aplicar) {
  const claves = ['MONGO_URI', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
  if (aplicar) claves.push('NEON_URI'); // El respaldo obligatorio también lee PostgreSQL.
  const faltan = claves.filter(clave => !env[clave]?.trim());
  if (faltan.length) throw new ErrorMigracion(`Falta configurar: ${faltan.join(', ')}.`);

  const cloudName = env.CLOUDINARY_CLOUD_NAME.trim();
  if (!/^[a-z0-9_-]+$/i.test(cloudName)) throw new ErrorMigracion('CLOUDINARY_CLOUD_NAME tiene un formato inválido.');
  return {
    mongoUri: env.MONGO_URI.trim(),
    cloudName,
    apiKey: env.CLOUDINARY_API_KEY.trim(),
    apiSecret: env.CLOUDINARY_API_SECRET.trim(),
  };
}

function sanearTexto(valor, config) {
  let texto = String(valor ?? '');
  for (const sensible of [config.mongoUri, config.apiKey, config.apiSecret, config.cloudName].filter(Boolean)) {
    texto = texto.replaceAll(sensible, '[oculto]');
  }
  return texto.replace(/\b[\w+.-]+:\/\/\S+/g, '[dirección oculta]')
    .replace(/\b[\w.+-]+@[\w.-]+\.\w+/g, '[correo oculto]')
    .replace(/\b(?:[a-z\d-]+\.)+(?:mongodb\.net|neon\.tech|cloudinary\.com|wikimedia\.org)\b/gi, '[host oculto]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[token oculto]')
    .replace(/\b[a-f\d]{24,}\b/gi, '[valor oculto]')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ').slice(0, 200);
}

function decodificarNombre(segmento) {
  try {
    const nombre = decodeURIComponent(segmento);
    return nombre && nombre !== '.' && nombre !== '..' && !/[\\/:\x00-\x1f]/.test(nombre) ? nombre : null;
  } catch {
    return null;
  }
}

function nombreLocal(valor) {
  if (typeof valor !== 'string' || !/^\/images\/[^/?#]+$/.test(valor)) return null;
  return decodificarNombre(valor.slice('/images/'.length));
}

function urlWeb(valor) {
  const url = typeof valor === 'string' ? URL.parse(valor) : null;
  return url && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.port ? url : null;
}

function urlWikimedia(valor) {
  const url = urlWeb(valor);
  if (!url || !WIKIMEDIA.has(url.hostname)) return null;
  url.protocol = 'https:';
  return url;
}

async function clasificarUrl(original, cloudName, carpeta = IMAGENES) {
  const nombre = nombreLocal(original);
  if (nombre) {
    const ruta = path.join(carpeta, nombre);
    const archivo = await fs.lstat(ruta).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (archivo?.isFile()) return { tipo: 'local', nombre, ruta };
  }

  const url = urlWeb(original);
  if (url?.hostname === 'res.cloudinary.com' && url.pathname.startsWith(`/${cloudName}/`)) {
    return { tipo: 'cloudinary' };
  }
  const remota = urlWikimedia(original);
  if (remota) {
    const nombre = decodificarNombre(remota.pathname.split('/').at(-1));
    if (nombre) return { tipo: 'wikimedia', nombre, urlRemota: remota.href };
  }
  return { tipo: 'otra' };
}

function publicIdImagen(nombre) {
  const base = path.parse(nombre).name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 200);
  return PREFIJO_ID + (base || 'imagen');
}

async function inventariar(armas, cloudName, carpeta = IMAGENES) {
  const origenes = new Map();
  const colisiones = new Set();
  const lotes = [];
  for (const arma of armas) {
    const conteo = { local: 0, wikimedia: 0, cloudinary: 0, otra: 0 };
    const candidatas = [];
    for (const [indice, foto] of (arma.multimedia ?? []).entries()) {
      const original = foto?.url_archivo;
      const origen = await clasificarUrl(original, cloudName, carpeta);
      conteo[origen.tipo] += 1;
      if (!origen.nombre) continue;
      const publicId = publicIdImagen(origen.nombre);
      if (origenes.has(publicId) && origenes.get(publicId) !== original) colisiones.add(publicId);
      origenes.set(publicId, original);
      candidatas.push({ ...origen, original, indice, publicId });
    }
    lotes.push({ arma, conteo, candidatas });
  }
  return { lotes, colisiones };
}

function mostrarInventario({ lotes, colisiones }, log, config) {
  const totales = { local: 0, wikimedia: 0, cloudinary: 0, otra: 0 };
  const filas = lotes.map(({ arma, conteo, candidatas }) => {
    for (const tipo of Object.keys(totales)) totales[tipo] += conteo[tipo];
    return {
      Arma: sanearTexto(arma.nombre, config),
      Local: conteo.local,
      Wikimedia: conteo.wikimedia,
      'Ya en Cloudinary': conteo.cloudinary,
      Otras: conteo.otra,
      'Se migraría': candidatas.map(foto => {
        const nombre = sanearTexto(foto.nombre, config);
        return colisiones.has(foto.publicId) ? `${nombre} (colisión)` : nombre;
      }).join(', '),
    };
  });
  filas.push({
    Arma: `Total (${lotes.length} fichas)`,
    Local: totales.local,
    Wikimedia: totales.wikimedia,
    'Ya en Cloudinary': totales.cloudinary,
    Otras: totales.otra,
    'Se migraría': `${totales.local + totales.wikimedia} candidatas`,
  });
  log.table(filas);
  return { ...totales, armas: lotes.length, candidatas: totales.local + totales.wikimedia };
}

function validarEntrega(url, cloudName) {
  const entrega = urlWeb(url);
  return entrega?.protocol === 'https:' && entrega.origin === CDN_CLOUDINARY &&
    entrega.pathname.startsWith(`/${cloudName}/image/upload/`);
}

async function descargarWikimedia(foto, fetchImpl) {
  let url = urlWikimedia(foto.urlRemota);
  const signal = AbortSignal.timeout(30_000);
  try {
    for (let saltos = 0; saltos <= 5 && url; saltos += 1) {
      const respuesta = await fetchImpl(url.href, {
        redirect: 'manual', signal, headers: { 'User-Agent': USER_AGENT },
      });
      if ([301, 302, 303, 307, 308].includes(respuesta.status)) {
        const destino = respuesta.headers.get('location');
        await respuesta.body?.cancel();
        url = destino && urlWikimedia(URL.parse(destino, url)?.href);
        continue;
      }
      const tipo = respuesta.headers.get('content-type')?.split(';')[0];
      if (!respuesta.ok || !tipo?.startsWith('image/') || !respuesta.body ||
          Number(respuesta.headers.get('content-length')) > MAX_BYTES) {
        await respuesta.body?.cancel();
        break;
      }
      const partes = [];
      let bytes = 0;
      for await (const parte of respuesta.body) {
        bytes += parte.byteLength;
        if (bytes > MAX_BYTES) throw new ErrorMigracion('La imagen supera el tamaño admitido.');
        partes.push(parte);
      }
      if (bytes) return new Blob(partes, { type: tipo });
      break;
    }
  } catch (error) {
    if (error instanceof ErrorMigracion) throw error;
  }
  throw new ErrorMigracion('No se pudo descargar la fotografía de Wikimedia.');
}

async function leerArchivoLocal(ruta) {
  try {
    const archivo = await fs.lstat(ruta);
    if (!archivo.isFile() || !archivo.size || archivo.size > MAX_BYTES) {
      throw new ErrorMigracion('El archivo local no está disponible o supera el tamaño admitido.');
    }
    return new Blob([await fs.readFile(ruta)]);
  } catch (error) {
    if (error instanceof ErrorMigracion) throw error;
    throw new ErrorMigracion('No se pudo leer el archivo local.');
  }
}

async function subirFoto(foto, config, fetchImpl = fetch, ahora = Date.now) {
  const huellaOrigen = createHash('sha256').update(foto.original).digest('hex');
  const api = `${API_CLOUDINARY}/${config.cloudName}`;

  async function enviar(archivo) {
    const parametros = {
      context: `origen_migracion=${huellaOrigen}`,
      overwrite: 'false',
      public_id: foto.publicId,
      timestamp: String(Math.floor(ahora() / 1000)),
    };
    const form = new FormData();
    if (typeof archivo === 'string') form.set('file', archivo);
    else form.set('file', archivo, foto.nombre);
    for (const [nombre, valor] of Object.entries(parametros)) form.set(nombre, valor);
    form.set('api_key', config.apiKey);
    form.set('signature', firmarParametros(parametros, config.apiSecret));
    return fetchImpl(`${api}/image/upload`, {
      method: 'POST', body: form, redirect: 'error', signal: AbortSignal.timeout(30_000),
    });
  }

  try {
    let respuesta = await enviar(foto.tipo === 'local' ? await leerArchivoLocal(foto.ruta) : foto.urlRemota);
    if (!respuesta.ok && foto.tipo === 'wikimedia') {
      await respuesta.body?.cancel();
      respuesta = await enviar(await descargarWikimedia(foto, fetchImpl));
    }
    if (!respuesta.ok) {
      await respuesta.body?.cancel();
      throw new ErrorMigracion('Cloudinary rechazó la subida.');
    }

    let resultado = await respuesta.json();
    if (resultado?.existing === true && resultado.public_id === foto.publicId) {
      // Una subida anterior puede haber dejado el archivo sin llegar a actualizar Atlas.
      const auth = Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString('base64');
      const existente = await fetchImpl(`${api}/resources/image/upload/${encodeURIComponent(foto.publicId)}?context=true`, {
        headers: { Authorization: `Basic ${auth}` }, redirect: 'error', signal: AbortSignal.timeout(30_000),
      });
      resultado = existente.ok ? await existente.json() : null;
      if (resultado?.context?.custom?.origen_migracion !== huellaOrigen) {
        await existente.body?.cancel().catch(() => {});
        throw new ErrorMigracion('El identificador ya existe y no se pudo verificar su origen.');
      }
    }
    if (resultado?.public_id !== foto.publicId || !validarEntrega(resultado.secure_url, config.cloudName)) {
      throw new ErrorMigracion('Cloudinary devolvió un identificador o enlace inesperado.');
    }
    return resultado.secure_url;
  } catch (error) {
    if (error instanceof ErrorMigracion) throw error;
    throw new ErrorMigracion('No se pudo completar la subida a Cloudinary.');
  }
}

function filtrarMultimedia(arma, indices) {
  const filtro = { _id: arma._id, multimedia: { $size: arma.multimedia.length } };
  for (const indice of indices) {
    const foto = arma.multimedia[indice];
    const original = foto?.url_archivo;
    filtro[`multimedia.${indice}.url_archivo`] = original === undefined ? { $exists: false } :
      original === null ? { $type: 10 } : original;
    if (foto?._id) filtro[`multimedia.${indice}._id`] = foto._id;
  }
  return filtro;
}

async function crearRegistro(carpeta, fecha) {
  await fs.mkdir(carpeta, { recursive: true });
  const prefijo = `migracion-imagenes-${respaldo.nombreRespaldo(fecha)}`;
  let ruta;
  for (let sufijo = 1; ; sufijo += 1) {
    ruta = path.join(carpeta, `${prefijo}${sufijo === 1 ? '' : `-${sufijo}`}.json`);
    try {
      await fs.writeFile(ruta, '[]\n', { flag: 'wx', mode: 0o600, flush: true });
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
        await fs.writeFile(temporal, `${JSON.stringify(cambios, null, 2)}\n`, { flag: 'wx', mode: 0o600, flush: true });
        await fs.rename(temporal, ruta);
      } finally {
        await fs.unlink(temporal).catch(() => {});
      }
    },
  };
}

async function aplicarMigracion(plan, { modelo, config, log, fetchImpl, registro }) {
  const resumen = { migradas: 0, fallidas: 0, yaEnCloudinary: 0, armasActualizadas: 0, armasOmitidas: 0 };
  const cambios = [];
  const subidas = new Map();
  for (const { arma, candidatas, conteo } of plan.lotes) {
    resumen.yaEnCloudinary += conteo.cloudinary;
    if (!candidatas.length) continue;
    const lote = [];
    for (const foto of candidatas) {
      try {
        if (plan.colisiones.has(foto.publicId)) throw new ErrorMigracion('Dos orígenes comparten el mismo identificador.');
        if (!subidas.has(foto.original)) subidas.set(foto.original, subirFoto(foto, config, fetchImpl));
        const nueva = await subidas.get(foto.original);
        lote.push({
          _id: String(arma._id),
          multimedia_id: arma.multimedia[foto.indice]._id?.toString() ?? null,
          indice: foto.indice,
          url_original: foto.original,
          url_nueva: nueva,
          public_id: foto.publicId,
        });
      } catch (error) {
        resumen.fallidas += 1;
        const motivo = error instanceof ErrorMigracion ? error.message : 'Error durante la subida.';
        log.warn(`${sanearTexto(foto.nombre, config)}: ${motivo}`);
      }
    }
    if (lote.length !== candidatas.length) {
      resumen.armasOmitidas += 1;
      log.warn(`${sanearTexto(arma.nombre, config)}: ficha omitida porque falló alguna fotografía.`);
      continue;
    }

    // Persiste los datos de reversión antes de escribir en Atlas. Si el resultado es
    // incierto se conserva el lote, y la reversión comprueba las URLs que sí cambiaron.
    await registro.escribir([...cambios, ...lote]);
    const filtro = filtrarMultimedia(arma, arma.multimedia.keys());
    const valores = Object.fromEntries(lote.map(cambio => [`multimedia.${cambio.indice}.url_archivo`, cambio.url_nueva]));
    let resultado;
    try {
      resultado = await modelo.updateOne(filtro, { $set: valores });
    } catch {
      throw new ErrorMigracion('Atlas no confirmó una actualización. Revisa el archivo de cambios antes de reintentar.');
    }
    if (resultado.acknowledged === false) {
      throw new ErrorMigracion('Atlas no confirmó una actualización. Revisa el archivo de cambios antes de reintentar.');
    }
    if (resultado.matchedCount !== 1) {
      await registro.escribir(cambios);
      resumen.armasOmitidas += 1;
      log.warn(`${sanearTexto(arma.nombre, config)}: ficha omitida porque sus fotos cambiaron durante la migración.`);
      continue;
    }
    cambios.push(...lote);
    resumen.migradas += lote.length;
    resumen.armasActualizadas += 1;
  }
  return resumen;
}

async function leerCambios(archivo, config) {
  let cambios;
  try {
    cambios = JSON.parse(await fs.readFile(archivo, 'utf8'));
  } catch {
    throw new ErrorMigracion('No se pudo leer el archivo de cambios como JSON.');
  }
  const objectId = valor => typeof valor === 'string' && /^[a-f\d]{24}$/i.test(valor);
  if (!Array.isArray(cambios) || cambios.some(cambio => !objectId(cambio?._id) ||
    (cambio.multimedia_id != null && !objectId(cambio.multimedia_id)) ||
    !Number.isSafeInteger(cambio.indice) || cambio.indice < 0 ||
    (!nombreLocal(cambio.url_original) && !urlWikimedia(cambio.url_original)) ||
    !validarEntrega(cambio.url_nueva, config.cloudName) ||
    typeof cambio.public_id !== 'string' || !cambio.public_id.startsWith(PREFIJO_ID))) {
    throw new ErrorMigracion('El archivo de cambios no corresponde a una migración válida.');
  }
  return cambios;
}

function planReversion(armas, cambios) {
  const porId = new Map(armas.map(arma => [String(arma._id), { arma, fotos: new Map() }]));
  for (const cambio of cambios) {
    const lote = porId.get(cambio._id);
    const fotos = lote?.arma.multimedia ?? [];
    const indice = cambio.multimedia_id == null ? cambio.indice :
      fotos.findIndex(foto => foto?._id?.toString() === cambio.multimedia_id);
    const actual = fotos[indice];
    if (lote && actual?.url_archivo === cambio.url_nueva) lote.fotos.set(indice, cambio);
  }
  return [...porId.values()].filter(lote => lote.fotos.size);
}

async function revertirUrls(lotes, modelo, log, config) {
  let restauradas = 0;
  for (const { arma, fotos } of lotes) {
    const valores = Object.fromEntries([...fotos].map(([indice, cambio]) => [`multimedia.${indice}.url_archivo`, cambio.url_original]));
    const resultado = await modelo.updateOne(filtrarMultimedia(arma, fotos.keys()), { $set: valores });
    if (resultado.acknowledged === false) throw new ErrorMigracion('Atlas no confirmó una reversión.');
    if (resultado.matchedCount === 1) restauradas += fotos.size;
    else log.warn(`${sanearTexto(arma.nombre, config)}: sus fotos cambiaron durante la reversión.`);
  }
  return restauradas;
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
  modelo = Arma,
  conectar = async uri => {
    await mongoose.connect(uri, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10_000 });
    return mongoose.connection.db;
  },
  cerrar = () => mongoose.disconnect(),
  respaldar = ejecutarRespaldo,
  carpetaImagenes = IMAGENES,
  carpetaBackups = BACKUPS,
  fecha = new Date(),
  fetchImpl = fetch,
  log = console,
} = {}) {
  const { aplicar, revertir } = leerArgumentos(args);
  const config = leerConfiguracion(env, aplicar);
  const cambios = revertir ? await leerCambios(revertir, config) : null;
  try {
    let db;
    try {
      db = await conectar(config.mongoUri);
    } catch {
      throw new ErrorMigracion('No se pudo conectar a Atlas para leer el catálogo.');
    }
    async function respaldoPrevio() {
      try {
        await respaldar({ env, db, base: carpetaBackups, fecha });
      } catch {
        throw new ErrorMigracion('Falló el respaldo obligatorio. Operación detenida.');
      }
    }

    if (aplicar && !revertir) await respaldoPrevio();
    const filtro = revertir ? { _id: { $in: [...new Set(cambios.map(cambio => cambio._id))] } } : {};
    let armas;
    try {
      armas = await modelo.find(filtro, CAMPOS_ARMA).sort({ nombre: 1 }).lean();
    } catch {
      throw new ErrorMigracion('No se pudieron leer las fichas de Atlas.');
    }
    if (revertir) {
      const lotes = planReversion(armas, cambios);
      const previstas = lotes.reduce((total, lote) => total + lote.fotos.size, 0);
      log.table([
        ...lotes.map(({ arma, fotos }) => ({ Arma: sanearTexto(arma.nombre, config), 'Se restauraría': fotos.size })),
        { Arma: `Total (${cambios.length - previstas} cambios omitidos)`, 'Se restauraría': previstas },
      ]);
      if (!aplicar || !previstas) return { previstas, restauradas: 0 };
      await respaldoPrevio();
      const restauradas = await revertirUrls(lotes, modelo, log, config);
      log.log(`URLs restauradas: ${restauradas}.`);
      return { previstas, restauradas };
    }

    const plan = await inventariar(armas, config.cloudName, carpetaImagenes);
    const inventario = mostrarInventario(plan, log, config);
    if (!aplicar) return inventario;

    const registro = await crearRegistro(carpetaBackups, fecha);
    log.log(`Archivo de cambios: backups/${path.basename(registro.ruta)}`);
    const resultado = await aplicarMigracion(plan, { modelo, config, log, fetchImpl, registro });
    log.table([resultado]);
    return { ...resultado, archivo: registro.ruta };
  } finally {
    await cerrar();
  }
}

async function main() {
  try {
    const resultado = await ejecutar(process.argv.slice(2));
    if (resultado.fallidas || resultado.armasOmitidas || resultado.restauradas < resultado.previstas) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof ErrorMigracion ? error.message : 'No se pudo completar la operación de imágenes.');
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = {
  ejecutar, main, clasificarUrl, publicIdImagen, inventariar, subirFoto, filtrarMultimedia,
  crearRegistro, planReversion,
};
