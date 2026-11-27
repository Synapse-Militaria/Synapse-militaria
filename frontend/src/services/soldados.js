// Pestaña "Soldados" del panel: funciones puras para mostrar y ordenar las cuentas de /api/usuarios.
// Los nombres son solo visuales; la API sigue usando los roles originales.
export const RANGOS = {
  'Administrador General': 'General',
  Administrador: 'Oficial del Consejo',
  Usuario: 'Soldado',
}
export const RANGO_DESCONOCIDO = 'Sin rango'
export const ROL_GENERAL = 'Administrador General'

// Orden de la tabla: General, Oficiales del Consejo, Soldados y al final cualquier rol desconocido.
const ORDEN_ROLES = ['Administrador General', 'Administrador', 'Usuario']

export function rangoDe(rol) {
  return Object.hasOwn(RANGOS, rol) ? RANGOS[rol] : RANGO_DESCONOCIDO
}

// Solo un Soldado activo puede ascender al Consejo.
export function puedeAscender(cuenta) {
  return cuenta?.rol === 'Usuario' && cuenta?.cuenta_activa === true
}

function posicionRol(rol) {
  const posicion = ORDEN_ROLES.indexOf(rol)
  return posicion === -1 ? ORDEN_ROLES.length : posicion
}

export function ordenarCuentas(cuentas) {
  return [...cuentas].sort((a, b) =>
    posicionRol(a.rol) - posicionRol(b.rol)
    || String(a.nombre ?? '').localeCompare(String(b.nombre ?? ''), 'es', { sensitivity: 'base' })
    || Number(a.id) - Number(b.id))
}

function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

// Filtra en el navegador por nombre o correo, sin distinguir mayúsculas ni tildes.
export function filtrarCuentas(cuentas, busqueda) {
  const termino = normalizar(busqueda)
  if (!termino) return cuentas
  return cuentas.filter(cuenta => normalizar(cuenta.nombre).includes(termino) || normalizar(cuenta.email).includes(termino))
}

export function fechaCorta(valor) {
  if (!valor) return '—'
  const fecha = new Date(valor)
  return Number.isNaN(fecha.getTime()) ? '—' : fecha.toLocaleDateString('es-CL')
}

// La única modificación que el frontend puede pedir: ascender a Administrador.
export function solicitudAscenso(cuenta, token) {
  return [`/usuarios/${encodeURIComponent(cuenta.id)}`, { method: 'PATCH', body: { rol: 'Administrador' }, token }]
}
