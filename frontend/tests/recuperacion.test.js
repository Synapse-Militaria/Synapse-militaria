import test from 'node:test'
import assert from 'node:assert/strict'
import { readResetToken, resolvePage, pageUrl, validarNuevaPassword } from '../src/utils/recovery.js'

// --- Lectura del token desde search de la URL ---

test('readResetToken lee el token cuando viene en el query string', () => {
  const token = 'a'.repeat(64)
  assert.equal(readResetToken(`?token=${token}`), token)
})

test('readResetToken devuelve cadena vacía si no hay parámetro token o viene vacío', () => {
  assert.equal(readResetToken(''), '')
  assert.equal(readResetToken('?otro=123'), '')
  assert.equal(readResetToken('?token='), '')
  assert.equal(readResetToken('?token=%20%20'), '')
})

test('readResetToken extrae el token aunque haya otros parámetros en la URL', () => {
  assert.equal(readResetToken('?utm_source=email&token=abc123def&ref=brevo'), 'abc123def')
})

// --- Validación de nueva contraseña ---

test('validarNuevaPassword rechaza campos vacíos', () => {
  assert.equal(validarNuevaPassword('', ''), 'Completa ambos campos de contraseña.')
  assert.equal(validarNuevaPassword('Clave-Segura-2026!', ''), 'Completa ambos campos de contraseña.')
  assert.equal(validarNuevaPassword('', 'Clave-Segura-2026!'), 'Completa ambos campos de contraseña.')
})

test('validarNuevaPassword rechaza contraseñas que no coinciden', () => {
  assert.equal(validarNuevaPassword('Clave-Segura-2026!', 'Otra-Clave-2026!'), 'Las contraseñas no coinciden.')
})

test('validarNuevaPassword devuelve null cuando coinciden y no están vacías', () => {
  assert.equal(validarNuevaPassword('Clave-Segura-2026!', 'Clave-Segura-2026!'), null)
})

// --- Resolución y URL de la vista reset ---

test('resolvePage resuelve /restablecer a la vista reset con el token leído', () => {
  const token = 'f'.repeat(64)
  assert.deepEqual(resolvePage('/restablecer', `?token=${token}`), { view: 'reset', token })
  assert.deepEqual(resolvePage('/restablecer', ''), { view: 'reset', token: '' })
})

test('pageUrl devuelve /restablecer sin incluir el token para la vista reset', () => {
  assert.equal(pageUrl({ view: 'reset', token: 'a'.repeat(64) }), '/restablecer')
  assert.equal(pageUrl({ view: 'reset' }), '/restablecer')
})
