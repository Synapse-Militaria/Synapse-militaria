const { randomUUID } = require('node:crypto');
const { errorHTTP } = require('./armaController');
const { firmarParametros } = require('../utils/cloudinary');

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
  const signature = firmarParametros(parametros, apiSecret);

  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: {
      cloudName,
      fields: { ...parametros, api_key: apiKey, signature },
    },
  });
}

module.exports = { firmarSubida };
