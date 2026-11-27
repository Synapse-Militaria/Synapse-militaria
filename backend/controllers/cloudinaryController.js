const { createHash, randomUUID } = require('node:crypto');
const { errorHTTP } = require('./armaController');

function firmarSubida(req, res, next) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !/^[a-z0-9_-]+$/i.test(cloudName) || !apiKey || !apiSecret) {
    return next(errorHTTP(503, 'La subida de imágenes a Cloudinary no está configurada.'));
  }

  const parametros = {
    allowed_formats: 'jpg,png,webp',
    overwrite: 'false',
    public_id: `synapse-militaria/catalogo/${randomUUID()}`,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  // Cloudinary verifica los parámetros en orden alfabético, seguidos por el secreto.
  const carga = Object.keys(parametros).sort().map(nombre => `${nombre}=${parametros[nombre]}`).join('&');
  const signature = createHash('sha256').update(carga + apiSecret).digest('hex');

  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: {
      cloudName,
      fields: { ...parametros, api_key: apiKey, signature },
    },
  });
}

module.exports = { firmarSubida };
