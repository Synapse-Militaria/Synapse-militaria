import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UBICACIONES, ubicacionDe, armasDePais, conflictosDePais, aniosConflicto, urlBandera } from '../src/utils/mapa.js'
import { resolvePage, pageUrl } from '../src/utils/recovery.js'
import { weapons, countries, conflicts } from '../src/data/mockData.js'

const require = createRequire(import.meta.url)

const pais = { _id: 'p1', nombre: 'País uno', codigo_iso: 'US' }
const arma = (_id, anio_creacion, id_pais, eventos = []) => ({ _id, id: _id, nombre: `Arma ${_id}`, anio_creacion, pais_origen: { id_pais }, eventos })
const evento = (id_evento, extra = {}) => ({ id_evento, ...extra })
const listaConflictos = [
  { _id: 'c1', nombre_conflicto: 'Conflicto de 1950', fecha_inicio: '1950-06-25', fecha_fin: '1953-07-27' },
  { _id: 'c2', nombre_conflicto: 'Conflicto de 1939', fecha_inicio: '1939-09-01T00:00:00.000Z', fecha_fin: '1945-09-02' },
  { _id: 'c4', nombre_conflicto: 'Conflicto sin armas del país', fecha_inicio: '1914-07-28', fecha_fin: '1918-11-11' },
]
const listaArmas = [
  arma('a', 1950, 'p1', [evento('c1'), evento('c2')]),
  arma('b', 1940, 'p1', [evento('c2')]),
  arma('c', null, 'p1', [evento('c2'), evento('c2'), evento('c3', { nombre_conflicto: 'Conflicto solo en el evento', fecha_inicio: '1960-01-01' })]),
  arma('d', 1930, 'p2', [evento('c4')]),
]

test('armasDePais filtra por país de origen y ordena por año, con las armas sin año al final', () => {
  assert.deepEqual(armasDePais(pais, listaArmas).map(item => item._id), ['b', 'a', 'c'])
  assert.deepEqual(armasDePais({ _id: 'p3' }, listaArmas), [])
  assert.deepEqual(armasDePais({}, listaArmas), [])
})

test('armasDePais no modifica el arreglo original', () => {
  const copia = [...listaArmas]
  armasDePais(pais, listaArmas)
  assert.deepEqual(listaArmas, copia)
})

test('conflictosDePais no repite conflictos, los ordena por fecha de inicio y cuenta las armas del país', () => {
  const resultado = conflictosDePais(pais, listaArmas, listaConflictos)
  assert.deepEqual(resultado.map(({ conflicto, cantidadArmas }) => [conflicto._id, cantidadArmas]), [['c2', 3], ['c1', 1], ['c3', 1]])
  // Un conflicto que no está en la lista usa los datos del evento.
  assert.equal(resultado[2].conflicto.nombre_conflicto, 'Conflicto solo en el evento')
  // Los conflictos de armas de otros países no aparecen.
  assert.ok(!resultado.some(({ conflicto }) => conflicto._id === 'c4'))
  assert.deepEqual(conflictosDePais({ _id: 'p3' }, listaArmas, listaConflictos), [])
})

test('aniosConflicto muestra el rango, un solo año o el inicio', () => {
  assert.equal(aniosConflicto(listaConflictos[1]), '1939–1945')
  assert.equal(aniosConflicto({ fecha_inicio: '1982-04-02', fecha_fin: '1982-06-14' }), '1982')
  assert.equal(aniosConflicto({ fecha_inicio: '2001-10-07', fecha_fin: null }), 'desde 2001')
  assert.equal(aniosConflicto({}), 'Sin fechas registradas')
})

test('ubicacionDe devuelve la ubicación de los 8 países del catálogo y null para un código desconocido', () => {
  for (const codigo of ['US', 'SU', 'DE', 'GB', 'FR', 'BE', 'JP', 'IL']) {
    const ubicacion = ubicacionDe({ codigo_iso: codigo })
    assert.ok(ubicacion, codigo)
    const [longitud, latitud] = ubicacion.coordenadas
    assert.ok(longitud >= -180 && longitud <= 180 && latitud >= -90 && latitud <= 90, codigo)
  }
  assert.equal(ubicacionDe({ codigo_iso: 'xx' }), null)
  assert.equal(ubicacionDe({}), null)
  assert.equal(ubicacionDe(null), null)
  for (const pais of countries) assert.ok(ubicacionDe(pais), pais.nombre)
})

test('la Unión Soviética se ubica en Moscú sin pintar el territorio de la Rusia actual', () => {
  assert.equal(UBICACIONES.SU.idNumerico, null)
  assert.deepEqual(UBICACIONES.SU.coordenadas.map(Math.round), [38, 56])
})

test('cada idNumerico existe en la geometría de world-atlas', () => {
  const atlas = require('world-atlas/countries-110m.json')
  const ids = new Set(atlas.objects.countries.geometries.map(geometria => geometria.id))
  for (const [codigo, { idNumerico }] of Object.entries(UBICACIONES)) {
    if (idNumerico === null) continue
    assert.match(idNumerico, /^\d{3}$/, codigo)
    assert.ok(ids.has(idNumerico), codigo)
  }
})

test('urlBandera devuelve null para SU y la URL de flagcdn para US', () => {
  assert.equal(urlBandera({ codigo_iso: 'SU', existe_actualmente: false }), null)
  assert.equal(urlBandera({ codigo_iso: 'SU' }), null)
  assert.equal(urlBandera({ codigo_iso: 'US', existe_actualmente: true }), 'https://flagcdn.com/w80/us.png')
  assert.equal(urlBandera({ codigo_iso: 'de' }), 'https://flagcdn.com/w80/de.png')
  assert.equal(urlBandera({ codigo_iso: 'DEU' }), null)
  assert.equal(urlBandera({ codigo_iso: '' }), null)
})

test('resolvePage resuelve /mapa a la vista map y pageUrl la convierte en /mapa', () => {
  assert.deepEqual(resolvePage('/mapa'), { view: 'map' })
  assert.equal(pageUrl({ view: 'map' }), '/mapa')
})

// --- Página Mapa (render en el servidor de Vite, como en catalog.test.js) ---

let server
before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
})
after(async () => { await server?.close() })

async function render(extra = {}) {
  const { default: WorldMapPage } = await server.ssrLoadModule('/src/pages/WorldMapPage.jsx')
  return renderToStaticMarkup(createElement(WorldMapPage, { weapons, countries, conflicts, navigate: () => {}, ...extra }))
}

test('la página Mapa muestra el título, el mapa cargando y la invitación a pulsar un país', async () => {
  const pagina = await render()
  assert.ok(pagina.includes('Mapa de armamento'))
  assert.ok(pagina.includes('Cargando mapa…'))
  assert.ok(pagina.includes('Pulsa un país en el mapa'))
  // Los 8 países tienen ubicación: no aparece la lista de países sin ubicación.
  assert.ok(!pagina.includes('sin ubicación en el mapa'))
})

test('el panel muestra la bandera, los datos, las armas de origen y sus conflictos', async () => {
  const unionSovietica = countries.find(item => item.codigo_iso === 'SU')
  const armas = armasDePais(unionSovietica, weapons)
  const usados = conflictosDePais(unionSovietica, weapons, conflicts)
  assert.ok(armas.length > 0)
  const pagina = await render({ initialCountry: unionSovietica._id })
  assert.ok(pagina.includes('Unión Soviética'))
  assert.ok(!pagina.includes('flagcdn.com'), 'la URSS no usa una bandera moderna')
  assert.ok(pagina.includes('aria-label="Bandera de Unión Soviética"'))
  assert.ok(pagina.includes('Europa y Asia'))
  assert.ok(pagina.includes('1922'))
  assert.ok(pagina.includes(`Armas de origen (${armas.length})`))
  assert.ok(pagina.includes(`Conflictos donde se usaron (${usados.length})`))
  for (const item of armas) assert.ok(pagina.includes(item.nombre), item.nombre)
  for (const { conflicto } of usados) assert.ok(pagina.includes(conflicto.nombre_conflicto), conflicto.nombre_conflicto)

  const estadosUnidos = countries.find(item => item.codigo_iso === 'US')
  const conBandera = await render({ initialCountry: estadosUnidos._id })
  assert.ok(conBandera.includes('src="https://flagcdn.com/w80/us.png"'))
  assert.ok(conBandera.includes('alt="Bandera de Estados Unidos"'))
})

test('un país sin armas muestra el aviso y un país sin ubicación aparece en la lista bajo el mapa', async () => {
  const sinArmas = { _id: 'p-sin-armas', nombre: 'Facción de prueba', codigo_iso: 'ZZ', bandera: '◈', tipo_faccion: 'Facción', region: '', anio_fundacion: null, existe_actualmente: false }
  const pagina = await render({ countries: [...countries, sinArmas], initialCountry: sinArmas._id })
  assert.ok(pagina.includes('Este país todavía no tiene armas registradas en el catálogo.'))
  assert.ok(pagina.includes('Países del catálogo sin ubicación en el mapa'))
  assert.ok(pagina.includes('aria-pressed="true"'))
  assert.ok(!pagina.includes('Armas de origen'))
})

test('en pantallas chicas hay un botón por país del mapa con nombre corto y aria-pressed en el seleccionado', async () => {
  const fila = html => html.match(/<div role="group" aria-label="Elegir un país del mapa" class="[^"]*\bsm:hidden\b[^"]*">(.*?)<\/div>/)?.[1] ?? ''
  const botones = html => [...fila(html).matchAll(/<button [^>]*title="([^"]*)" aria-pressed="(true|false)"[^>]*>([^<]*)<\/button>/g)].map(([, titulo, presionado, texto]) => ({ titulo, presionado, texto }))

  const sinSeleccion = botones(await render())
  assert.equal(sinSeleccion.length, 8)
  assert.deepEqual(sinSeleccion.map(boton => boton.titulo).sort(), countries.map(pais => pais.nombre).sort())
  assert.ok(sinSeleccion.every(boton => boton.presionado === 'false'))
  for (const corto of ['EE. UU.', 'URSS', 'R. Unido', 'Bélgica']) assert.ok(sinSeleccion.some(boton => boton.texto === corto), corto)

  const belgica = countries.find(pais => pais.codigo_iso === 'BE')
  const conSeleccion = botones(await render({ initialCountry: belgica._id }))
  assert.deepEqual(conSeleccion.filter(boton => boton.presionado === 'true').map(boton => boton.titulo), ['Bélgica'])
})
