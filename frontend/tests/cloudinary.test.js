import test from 'node:test'
import assert from 'node:assert/strict'
import { subirImagen } from '../src/services/cloudinary.js'

const imagen = new File(['datos'], 'archivo.webp', { type: 'image/webp' })
const cloudName = 'synapse-demo'
const publicId = 'synapse-militaria/catalogo/imagen'
const urlImagen = `https://res.cloudinary.com/${cloudName}/image/upload/v1/${publicId}.webp`
const fields = { public_id: publicId, api_key: '123', timestamp: '1', signature: 'firma-de-prueba' }

test('pide una firma con la sesión y envía el archivo directo a Cloudinary', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.method, 'POST')
    if (url.endsWith('/multimedia/firma')) {
      assert.equal(options.headers.Authorization, 'Bearer sesion')
      assert.equal(options.body, undefined)
      return Response.json({ data: { cloudName, fields } })
    }
    assert.equal(url, `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`)
    assert.equal(options.headers, undefined)
    assert.equal(options.body.get('file'), imagen)
    for (const [name, value] of Object.entries(fields)) assert.equal(options.body.get(name), value)
    return Response.json({ public_id: publicId, secure_url: urlImagen, format: 'webp' })
  })

  assert.deepEqual(await subirImagen(imagen, 'sesion'), { url: urlImagen, tipo: 'image/webp' })
  assert.equal(fetch.mock.callCount(), 2)
})

test('rechaza archivos inválidos antes de solicitar una firma', async t => {
  const fetch = t.mock.method(globalThis, 'fetch')
  await assert.rejects(subirImagen(new File(['datos'], 'archivo.svg', { type: 'image/svg+xml' }), 'sesion'), /JPG, PNG o WebP/)
  await assert.rejects(subirImagen(new File([], 'vacio.png', { type: 'image/png' }), 'sesion'), /10 MB/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('no entrega un enlace si Cloudinary rechaza la subida', async t => {
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('/multimedia/firma')
    ? Response.json({ data: { cloudName, fields } })
    : Response.json({ error: { message: 'Invalid image file' } }, { status: 400 }))
  await assert.rejects(subirImagen(imagen, 'sesion'), /Cloudinary no pudo devolver la imagen/)
})
