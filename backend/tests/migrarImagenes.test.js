const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ejecutar, clasificarUrl, publicIdImagen, subirFoto } = require('../scripts/migrarImagenes');

const config = { cloudName: 'cuenta-de-prueba', apiKey: 'clave-de-prueba', apiSecret: 'credencial-ficticia-solo-pruebas' };
const env = {
  MONGO_URI: 'conexion-mongo-ficticia',
  NEON_URI: 'conexion-pg-ficticia',
  CLOUDINARY_CLOUD_NAME: config.cloudName,
  CLOUDINARY_API_KEY: config.apiKey,
  CLOUDINARY_API_SECRET: config.apiSecret,
};
const local = '/images/Foto Única.jpg';
const remota = 'https://commons.wikimedia.org/wiki/Special:FilePath/Foto%20remota.jpg?width=960';
const externa = 'https://assets.example.test/externa.jpg';
const cdn = `https://res.cloudinary.com/${config.cloudName}/image/upload/v123`;
const entrega = id => `${cdn}/${id}.jpg`;
const id = n => n.toString(16).padStart(24, '0');
const foto = (n, url) => ({ _id: id(n), url_archivo: url, es_portada: n === 10, descripcion_imagen: 'Descripción de prueba' });
const ficha = (n, multimedia, nombre = 'Ficha de prueba') => ({ _id: id(n), nombre, multimedia });
const noLlamar = () => assert.fail('La operación no debía ejecutarse.');

async function preparar(t, armas = [], updateOne = noLlamar) {
  const raiz = await fs.mkdtemp(path.join(os.tmpdir(), 'synapse-migracion-'));
  t.after(() => fs.rm(raiz, { recursive: true, force: true }));
  const carpetaImagenes = path.join(raiz, 'images');
  const carpetaBackups = path.join(raiz, 'backups');
  await fs.mkdir(carpetaImagenes);
  for (const nombre of ['Foto Única.jpg', 'otra.jpg']) await fs.writeFile(path.join(carpetaImagenes, nombre), 'imagen simulada');
  const salida = [];
  const secuencia = [];
  const modelo = {
    find() {
      secuencia.push('leer');
      return { sort: () => ({ lean: async () => armas }) };
    },
    updateOne,
  };
  const registrar = valor => salida.push(valor);
  const opciones = {
    env, modelo, carpetaImagenes, carpetaBackups,
    fecha: new Date(2026, 10, 27, 20, 0, 0),
    conectar: async () => { secuencia.push('conectar'); },
    cerrar: async () => { secuencia.push('cerrar'); },
    respaldar: async () => { secuencia.push('respaldo'); },
    fetchImpl: noLlamar,
    log: { log: registrar, table: registrar, warn: registrar },
  };
  return { raiz, carpetaBackups, carpetaImagenes, opciones, salida, secuencia };
}

function respuestaCloud(body) {
  const public_id = body.get('public_id');
  return Response.json({ public_id, secure_url: entrega(public_id) });
}

test('clasifica archivos existentes, Wikimedia, la cuenta de Cloudinary y otros orígenes', async t => {
  const { carpetaImagenes } = await preparar(t);
  const tipo = url => clasificarUrl(url, config.cloudName, carpetaImagenes).then(foto => foto.tipo);
  assert.equal(await tipo('/images/Foto%20%C3%9Anica.jpg'), 'local');
  assert.equal(await tipo('/images/ausente.jpg'), 'otra');
  assert.equal(await tipo('/images/%2E%2E%2Fpackage.json'), 'otra');
  assert.equal(await tipo(remota), 'wikimedia');
  assert.equal(await tipo('https://upload.wikimedia.org/wikipedia/commons/a/ab/archivo.jpg'), 'wikimedia');
  assert.equal(await tipo(entrega('imagen')), 'cloudinary');
  assert.equal(await tipo('https://res.cloudinary.com/otra-cuenta/image/upload/imagen.jpg'), 'otra');
  assert.equal(await tipo(externa), 'otra');
  assert.equal(await tipo(null), 'otra');
});

test('el modo de prueba solo lee, muestra cantidades y omite valores sensibles', async t => {
  const armas = [ficha(1, [foto(10, local), foto(11, remota), foto(12, entrega('lista')), foto(13, externa)], config.apiSecret)];
  const { opciones, salida, secuencia, carpetaBackups } = await preparar(t, armas);
  const resultado = await ejecutar([], { ...opciones, respaldar: noLlamar, env: { ...env, NEON_URI: '' } });
  assert.deepEqual(resultado, { armas: 1, local: 1, wikimedia: 1, cloudinary: 1, otra: 1, candidatas: 2 });
  assert.deepEqual(secuencia, ['conectar', 'leer', 'cerrar']);
  assert.equal(salida[0][0]['Se migraría'], 'Foto Única.jpg, Foto remota.jpg');
  assert.ok(!JSON.stringify(salida).includes(config.apiSecret));
  assert.ok(!JSON.stringify(salida).includes('https://'));
  await assert.rejects(fs.stat(carpetaBackups), { code: 'ENOENT' });
});

test('produce el mismo public_id normalizado y reintenta Wikimedia con un archivo', async () => {
  const foto = { tipo: 'wikimedia', nombre: 'Foto Única.JPG', original: remota, urlRemota: remota };
  foto.publicId = publicIdImagen(foto.nombre);
  assert.equal(foto.publicId, 'synapse-militaria/catalogo-migrado/foto-unica');
  assert.equal(foto.publicId, publicIdImagen('foto unica.png'));
  const llamadas = [];
  const mockFetch = async (url, options) => {
    llamadas.push(url);
    if (url === remota) {
      assert.match(options.headers['User-Agent'], /Synapse-Militaria/);
      return new Response('imagen simulada', { headers: { 'Content-Type': 'image/jpeg' } });
    }
    assert.equal(options.body.get('overwrite'), 'false');
    assert.equal(options.body.get('public_id'), foto.publicId);
    assert.match(options.body.get('signature'), /^[a-f0-9]{64}$/);
    if (llamadas.length === 1) {
      assert.equal(options.body.get('file'), remota);
      return new Response(null, { status: 400 });
    }
    assert.equal(options.body.get('file').name, foto.nombre);
    return respuestaCloud(options.body);
  };
  assert.equal(await subirFoto(foto, config, mockFetch), entrega(foto.publicId));
  assert.equal(llamadas.length, 3);
});

test('reutiliza una subida previa solo si puede verificar que corresponde al mismo origen', async () => {
  const foto = { tipo: 'wikimedia', nombre: 'Foto remota.jpg', original: remota, urlRemota: remota };
  foto.publicId = publicIdImagen(foto.nombre);
  let huella;
  let coincide = true;
  const mockFetch = async (url, options) => {
    if (options.method === 'POST') {
      huella = options.body.get('context').split('=')[1];
      return Response.json({ existing: true, public_id: foto.publicId });
    }
    return Response.json({
      public_id: foto.publicId, secure_url: entrega(foto.publicId),
      context: { custom: { origen_migracion: coincide ? huella : 'otra' } },
    });
  };
  assert.equal(await subirFoto(foto, config, mockFetch), entrega(foto.publicId));
  coincide = false;
  await assert.rejects(subirFoto(foto, config, mockFetch), /no se pudo verificar su origen/);
});

test('un fallo de una foto omite la ficha completa y el motivo no expone el secreto', async t => {
  const armas = [ficha(1, [foto(10, local), foto(11, '/images/otra.jpg')])];
  const { opciones, salida } = await preparar(t, armas);
  let llamadas = 0;
  const resultado = await ejecutar(['--aplicar'], {
    ...opciones,
    fetchImpl: async (url, { body }) => {
      if (++llamadas === 2) throw new Error(config.apiSecret);
      return respuestaCloud(body);
    },
  });
  assert.equal(resultado.fallidas, 1);
  assert.equal(resultado.migradas, 0);
  assert.equal(resultado.armasOmitidas, 1);
  assert.equal(llamadas, 2);
  assert.deepEqual(JSON.parse(await fs.readFile(resultado.archivo, 'utf8')), []);
  assert.match(JSON.stringify(salida), /otra\.jpg/);
  assert.ok(!JSON.stringify(salida).includes(config.apiSecret));
});

test('guarda el cambio antes de actualizar y usa un filtro con las URLs originales', async t => {
  const armas = [
    ficha(1, [foto(10, local), foto(11, externa)]),
    ficha(2, [foto(20, local)], 'Ficha editada'),
  ];
  const idPublico = publicIdImagen('Foto Única.jpg');
  const nueva = entrega(idPublico);
  const esperado = { _id: id(1), multimedia_id: id(10), indice: 0, url_original: local, url_nueva: nueva, public_id: idPublico };
  const { opciones, secuencia, carpetaBackups, salida } = await preparar(t, armas, async (filtro, cambio) => {
    const archivos = await fs.readdir(carpetaBackups);
    assert.deepEqual(archivos, ['migracion-imagenes-2026-11-27_20-00-00.json']);
    const registrados = JSON.parse(await fs.readFile(path.join(carpetaBackups, archivos[0]), 'utf8'));
    assert.equal(registrados.at(-1)._id, filtro._id);
    assert.deepEqual(cambio, { $set: { 'multimedia.0.url_archivo': nueva } });
    assert.equal(filtro['multimedia.0.url_archivo'], local);
    if (filtro._id === id(2)) return { acknowledged: true, matchedCount: 0 };
    assert.equal(filtro['multimedia.1.url_archivo'], externa);
    assert.equal(filtro['multimedia.0._id'], id(10));
    assert.deepEqual(filtro.multimedia, { $size: 2 });
    return { acknowledged: true, matchedCount: 1 };
  });
  let subidas = 0;
  const resultado = await ejecutar(['--aplicar'], {
    ...opciones,
    fetchImpl: async (url, { body }) => {
      assert.deepEqual(secuencia, ['conectar', 'respaldo', 'leer']);
      assert.equal(body.get('file').name, 'Foto Única.jpg');
      subidas += 1;
      return respuestaCloud(body);
    },
  });
  assert.equal(subidas, 1);
  assert.equal(resultado.migradas, 1);
  assert.equal(resultado.armasActualizadas, 1);
  assert.equal(resultado.armasOmitidas, 1);
  assert.equal(secuencia.at(-1), 'cerrar');
  assert.deepEqual(JSON.parse(await fs.readFile(resultado.archivo, 'utf8')), [esperado]);
  assert.match(JSON.stringify(salida), /cambiaron durante la migración/);
});

test('la reversión primero muestra el plan y solo escribe sobre la URL nueva vigente', async t => {
  const public_id = publicIdImagen('Foto Única.jpg');
  const url_nueva = entrega(public_id);
  // La foto con el identificador esperado cambió de posición, la otra fue editada.
  const armas = [ficha(1, [foto(11, externa), foto(10, url_nueva)])];
  let escrituras = 0;
  const { opciones, raiz, secuencia } = await preparar(t, armas, async (filtro, cambio) => {
    escrituras += 1;
    assert.equal(filtro['multimedia.1.url_archivo'], url_nueva);
    assert.equal(filtro['multimedia.1._id'], id(10));
    assert.equal(filtro['multimedia.0.url_archivo'], undefined);
    assert.deepEqual(cambio, { $set: { 'multimedia.1.url_archivo': local } });
    return { acknowledged: true, matchedCount: 1 };
  });
  const ruta = path.join(raiz, 'migracion.json');
  await fs.writeFile(ruta, JSON.stringify([
    { _id: id(1), multimedia_id: id(10), indice: 0, url_original: local, url_nueva, public_id },
    { _id: id(1), multimedia_id: id(11), indice: 1, url_original: remota, url_nueva, public_id },
  ]));
  assert.deepEqual(await ejecutar(['--revertir', ruta], opciones), { previstas: 1, restauradas: 0 });
  assert.equal(escrituras, 0);
  assert.deepEqual(await ejecutar(['--revertir', ruta, '--aplicar'], opciones), { previstas: 1, restauradas: 1 });
  assert.equal(escrituras, 1);
  assert.deepEqual(secuencia.slice(-4), ['conectar', 'leer', 'respaldo', 'cerrar']);
});

test('detiene la ejecución cuando falta configuración o falla el respaldo obligatorio', async t => {
  const { opciones, secuencia, carpetaBackups } = await preparar(t);
  await assert.rejects(ejecutar([], { ...opciones, env: { ...env, CLOUDINARY_API_KEY: '' } }), /Falta configurar: CLOUDINARY_API_KEY/);
  assert.deepEqual(secuencia, []);
  await assert.rejects(ejecutar(['--aplicar'], {
    ...opciones,
    respaldar: async () => { throw new Error(config.apiSecret); },
  }), { message: 'Falló el respaldo obligatorio. Operación detenida.' });
  assert.deepEqual(secuencia, ['conectar', 'cerrar']);
  await assert.rejects(fs.stat(carpetaBackups), { code: 'ENOENT' });
});
