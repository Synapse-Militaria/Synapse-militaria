import test from 'node:test'
import assert from 'node:assert/strict'
import { resolvePage, pageUrl, validarCambioPassword } from '../src/utils/recovery.js'

test('resolvePage resuelve /cuenta a la vista account y pageUrl devuelve /cuenta', () => {
  assert.deepEqual(resolvePage('/cuenta'), { view: 'account' })
  assert.equal(pageUrl({ view: 'account' }), '/cuenta')
})

test('validarCambioPassword rechaza si falta cualquiera de los tres campos', () => {
  assert.equal(validarCambioPassword('', 'Clave-Nueva-2026!', 'Clave-Nueva-2026!'), 'Completa todos los campos de contraseña.')
  assert.equal(validarCambioPassword('Clave-Actual-2026!', '', 'Clave-Nueva-2026!'), 'Completa todos los campos de contraseña.')
  assert.equal(validarCambioPassword('Clave-Actual-2026!', 'Clave-Nueva-2026!', ''), 'Completa todos los campos de contraseña.')
})

test('validarCambioPassword rechaza si la nueva y la confirmación no coinciden', () => {
  assert.equal(validarCambioPassword('Clave-Actual-2026!', 'Clave-Nueva-2026!', 'Otra-Clave-2026!'), 'Las contraseñas no coinciden.')
})

test('validarCambioPassword devuelve null cuando los tres campos están completos y la nueva coincide', () => {
  assert.equal(validarCambioPassword('Clave-Actual-2026!', 'Clave-Nueva-2026!', 'Clave-Nueva-2026!'), null)
})
