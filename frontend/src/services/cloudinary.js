import { request } from './api.js'

const tipos = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const tiposPermitidos = Object.values(tipos)
const maxBytes = 10 * 1024 * 1024

export const tiposImagenCloudinary = tiposPermitidos.join(',')

export async function subirImagen(file, token, signal) {
  if (!tiposPermitidos.includes(file.type)) throw new Error('Selecciona una imagen JPG, PNG o WebP.')
  if (file.size === 0 || file.size > maxBytes) throw new Error('La imagen debe pesar entre 1 byte y 10 MB.')

  const { cloudName, fields } = await request('/multimedia/firma', { method: 'POST', token, signal })
  const form = new FormData()
  form.append('file', file)
  for (const [name, value] of Object.entries(fields)) form.append(name, value)

  const timeout = AbortSignal.timeout(120000)
  let image
  try {
    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: form,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (response.ok) image = await response.json()
  } catch (cause) {
    throw new Error('Se interrumpió la subida a Cloudinary. Intenta nuevamente.', { cause })
  }

  const url = image?.secure_url
  const tipo = Object.hasOwn(tipos, image?.format) ? tipos[image.format] : null
  if (image?.public_id !== fields.public_id || typeof url !== 'string' ||
      !url.startsWith(`https://res.cloudinary.com/${cloudName}/image/upload/`) || !tipo) {
    throw new Error('Cloudinary no pudo devolver la imagen. Intenta con otro archivo.')
  }

  return { url, tipo }
}
