const { crearHash } = require('../controllers/armaController');

async function actualizarPassword(usuarioId, passwordNueva, cliente) {
  const passwordHash = await crearHash(passwordNueva);
  await cliente.query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [passwordHash, usuarioId]);
}

module.exports = { actualizarPassword };