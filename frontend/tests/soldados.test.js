import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { RANGOS, RANGO_DESCONOCIDO, rangoDe, puedeAscender, ordenarCuentas, filtrarCuentas, fechaCorta, solicitudAscenso } from '../src/services/soldados.js'

// Pruebas sin red: las funciones son puras y el panel se renderiza sin llamar a la API.
const cuenta = (id, nombre, rol, cambios = {}) => ({ id, nombre, email: `${nombre.toLowerCase().replaceAll(' ', '.')}@ejemplo.cl`, rol, cuenta_activa: true, ultimo_acceso: null, creado_en: '2026-11-20T12:00:00.000Z', ...cambios })

test('cada rol de la API se muestra con su rango', () => {
  assert.equal(rangoDe('Usuario'), 'Soldado')
  assert.equal(rangoDe('Administrador'), 'Oficial del Consejo')
  assert.equal(rangoDe('Administrador General'), 'General')
  assert.deepEqual(Object.keys(RANGOS).sort(), ['Administrador', 'Administrador General', 'Usuario'])
})

test('un rol desconocido o ausente se muestra como Sin rango', () => {
  for (const rol of ['Editor', '', undefined, null, 'usuario', 'toString', '__proto__']) {
    assert.equal(rangoDe(rol), RANGO_DESCONOCIDO, String(rol))
  }
  assert.equal(RANGO_DESCONOCIDO, 'Sin rango')
})

test('el botón de ascender solo corresponde a un Soldado activo', () => {
  assert.equal(puedeAscender(cuenta(1, 'Ana', 'Usuario')), true)
  assert.equal(puedeAscender(cuenta(2, 'Beto', 'Usuario', { cuenta_activa: false })), false)
  assert.equal(puedeAscender(cuenta(3, 'Carla', 'Administrador')), false)
  assert.equal(puedeAscender(cuenta(4, 'Diego', 'Administrador General')), false)
  assert.equal(puedeAscender(cuenta(5, 'Elena', 'Editor')), false)
  assert.equal(puedeAscender(cuenta(6, 'Fabio', 'Usuario', { cuenta_activa: 'true' })), false)
  assert.equal(puedeAscender(null), false)
})

test('la tabla se ordena por rango (General, Consejo, Soldados) y luego por nombre', () => {
  const cuentas = [
    cuenta(1, 'Zoe', 'Usuario'),
    cuenta(2, 'Ángela', 'Administrador'),
    cuenta(3, 'mario', 'Usuario'),
    cuenta(4, 'Rita', 'Administrador General'),
    cuenta(5, 'Bruno', 'Administrador'),
    cuenta(6, 'Íñigo', 'Usuario', { cuenta_activa: false }),
    cuenta(7, 'Alba', 'Rol raro'),
  ]
  const copia = structuredClone(cuentas)
  assert.deepEqual(ordenarCuentas(cuentas).map(item => item.nombre), ['Rita', 'Ángela', 'Bruno', 'Íñigo', 'mario', 'Zoe', 'Alba'])
  assert.deepEqual(cuentas, copia, 'no modifica la lista original')
})

test('el filtro busca por nombre o correo sin distinguir mayúsculas ni tildes', () => {
  const cuentas = [cuenta(1, 'Ángela Ruiz', 'Usuario'), cuenta(2, 'Bruno Díaz', 'Administrador', { email: 'bdiaz@consejo.cl' }), cuenta(3, 'Carla', 'Usuario')]
  assert.deepEqual(filtrarCuentas(cuentas, 'angela').map(item => item.id), [1])
  assert.deepEqual(filtrarCuentas(cuentas, '  DIAZ ').map(item => item.id), [2])
  assert.deepEqual(filtrarCuentas(cuentas, '@consejo').map(item => item.id), [2])
  assert.deepEqual(filtrarCuentas(cuentas, 'ejemplo.cl').map(item => item.id), [1, 3])
  assert.deepEqual(filtrarCuentas(cuentas, 'nadie'), [])
  assert.equal(filtrarCuentas(cuentas, '   '), cuentas, 'una búsqueda vacía devuelve todas')
})

test('la fecha de alistado usa el formato corto es-CL y tolera valores vacíos', () => {
  assert.equal(fechaCorta('2026-11-20T12:00:00.000Z'), new Date('2026-11-20T12:00:00.000Z').toLocaleDateString('es-CL'))
  assert.match(fechaCorta('2026-11-20T12:00:00.000Z'), /^20-11-2026$/)
  assert.equal(fechaCorta(null), '—')
  assert.equal(fechaCorta('no es fecha'), '—')
})

test('el ascenso solo envía PATCH con { rol: "Administrador" }', () => {
  assert.deepEqual(solicitudAscenso(cuenta(9, 'Ana', 'Usuario'), 'token-simulado'), ['/usuarios/9', { method: 'PATCH', body: { rol: 'Administrador' }, token: 'token-simulado' }])
})

// Igual que registro.test.js: los hooks de AdminDashboard.jsx se reemplazan por una versión simple
// para poder pulsar botones y volver a renderizar sin navegador.
let server, AdminDashboard
before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', plugins: [{
    name: 'dashboard-hooks-test', enforce: 'pre',
    transform: (code, id) => id.replaceAll('\\', '/').endsWith('/src/pages/AdminDashboard.jsx') ? code.replace("from 'react'", "from 'virtual:dashboard-hooks-test'") : undefined,
    resolveId: id => id === 'virtual:dashboard-hooks-test' ? '\0dashboard-hooks-test' : undefined,
    load: id => id === '\0dashboard-hooks-test' ? ['useState', 'useRef', 'useEffect'].map(name => `export const ${name} = (...args) => globalThis.__dashboardHooks.${name}(...args)`).join('\n') : undefined,
  }] })
  AdminDashboard = (await server.ssrLoadModule('/src/pages/AdminDashboard.jsx')).default
})
after(async () => { await server?.close() })

function mount(t, props) {
  const slots = []
  let cursor = 0, effects = []
  const slot = initial => slots[cursor++] ??= initial()
  globalThis.__dashboardHooks = {
    useState(initial) { const state = slot(() => ({ value: typeof initial === 'function' ? initial() : initial })); return [state.value, next => { state.value = typeof next === 'function' ? next(state.value) : next }] },
    useRef(initial) { return slot(() => ({ current: initial })) },
    useEffect(callback, deps) { const state = slot(() => ({})); if (!state.deps || deps.some((value, i) => !Object.is(value, state.deps[i]))) effects.push(() => { state.deps = deps; callback() }) },
  }
  t.after(() => { delete globalThis.__dashboardHooks })
  const base = { navigate: () => {}, onLogout: () => {}, onSave: async () => {}, onDelete: async () => {}, mode: 'online' }
  return () => { cursor = 0; effects = []; const tree = AdminDashboard({ ...base, ...props }); effects.forEach(effect => effect()); return tree }
}

// Recorre el árbol; SoldiersSection y Th no usan hooks, así que se expanden llamándolos.
function nodes(tree, out = []) {
  if (Array.isArray(tree)) { tree.forEach(child => nodes(child, out)); return out }
  if (!tree || typeof tree !== 'object') return out
  if (['SoldiersSection', 'Th'].includes(tree.type?.name)) return nodes(tree.type(tree.props), out)
  out.push(tree)
  return nodes(tree.props?.children, out)
}
const text = tree => Array.isArray(tree) ? tree.map(text).join('') : tree && typeof tree === 'object' ? (['SoldiersSection', 'Th'].includes(tree.type?.name) ? text(tree.type(tree.props)) : text(tree.props?.children)) : typeof tree === 'string' || typeof tree === 'number' ? String(tree) : ''
const buttons = (tree, label) => nodes(tree).filter(node => node.type === 'button' && text(node).trim() === label)
const settle = () => new Promise(resolve => setImmediate(resolve))
const soldiersTab = tree => nodes(tree).find(node => node.type === 'button' && text(node).startsWith('Soldados'))

const cuentasApi = [
  cuenta(3, 'Sofía Soldado', 'Usuario'),
  cuenta(1, 'Rita General', 'Administrador General'),
  cuenta(4, 'Tomás De Baja', 'Usuario', { cuenta_activa: false }),
  cuenta(2, 'Óscar Oficial', 'Administrador'),
]

function simularApi(t, { patch } = {}) {
  const pedidos = []
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    pedidos.push({ url: String(url), method: options.method, body: options.body, auth: options.headers?.Authorization })
    if (String(url).endsWith('/usuarios') && options.method === 'GET') return { ok: true, status: 200, json: async () => ({ success: true, data: structuredClone(cuentasApi) }) }
    if (/\/usuarios\/\d+$/.test(String(url)) && options.method === 'PATCH') return patch(JSON.parse(options.body))
    throw new Error(`Solicitud no esperada: ${options.method} ${url}`)
  })
  return pedidos
}

test('la pestaña Soldados aparece solo para el Administrador General', t => {
  for (const [rol, visible] of [['Administrador General', true], ['Administrador', false], ['Usuario', false], [undefined, false]]) {
    const render = mount(t, { rol, token: 'token-simulado' })
    assert.equal(Boolean(soldiersTab(render())), visible, String(rol))
  }
})

test('sin token la pestaña avisa que requiere la API y no la llama', async t => {
  const pedidos = simularApi(t)
  const render = mount(t, { rol: 'Administrador General', token: null })
  soldiersTab(render()).props.onClick()
  await settle()
  const tree = render()
  assert.ok(text(tree).includes('Esta función requiere conexión con la API.'))
  assert.equal(pedidos.length, 0)
})

test('carga, ordena y asciende a un Soldado activo tras confirmar', async t => {
  const pedidos = simularApi(t, { patch: async () => ({ ok: true, status: 200, json: async () => ({ success: true, data: { ...cuentasApi[0], rol: 'Administrador' } }) }) })
  const render = mount(t, { rol: 'Administrador General', token: 'token-simulado' })
  soldiersTab(render()).props.onClick()
  let tree = render()
  assert.ok(text(tree).includes('Cargando soldados…'))
  await settle()
  tree = render()

  assert.equal(text(soldiersTab(tree)), 'Soldados (4)')
  assert.ok(text(tree).includes('Registro de soldados'))
  assert.ok(text(tree).includes('Asciende a un soldado para que forme parte del Consejo y pueda administrar el catálogo.'))
  const filas = nodes(tree).filter(node => node.type === 'tr').slice(1).map(text)
  const orden = ['Rita General', 'Óscar Oficial', 'Sofía Soldado', 'Tomás De Baja']
  orden.forEach((nombre, i) => assert.ok(filas[i].startsWith(nombre), `fila ${i + 1}: ${nombre}`))
  assert.match(filas[0], /General/)
  assert.match(filas[1], /Oficial del Consejo/)
  assert.match(filas[3], /De baja/)
  assert.equal(buttons(tree, 'Ascender al Consejo').length, 1, 'solo el Soldado activo tiene botón')
  assert.equal(nodes(tree).some(node => node.type === 'button' && /Desactivar|Eliminar cuenta|Bajar/i.test(text(node))), false)

  buttons(tree, 'Ascender al Consejo')[0].props.onClick()
  tree = render()
  assert.ok(text(tree).includes('¿Ascender a Sofía Soldado al Consejo?'))
  const ascenso = buttons(tree, 'Confirmar')[0].props.onClick()
  tree = render()
  assert.ok(buttons(tree, 'Ascendiendo…')[0].props.disabled)
  assert.ok(buttons(tree, 'Cancelar')[0].props.disabled)
  await ascenso
  tree = render()

  const patch = pedidos.find(pedido => pedido.method === 'PATCH')
  assert.match(patch.url, /\/usuarios\/3$/)
  assert.deepEqual(JSON.parse(patch.body), { rol: 'Administrador' })
  assert.equal(patch.auth, 'Bearer token-simulado')
  assert.ok(text(tree).includes('Sofía Soldado ahora forma parte del Consejo. Verá el panel la próxima vez que inicie sesión.'))
  assert.equal(buttons(tree, 'Ascender al Consejo').length, 0)
  assert.equal(nodes(tree).filter(node => node.type === 'tr').slice(1).filter(fila => text(fila).includes('Oficial del Consejo')).length, 2)
  assert.equal(pedidos.filter(pedido => pedido.method === 'GET').length, 1, 'no vuelve a cargar la lista')
})

test('si el ascenso falla muestra el mensaje de la API y la fila sigue como Soldado', async t => {
  simularApi(t, { patch: async () => ({ ok: false, status: 409, json: async () => ({ success: false, message: 'Debe quedar al menos un Administrador General activo.' }) }) })
  const render = mount(t, { rol: 'Administrador General', token: 'token-simulado' })
  soldiersTab(render()).props.onClick()
  await settle()
  buttons(render(), 'Ascender al Consejo')[0].props.onClick()
  await buttons(render(), 'Confirmar')[0].props.onClick()
  const tree = render()
  const alerta = nodes(tree).find(node => node.props?.role === 'alert')
  assert.equal(text(alerta), 'Debe quedar al menos un Administrador General activo.')
  assert.equal(buttons(tree, 'Ascender al Consejo').length, 1)
})

test('si la carga falla muestra el mensaje de la API', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 403, json: async () => ({ success: false, message: 'No tienes permiso para esta acción.' }) }))
  const render = mount(t, { rol: 'Administrador General', token: 'token-simulado' })
  soldiersTab(render()).props.onClick()
  await settle()
  const tree = render()
  assert.equal(text(nodes(tree).find(node => node.props?.role === 'alert')), 'No tienes permiso para esta acción.')
  assert.equal(text(soldiersTab(tree)), 'Soldados (0)')
})
