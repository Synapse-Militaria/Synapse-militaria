const { createHash } = require('node:crypto');

function firmarParametros(parametros, secreto) {
  const carga = Object.keys(parametros).sort().map(nombre => `${nombre}=${parametros[nombre]}`).join('&');
  return createHash('sha256').update(carga + secreto).digest('hex');
}

module.exports = { firmarParametros };
