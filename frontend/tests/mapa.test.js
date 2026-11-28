import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  UBICACIONES, TAMANO_PIN, ubicacionDe, armasDePais, conflictosDePais, aniosConflicto, urlBandera, etiquetaPin, nombreCorto,
  codigoRuta, paisPorCodigo, formatearCoordenadas, lineasCarga, estadoCarga, saltaCarga, DURACION_CARGA,
  PESTANAS_EXPEDIENTE, siguientePestana, papelesDePais, fuentesDePais, resumenPais,
} from '../src/utils/mapa.js'
import { resolvePage, pageUrl } from '../src/utils/recovery.js'
import { weapons, countries, conflicts, normalizeCountry } from '../src/data/mockData.js'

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

// --- Rutas /mapa/<codigo> ---

test('resolvePage y pageUrl van y vuelven entre /mapa/<codigo> y la vista del expediente', () => {
  assert.deepEqual(resolvePage('/mapa/us'), { view: 'map', codigo: 'us' })
  assert.deepEqual(resolvePage('/mapa/SU'), { view: 'map', codigo: 'su' })
  assert.deepEqual(resolvePage('/mapa/'), { view: 'map' })
  assert.equal(pageUrl({ view: 'map', codigo: 'su' }), '/mapa/su')
  assert.equal(pageUrl({ view: 'map', codigo: 'US' }), '/mapa/us')
  for (const pais of countries) {
    const url = pageUrl({ view: 'map', codigo: codigoRuta(pais) })
    assert.equal(url, `/mapa/${pais.codigo_iso.toLowerCase()}`)
    assert.deepEqual(resolvePage(url), { view: 'map', codigo: codigoRuta(pais) })
    assert.equal(pageUrl(resolvePage(url)), url)
    assert.equal(paisPorCodigo(countries, resolvePage(url).codigo), pais)
  }
})

test('las rutas de mapa mal formadas muestran página no encontrada y un código desconocido no tiene país', () => {
  assert.deepEqual(resolvePage('/mapa/us/armas'), { view: 'not-found' })
  assert.deepEqual(resolvePage('/mapa/%E0%A4%A'), { view: 'not-found' })
  assert.equal(paisPorCodigo(countries, 'xx'), null)
  assert.equal(paisPorCodigo(countries, ''), null)
  // Un país sin código usa su id en la ruta.
  assert.equal(codigoRuta({ _id: 'abc123', codigo_iso: '' }), 'abc123')
})

test('etiquetaPin muestra URSS para la Unión Soviética y el código en los demás; nombreCorto abrevia', () => {
  assert.equal(etiquetaPin({ codigo_iso: 'SU' }), 'URSS')
  assert.equal(etiquetaPin({ codigo_iso: 'fr' }), 'FR')
  assert.equal(nombreCorto({ codigo_iso: 'US', nombre: 'Estados Unidos' }), 'EE. UU.')
  assert.equal(nombreCorto({ codigo_iso: 'BE', nombre: 'Bélgica' }), 'Bélgica')
  assert.equal(urlBandera({ codigo_iso: 'US' }, 320), 'https://flagcdn.com/w320/us.png')
  assert.equal(urlBandera({ codigo_iso: 'US' }, 99), 'https://flagcdn.com/w80/us.png')
})

test('formatearCoordenadas usa N/S y E/O y descarta valores fuera del mapa', () => {
  assert.equal(formatearCoordenadas([2.3522, 48.8566]), '48.86°N 2.35°E')
  assert.equal(formatearCoordenadas([-77.0369, -12.5]), '12.50°S 77.04°O')
  assert.equal(formatearCoordenadas(null), null)
  assert.equal(formatearCoordenadas([NaN, 10]), null)
  assert.equal(formatearCoordenadas([200, 10]), null)
})

// --- Animación de carga ---

test('estadoCarga escribe las líneas en orden, avanza la barra y termina a los 1,5 s', () => {
  const lineas = lineasCarga('Unión Soviética')
  assert.deepEqual(lineas, ['ESTABLECIENDO ENLACE SEGURO…', 'DESCIFRANDO EXPEDIENTE: UNIÓN SOVIÉTICA…', 'ACCESO CONCEDIDO'])
  const inicio = estadoCarga(0, 'Unión Soviética')
  assert.deepEqual(inicio.lineas, ['', '', ''])
  assert.equal(inicio.progreso, 0)
  assert.equal(inicio.terminado, false)
  const medio = estadoCarga(700, 'Unión Soviética')
  assert.equal(medio.lineas[0], lineas[0])
  assert.ok(medio.lineas[1].length > 0 && medio.lineas[1].length < lineas[1].length)
  assert.equal(medio.lineas[2], '')
  assert.equal(medio.activa, 1)
  const fin = estadoCarga(DURACION_CARGA, 'Unión Soviética')
  assert.deepEqual(fin.lineas, lineas)
  assert.equal(fin.progreso, 1)
  assert.equal(fin.terminado, true)
  assert.equal(DURACION_CARGA, 1500)
})

test('la animación se salta con Enter o Escape y no con otras teclas', () => {
  assert.equal(saltaCarga('Enter'), true)
  assert.equal(saltaCarga('Escape'), true)
  for (const tecla of [' ', 'a', 'Tab', 'ArrowDown']) assert.equal(saltaCarga(tecla), false, tecla)
})

// --- Componentes (render en el servidor de Vite, como en catalog.test.js) ---

let server, serverHooks
before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  // Segundo servidor con los hooks de React simulados (como en reconnection.test.js) para probar la carga.
  serverHooks = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', plugins: [{
    name: 'mapa-hooks-test', enforce: 'pre',
    transform: (code, id) => id.replaceAll('\\', '/').endsWith('/src/pages/WorldMapPage.jsx') ? code.replace("from 'react'", "from 'virtual:mapa-hooks-test'") : undefined,
    resolveId: id => id === 'virtual:mapa-hooks-test' ? '\0mapa-hooks-test' : undefined,
    load: id => id === '\0mapa-hooks-test' ? ['useState', 'useRef', 'useCallback', 'useEffect'].map(name => `export const ${name} = (...args) => globalThis.__mapaTestHooks.${name}(...args)`).join('\n') : undefined,
  }] })
})
after(async () => { await server?.close(); await serverHooks?.close() })

async function render(extra = {}) {
  const { default: WorldMapPage } = await server.ssrLoadModule('/src/pages/WorldMapPage.jsx')
  return renderToStaticMarkup(createElement(WorldMapPage, { weapons, countries, conflicts, navigate: () => {}, mode: 'demo', ...extra }))
}

test('la página Mapa muestra el título, el mapa cargando, el HUD y la fila de países, sin panel lateral', async () => {
  const pagina = await render()
  assert.ok(pagina.includes('Mapa de armamento'))
  assert.ok(pagina.includes('Cargando mapa…'))
  assert.ok(pagina.includes('UTC --:--:--'))
  assert.ok(pagina.includes('Países en el mapa: 8'))
  assert.ok(!pagina.includes('Armas de origen'))
  assert.ok(!pagina.includes('sin ubicación en el mapa'))
  const fila = pagina.match(/<div role="group" aria-label="Elegir un país del mapa" class="[^"]*\bsm:hidden\b[^"]*">(.*?)<\/div>/)?.[1] ?? ''
  const botones = [...fila.matchAll(/<button [^>]*title="([^"]*)" aria-pressed="(true|false)"[^>]*>([^<]*)<\/button>/g)]
  assert.equal(botones.length, 8)
  assert.deepEqual(botones.map(([, titulo]) => titulo).sort(), countries.map(pais => pais.nombre).sort())
  for (const corto of ['EE. UU.', 'URSS', 'R. Unido']) assert.ok(botones.some(([, , , texto]) => texto === corto), corto)
})

test('el pin de la URSS no usa flagcdn y muestra el recuadro URSS; el de Estados Unidos usa su bandera', async () => {
  const { BanderaPin } = await server.ssrLoadModule('/src/components/WorldMap.jsx')
  const unionSovietica = countries.find(pais => pais.codigo_iso === 'SU')
  const pinUrss = renderToStaticMarkup(createElement(BanderaPin, { pais: unionSovietica }))
  assert.ok(pinUrss.includes('>URSS<'))
  assert.ok(!pinUrss.includes('<img'))
  assert.ok(!pinUrss.includes('flagcdn.com'))
  const pinUs = renderToStaticMarkup(createElement(BanderaPin, { pais: countries.find(pais => pais.codigo_iso === 'US') }))
  assert.ok(pinUs.includes('src="https://flagcdn.com/w80/us.png"'))
  assert.ok(pinUs.includes('>US<'))
})

test('los pines de 44 px no se tapan ni se salen por los lados en ningún ancho desde 320 px', async () => {
  const { geoNaturalEarth1 } = await server.ssrLoadModule('d3-geo')
  const { feature } = await server.ssrLoadModule('topojson-client')
  const atlas = require('world-atlas/countries-110m.json')
  const formas = feature(atlas, atlas.objects.countries).features.filter(forma => String(forma.id) !== '010')
  const proyeccion = geoNaturalEarth1().fitWidth(960, { type: 'FeatureCollection', features: formas })
  for (let ancho = 320; ancho <= 1920; ancho += 5) {
    const escala = ancho / 960
    const pines = Object.entries(UBICACIONES).map(([codigo, { coordenadas, pin }]) => {
      const [x, y] = proyeccion(coordenadas)
      return { codigo, x: x * escala + pin[0], y: y * escala + pin[1] }
    })
    for (const [indice, a] of pines.entries()) {
      assert.ok(a.x - TAMANO_PIN / 2 >= 0 && a.x + TAMANO_PIN / 2 <= ancho, `${ancho}px: ${a.codigo} se sale`)
      for (const b of pines.slice(indice + 1)) {
        assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= TAMANO_PIN, `${ancho}px: ${a.codigo} tapa a ${b.codigo}`)
      }
    }
  }
})

test('el expediente /mapa/su muestra los datos, las armas con su ficha y los conflictos con la Enciclopedia filtrada', async () => {
  const unionSovietica = countries.find(pais => pais.codigo_iso === 'SU')
  const armas = armasDePais(unionSovietica, weapons)
  const usados = conflictosDePais(unionSovietica, weapons, conflicts)
  assert.ok(armas.length > 0 && usados.length > 0)
  const pagina = await render({ codigo: 'su' })
  assert.ok(pagina.includes('← Volver al mapa'))
  assert.match(pagina, /<h1 tabindex="-1"[^>]*>Unión Soviética<\/h1>/)
  assert.ok(pagina.includes('aria-label="Bandera de Unión Soviética"'))
  assert.ok(!pagina.includes('flagcdn.com'), 'la URSS no usa una bandera moderna')
  for (const texto of ['Europa y Asia', '1922', 'Estado', `Armas de origen (${armas.length})`, `Conflictos donde se usaron (${usados.length})`]) assert.ok(pagina.includes(texto), texto)
  for (const arma of armas) assert.ok(pagina.includes(arma.nombre), arma.nombre)
  for (const { conflicto } of usados) assert.ok(pagina.includes(conflicto.nombre_conflicto), conflicto.nombre_conflicto)
  assert.ok(!pagina.includes('Cargando mapa…'), 'el expediente no muestra el mapa')

  const estadosUnidos = await render({ codigo: 'us' })
  assert.ok(estadosUnidos.includes('src="https://flagcdn.com/w320/us.png"'))
  assert.ok(estadosUnidos.includes('alt="Bandera de Estados Unidos"'))
})

test('los enlaces del expediente navegan a la ficha del arma y a la Enciclopedia filtrada por conflicto', async () => {
  const { Expediente } = await serverHooks.ssrLoadModule('/src/pages/WorldMapPage.jsx')
  const hooks = simularHooks()
  const destinos = []
  const unionSovietica = countries.find(pais => pais.codigo_iso === 'SU')
  const arbol = hooks.render(() => Expediente({ pais: unionSovietica, weapons, conflicts, navigate: destino => destinos.push(destino) }))
  for (const boton of buscarTodos(arbol, nodo => nodo.type === 'button' && nodo.props.role !== 'tab')) boton.props.onClick()
  hooks.limpiar()
  assert.deepEqual(destinos[0], { view: 'map' })
  const clave = destino => JSON.stringify(destino)
  const visitados = new Set(destinos.map(clave))
  for (const arma of armasDePais(unionSovietica, weapons)) assert.ok(visitados.has(clave({ view: 'weapon', id: arma.id })), arma.nombre)
  for (const { conflicto } of conflictosDePais(unionSovietica, weapons, conflicts)) assert.ok(visitados.has(clave({ view: 'encyclopedia', conflict: conflicto._id })), conflicto.nombre_conflicto)
  assert.ok(destinos.every(destino => ['map', 'weapon', 'encyclopedia'].includes(destino.view)))
})

// --- Expediente con pestañas País | Armas del país | Información ---

const escapar = texto => String(texto).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#x27;')
const pestanasDe = html => [...html.matchAll(/<button[^>]*role="tab"[^>]*>([^<]*)<\/button>/g)].map(([etiqueta, texto]) => ({
  texto,
  id: etiqueta.match(/id="([^"]*)"/)?.[1],
  seleccionada: etiqueta.match(/aria-selected="(true|false)"/)?.[1] === 'true',
  controla: etiqueta.match(/aria-controls="([^"]*)"/)?.[1],
}))
// Contenido de cada tabpanel por id (los paneles inactivos se renderizan con el atributo hidden).
function panelesDe(html) {
  const paneles = {}
  const marcas = [...html.matchAll(/<div role="tabpanel" id="(panel-[a-z]+)"[^>]*>/g)]
  marcas.forEach((marca, indice) => {
    const fin = marcas[indice + 1]?.index ?? html.indexOf('</article>')
    paneles[marca[1]] = { oculto: /\shidden=""/.test(marca[0]), html: html.slice(marca.index, fin) }
  })
  return paneles
}
const paisesDelMapa = countries.filter(pais => UBICACIONES[pais.codigo_iso])

test('los 8 países del mapa tienen expediente con pestañas, historia, papel en cada conflicto, fuentes e información', async () => {
  assert.deepEqual(paisesDelMapa.map(pais => pais.codigo_iso).sort(), Object.keys(UBICACIONES).sort())
  const idsConflictos = new Set(conflicts.map(conflicto => conflicto._id))
  for (const pais of paisesDelMapa) {
    const html = await render({ codigo: codigoRuta(pais) })
    const pestanas = pestanasDe(html)
    assert.deepEqual(pestanas.map(pestana => pestana.texto), ['País', 'Armas del país', 'Información'], pais.nombre)
    assert.deepEqual(pestanas.map(pestana => pestana.seleccionada), [true, false, false], pais.nombre)
    assert.deepEqual(pestanas.map(pestana => pestana.controla), ['panel-pais', 'panel-armas', 'panel-informacion'])
    assert.match(html, /role="tablist"/)
    const paneles = panelesDe(html)
    assert.deepEqual(Object.keys(paneles), ['panel-pais', 'panel-armas', 'panel-informacion'], pais.nombre)
    assert.deepEqual(Object.values(paneles).map(panel => panel.oculto), [false, true, true], pais.nombre)

    // País: historia, papel de cada conflicto y fuentes.
    assert.ok(pais.historia.trim().split(/\s+/).length >= 80, `${pais.nombre}: historia`)
    assert.ok(paneles['panel-pais'].html.includes(escapar(pais.historia)), `${pais.nombre}: historia visible`)
    for (const { id_evento } of pais.papel_conflictos) assert.ok(idsConflictos.has(id_evento), `${pais.nombre}: ${id_evento}`)
    const papeles = new Map(pais.papel_conflictos.map(item => [item.id_evento, item.papel]))
    for (const { conflicto } of conflictosDePais(pais, weapons, conflicts)) {
      const texto = papeles.get(conflicto._id) ?? 'Sin registro del papel de este país en este conflicto.'
      assert.ok(paneles['panel-pais'].html.includes(escapar(conflicto.nombre_conflicto)), `${pais.nombre}: ${conflicto.nombre_conflicto}`)
      assert.ok(paneles['panel-pais'].html.includes(escapar(texto)), `${pais.nombre}: papel en ${conflicto.nombre_conflicto}`)
    }
    assert.ok(pais.fuentes.length >= 1, `${pais.nombre}: fuentes`)
    assert.match(paneles['panel-pais'].html, /<a href="https:\/\/es\.wikipedia\.org\/wiki\/[^"]+" target="_blank" rel="noopener noreferrer"/)

    // Armas del país: el contenido de siempre.
    assert.ok(paneles['panel-armas'].html.includes(`Armas de origen (${armasDePais(pais, weapons).length})`), pais.nombre)

    // Información: calculada a partir del catálogo.
    const resumen = resumenPais(pais, weapons, conflicts)
    const info = paneles['panel-informacion'].html
    assert.ok(info.includes('Datos calculados a partir del catálogo'))
    assert.ok(info.includes(escapar(`${resumen.ultimaGuerra.nombre_conflicto} (${aniosConflicto(resumen.ultimaGuerra)})`)), `${pais.nombre}: última guerra`)
    assert.ok(info.includes(escapar(`${resumen.primeraGuerra.nombre_conflicto} (${aniosConflicto(resumen.primeraGuerra)})`)), `${pais.nombre}: primera guerra`)
  }
})

test('la URSS y Estados Unidos muestran su historia, su papel en cada guerra y su primera y última guerra', async () => {
  const urss = panelesDe(await render({ codigo: 'su' }))
  assert.ok(urss['panel-pais'].html.includes('La Unión Soviética se fundó en 1922'))
  assert.ok(urss['panel-pais'].html.includes('principal fuente extranjera de armamento de la República'))
  assert.ok(urss['panel-pais'].html.includes('Intervino militarmente en diciembre de 1979'))
  assert.ok(urss['panel-informacion'].html.includes('Guerra Soviético-Afgana (1979–1989)'))
  assert.ok(urss['panel-informacion'].html.includes('Guerra Civil Española (1936–1939)'))
  assert.ok(urss['panel-informacion'].html.includes('Mosin-Nagant M91/30'))

  const eeuu = panelesDe(await render({ codigo: 'us' }))
  assert.ok(eeuu['panel-pais'].html.includes('Estados Unidos proclamó su independencia'))
  assert.ok(eeuu['panel-pais'].html.includes('Encabezó la coalición internacional'))
  assert.ok(eeuu['panel-informacion'].html.includes('Guerra del Golfo (1990–1991)'))
  assert.ok(eeuu['panel-informacion'].html.includes('Primera Guerra Mundial (1914–1918)'))
})

test('un país sin historia ni armas muestra los avisos y un conflicto sin papel muestra el suyo', async () => {
  const vacio = { _id: 'p-vacio', nombre: 'Facción de prueba', codigo_iso: 'ZZ', tipo_faccion: 'Estado', region: '', anio_fundacion: null, existe_actualmente: false, historia: '', papel_conflictos: [], fuentes: [] }
  const paneles = panelesDe(await render({ countries: [...countries, vacio], codigo: 'zz' }))
  assert.ok(paneles['panel-pais'].html.includes('Sin historia registrada'))
  assert.ok(paneles['panel-pais'].html.includes('Sin fuentes registradas'))
  assert.ok(paneles['panel-armas'].html.includes('Este país todavía no tiene armas registradas en el catálogo.'))
  // Sin armas, los 9 datos de Información dicen "Sin registro".
  assert.equal([...paneles['panel-informacion'].html.matchAll(/<dd[^>]*>Sin registro<\/dd>/g)].length, 9)

  const urss = countries.find(pais => pais.codigo_iso === 'SU')
  const sinPapeles = { ...urss, papel_conflictos: urss.papel_conflictos.filter(item => item.id_evento.endsWith('204')) }
  const parcial = panelesDe(await render({ countries: countries.map(pais => pais._id === urss._id ? sinPapeles : pais), codigo: 'su' }))
  assert.equal([...parcial['panel-pais'].html.matchAll(/Sin registro del papel de este país en este conflicto\./g)].length, conflictosDePais(urss, weapons, conflicts).length - 1)
})

test('las pestañas se recorren con flechas, Inicio y Fin, mueven el foco y cambian el panel visible', async () => {
  const { Expediente } = await serverHooks.ssrLoadModule('/src/pages/WorldMapPage.jsx')
  const hooks = simularHooks()
  const pais = countries.find(item => item.codigo_iso === 'US')
  let enfocada = null
  const dibujar = () => hooks.render(() => {
    const arbol = Expediente({ pais, weapons, conflicts, navigate: () => {} })
    const [pestanas] = buscarTodos(arbol, nodo => nodo.type?.name === 'Pestanas')
    const lista = pestanas.type(pestanas.props)
    const botones = [lista.props.children].flat()
    botones.forEach((boton, indice) => (boton.props.ref ?? boton.ref)?.({ focus: () => { enfocada = indice } }))
    const paneles = buscarTodos(arbol, nodo => nodo.type?.name === 'Panel').map(panel => panel.type(panel.props))
    return { botones, paneles }
  })
  const estado = ({ botones, paneles }) => ({
    seleccionadas: botones.map(boton => boton.props['aria-selected']),
    tabIndex: botones.map(boton => boton.props.tabIndex),
    visibles: paneles.filter(panel => !panel.props.hidden).map(panel => panel.props.id),
  })
  let vista = dibujar()
  assert.deepEqual(estado(vista), { seleccionadas: [true, false, false], tabIndex: [0, -1, -1], visibles: ['panel-pais'] })
  const pulsar = (indice, key) => {
    let prevenido = false
    vista.botones[indice].props.onKeyDown({ key, preventDefault: () => { prevenido = true } })
    vista = dibujar()
    return prevenido
  }
  assert.equal(pulsar(0, 'ArrowRight'), true)
  assert.deepEqual(estado(vista).visibles, ['panel-armas'])
  assert.equal(enfocada, 1)
  pulsar(1, 'End')
  assert.deepEqual(estado(vista), { seleccionadas: [false, false, true], tabIndex: [-1, -1, 0], visibles: ['panel-informacion'] })
  assert.equal(enfocada, 2)
  pulsar(2, 'ArrowRight')
  assert.deepEqual(estado(vista).visibles, ['panel-pais'], 'la flecha derecha vuelve al principio')
  pulsar(0, 'ArrowLeft')
  assert.deepEqual(estado(vista).visibles, ['panel-informacion'], 'la flecha izquierda va al final')
  pulsar(2, 'Home')
  assert.deepEqual(estado(vista).visibles, ['panel-pais'])
  assert.equal(pulsar(0, 'a'), false, 'otras teclas no hacen nada')
  vista.botones[1].props.onClick()
  vista = dibujar()
  assert.deepEqual(estado(vista).visibles, ['panel-armas'])
  hooks.limpiar()
})

test('al entrar a otro país el expediente se vuelve a montar y empieza en la pestaña País', async () => {
  const { default: WorldMapPage } = await serverHooks.ssrLoadModule('/src/pages/WorldMapPage.jsx')
  const hooks = simularHooks()
  const elemento = codigo => hooks.render(() => WorldMapPage({ weapons, countries, conflicts, navigate: () => {}, codigo, mode: 'demo' }))
  const urss = elemento('su')
  const eeuu = elemento('us')
  hooks.limpiar()
  assert.equal(urss.type.name, 'Expediente')
  assert.equal(urss.key, countries.find(pais => pais.codigo_iso === 'SU')._id)
  assert.equal(eeuu.key, countries.find(pais => pais.codigo_iso === 'US')._id)
})

test('normalizeCountry conserva historia, papel_conflictos y fuentes de la API y de los datos locales', () => {
  const api = normalizeCountry({
    _id: { $oid: '6713f1a0c9d8e20015a4b002' }, nombre: 'Unión Soviética', codigo_iso: 'SU',
    historia: 'Texto de prueba.',
    papel_conflictos: [{ id_evento: { $oid: '6713f1a0c9d8e20015a4b204' }, papel: 'Papel de prueba.' }, { id_evento: '', papel: 'sin conflicto' }],
    fuentes: [{ titulo: 'Fuente de prueba', url: 'https://es.wikipedia.org/wiki/Prueba' }, { url: 'https://sin-titulo.example' }],
  })
  assert.equal(api.historia, 'Texto de prueba.')
  assert.deepEqual(api.papel_conflictos, [{ id_evento: '6713f1a0c9d8e20015a4b204', papel: 'Papel de prueba.' }])
  assert.deepEqual(api.fuentes, [{ titulo: 'Fuente de prueba', url: 'https://es.wikipedia.org/wiki/Prueba' }])
  const sinCampos = normalizeCountry({ _id: 'x', nombre: 'Sin datos' })
  assert.deepEqual([sinCampos.historia, sinCampos.papel_conflictos, sinCampos.fuentes], ['', [], []])
  for (const pais of paisesDelMapa) {
    assert.ok(pais.historia && pais.papel_conflictos.length && pais.fuentes.length, pais.nombre)
    assert.deepEqual(normalizeCountry(pais).papel_conflictos, pais.papel_conflictos)
  }
})

test('el formulario de países no envía la historia a la API', async () => {
  const { toDocument } = await server.ssrLoadModule('/src/services/api.js')
  const documento = toDocument(countries.find(pais => pais.codigo_iso === 'SU'))
  for (const campo of ['historia', 'papel_conflictos', 'fuentes']) assert.ok(!(campo in documento), campo)
})

test('siguientePestana, papelesDePais, fuentesDePais y resumenPais', () => {
  assert.deepEqual(PESTANAS_EXPEDIENTE.map(pestana => pestana.etiqueta), ['País', 'Armas del país', 'Información'])
  assert.equal(siguientePestana(0, 'ArrowRight'), 1)
  assert.equal(siguientePestana(2, 'ArrowRight'), 0)
  assert.equal(siguientePestana(0, 'ArrowLeft'), 2)
  assert.equal(siguientePestana(1, 'Home'), 0)
  assert.equal(siguientePestana(0, 'End'), 2)
  assert.equal(siguientePestana(0, 'Enter'), null)

  const paisConPapeles = { ...pais, papel_conflictos: [{ id_evento: 'c1', papel: 'Papel en 1950.' }, { id_evento: 'c4', papel: 'Papel sin armas del país.' }, { id_evento: 'c9', papel: 'Conflicto que no existe.' }] }
  const papeles = papelesDePais(paisConPapeles, listaArmas, listaConflictos)
  assert.deepEqual(papeles.map(({ conflicto, papel }) => [conflicto._id, papel]), [
    ['c4', 'Papel sin armas del país.'], ['c2', null], ['c1', 'Papel en 1950.'], ['c3', null],
  ])

  assert.deepEqual(fuentesDePais({ fuentes: [{ titulo: 'A', url: 'https://a.example' }, { titulo: 'B', url: '/local' }, { titulo: '', url: 'https://c.example' }] }), [
    { titulo: 'A', url: 'https://a.example' }, { titulo: 'B', url: null },
  ])
  assert.deepEqual(fuentesDePais({}), [])

  const resumen = resumenPais(pais, listaArmas, listaConflictos)
  assert.equal(resumen.totalArmas, 3)
  assert.equal(resumen.totalConflictos, 3)
  assert.equal(resumen.ultimaGuerra._id, 'c3', 'sin fecha de fin usa el año de inicio (1960)')
  assert.equal(resumen.primeraGuerra._id, 'c2')
  assert.equal(resumen.armaMasAntigua._id, 'b')
  assert.equal(resumen.armaMasReciente._id, 'a', 'el arma sin año no cuenta como la más reciente')
  assert.deepEqual(resumen.armaMasConflictos, { arma: listaArmas[0], cantidad: 2 })
  assert.deepEqual(resumen.periodo, { desde: 1939, hasta: 1960 })

  const vacio = resumenPais({ _id: 'nadie' }, listaArmas, listaConflictos)
  assert.deepEqual(vacio, { totalArmas: 0, totalConflictos: 0, ultimaGuerra: null, primeraGuerra: null, armaMasAntigua: null, armaMasReciente: null, armasPorTipo: [], armaMasConflictos: null, periodo: null })
})


test('un código desconocido muestra País no encontrado con un botón para volver al mapa', async () => {
  const pagina = await render({ codigo: 'xx' })
  assert.ok(pagina.includes('País no encontrado'))
  assert.ok(pagina.includes('← Volver al mapa'))
  // Mientras se comprueba la API no se afirma que no exista.
  const cargando = await render({ codigo: 'xx', mode: 'loading' })
  assert.ok(cargando.includes('Cargando catálogo…'))
  assert.ok(!cargando.includes('País no encontrado'))
})

test('un país sin armas muestra el aviso en su expediente y un país sin ubicación aparece bajo el mapa', async () => {
  const sinArmas = { _id: 'p-sin-armas', nombre: 'Facción de prueba', codigo_iso: 'ZZ', bandera: '◈', tipo_faccion: 'Facción', region: '', anio_fundacion: null, existe_actualmente: false }
  const expediente = await render({ countries: [...countries, sinArmas], codigo: 'zz' })
  assert.ok(expediente.includes('Este país todavía no tiene armas registradas en el catálogo.'))
  assert.ok(!expediente.includes('Armas de origen'))
  const mapa = await render({ countries: [...countries, sinArmas] })
  assert.ok(mapa.includes('Países del catálogo sin ubicación en el mapa'))
  assert.ok(mapa.includes('Facción de prueba'))
})

// Hooks de React simulados: cada render vuelve a llamar al componente y ejecuta los efectos cuyas dependencias cambiaron.
function simularHooks() {
  const casillas = []
  let cursor = 0
  let efectos = []
  const casilla = inicial => casillas[cursor++] ??= inicial()
  globalThis.__mapaTestHooks = {
    useState(inicial) { const estado = casilla(() => ({ valor: typeof inicial === 'function' ? inicial() : inicial })); return [estado.valor, siguiente => { estado.valor = typeof siguiente === 'function' ? siguiente(estado.valor) : siguiente }] },
    useRef(inicial) { return casilla(() => ({ current: inicial })) },
    useCallback(funcion) { return casilla(() => ({ funcion })).funcion },
    useEffect(efecto, deps) {
      const estado = casilla(() => ({}))
      if (!deps || !estado.deps || deps.some((valor, indice) => !Object.is(valor, estado.deps[indice]))) efectos.push(() => { estado.limpiar?.(); estado.limpiar = efecto(); estado.deps = deps })
    },
  }
  return {
    render(componente) { cursor = 0; efectos = []; const arbol = componente(); efectos.forEach(efecto => efecto()); return arbol },
    limpiar() { delete globalThis.__mapaTestHooks },
  }
}

function buscarTodos(arbol, condicion, encontrados = []) {
  if (!arbol || typeof arbol !== 'object') return encontrados
  if (Array.isArray(arbol)) { arbol.forEach(hijo => buscarTodos(hijo, condicion, encontrados)); return encontrados }
  if (condicion(arbol)) encontrados.push(arbol)
  buscarTodos(arbol.props?.children, condicion, encontrados)
  // Componentes propios del archivo (Seccion, Dato…): se expanden llamándolos.
  if (typeof arbol.type === 'function' && !arbol.props?.children?.$$typeof) {
    try { buscarTodos(arbol.type(arbol.props), condicion, encontrados) } catch { /* componentes con hooks propios */ }
  }
  return encontrados
}

test('la carga del expediente se salta con clic, Enter o Escape, termina sola a los 1,5 s y solo abre una vez', async t => {
  const { CargaExpediente } = await serverHooks.ssrLoadModule('/src/pages/WorldMapPage.jsx')
  const unionSovietica = countries.find(pais => pais.codigo_iso === 'SU')
  const anteriores = { window: globalThis.window, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame }
  t.after(() => { Object.assign(globalThis, anteriores); for (const [clave, valor] of Object.entries(anteriores)) if (valor === undefined) delete globalThis[clave] })

  function montar() {
    const escuchas = {}
    let cuadros = []
    globalThis.window = { addEventListener: (tipo, funcion) => { escuchas[tipo] = funcion }, removeEventListener: tipo => { delete escuchas[tipo] } }
    globalThis.requestAnimationFrame = funcion => cuadros.push(funcion)
    globalThis.cancelAnimationFrame = () => {}
    const hooks = simularHooks()
    t.after(hooks.limpiar)
    let abiertos = 0
    const dibujar = () => hooks.render(() => CargaExpediente({ pais: unionSovietica, onTerminar: () => { abiertos += 1 } }))
    return {
      arbol: dibujar(),
      dibujar,
      escuchas,
      avanzar: tiempo => { const pendientes = cuadros; cuadros = []; pendientes.forEach(funcion => funcion(tiempo)) },
      abiertos: () => abiertos,
    }
  }

  const porClic = montar()
  assert.equal(porClic.arbol.props.role, 'dialog')
  assert.equal(porClic.arbol.props['aria-label'], 'Abriendo el expediente de Unión Soviética')
  porClic.arbol.props.onClick()
  porClic.arbol.props.onClick()
  assert.equal(porClic.abiertos(), 1, 'el clic abre el expediente una sola vez')

  for (const tecla of ['Enter', 'Escape']) {
    const porTecla = montar()
    let prevenido = false
    porTecla.escuchas.keydown({ key: 'a', preventDefault() { prevenido = true } })
    assert.equal(porTecla.abiertos(), 0)
    assert.equal(prevenido, false)
    porTecla.escuchas.keydown({ key: tecla, preventDefault() { prevenido = true } })
    assert.equal(porTecla.abiertos(), 1, tecla)
    assert.equal(prevenido, true)
  }

  const sola = montar()
  sola.avanzar(0)
  sola.avanzar(700)
  assert.equal(sola.abiertos(), 0)
  sola.avanzar(DURACION_CARGA)
  assert.equal(sola.abiertos(), 1)
  sola.escuchas.keydown?.({ key: 'Escape', preventDefault() {} })
  assert.equal(sola.abiertos(), 1, 'saltar después de terminar no vuelve a abrir')
})

// --- Países creados desde el panel: ubicación automática por código ISO ---

const { CODIGOS_ISO, CODIGOS_HISTORICOS, IDS_MAPA_110M } = await import('../src/utils/codigosIso.js')
const { ubicacionDe: ubicar, distribuirPines, construirGeometria, avisoCodigoIso, UBICACIONES: FIJAS } = await import('../src/utils/mapa.js')
const { normalizeWeapon } = await import('../src/data/mockData.js')

let geometriaReal
async function geometria() {
  geometriaReal ??= (async () => {
    const d3 = await server.ssrLoadModule('d3-geo')
    const topojson = await server.ssrLoadModule('topojson-client')
    const atlas = require('world-atlas/countries-110m.json')
    return { d3, topojson, atlas, datos: construirGeometria(d3, topojson, atlas) }
  })()
  return geometriaReal
}
const paisNuevo = (codigo_iso, nombre, extra = {}) => normalizeCountry({ _id: `p-${codigo_iso.toLowerCase()}`, nombre, codigo_iso, tipo_faccion: 'Estado', region: '', anio_fundacion: null, ...extra })
const chile = paisNuevo('CL', 'Chile', { region: 'América del Sur', anio_fundacion: 1818 })
const golfo = conflicts.find(conflicto => conflicto.nombre_conflicto === 'Guerra del Golfo')
const fusilChileno = normalizeWeapon({ _id: 'a-cl', nombre: 'Fusil de prueba chileno', tipo_arma: 'Rifle', anio_creacion: 1990, pais_origen: { id_pais: chile._id, nombre: 'Chile' }, eventos: [{ id_evento: golfo._id, nombre_conflicto: golfo.nombre_conflicto, fecha_inicio: golfo.fecha_inicio, fecha_fin: golfo.fecha_fin }] })

test('la tabla ISO tiene los 249 códigos, numéricos únicos y verificados contra CLDR y world-atlas', () => {
  const entradas = Object.entries(CODIGOS_ISO)
  assert.equal(entradas.length, 249)
  const numericos = entradas.map(([, { numerico }]) => numerico)
  assert.equal(new Set(numericos).size, numericos.length, 'numéricos únicos')
  for (const [alfa, { nombre, numerico }] of entradas) {
    assert.match(alfa, /^[A-Z]{2}$/)
    assert.match(numerico, /^\d{3}$/, alfa)
    assert.ok(nombre, alfa)
    // CLDR (Intl de Node) convierte el código numérico en su alfa-2.
    assert.equal(Intl.getCanonicalLocales(`und-${numerico}`)[0], `und-${alfa}`, `${alfa} ${numerico}`)
  }
  const atlas = require('world-atlas/countries-110m.json')
  const conId = atlas.objects.countries.geometries.filter(forma => forma.id !== undefined)
  assert.deepEqual([...IDS_MAPA_110M].sort(), conId.map(forma => forma.id).sort(), 'IDS_MAPA_110M coincide con world-atlas')
  for (const forma of conId) assert.ok(numericos.includes(forma.id), `${forma.id} ${forma.properties.name}`)
  const nombreEnAtlas = alfa => conId.find(forma => forma.id === CODIGOS_ISO[alfa].numerico)?.properties.name
  assert.deepEqual(['CL', 'NL', 'IT', 'AR', 'CN', 'RU', 'DE'].map(nombreEnAtlas), ['Chile', 'Netherlands', 'Italy', 'Argentina', 'China', 'Russia', 'Germany'])
  assert.equal(CODIGOS_ISO.DE.numerico, '276')
  assert.deepEqual(Object.keys(CODIGOS_HISTORICOS).sort(), ['CS', 'DD', 'SU', 'YU'])
  for (const [codigo, { coordenadas }] of Object.entries(CODIGOS_HISTORICOS)) {
    assert.ok(!(codigo in CODIGOS_ISO), codigo)
    assert.ok(Math.abs(coordenadas[0]) <= 180 && Math.abs(coordenadas[1]) <= 90, codigo)
  }
})

test('ubicacionDe ubica CL y NL por su forma, YU en su capital y descarta XX y los micro-Estados', async () => {
  const { d3, topojson, atlas, datos } = await geometria()
  // Los 8 del mapa no cambian: mismas coordenadas y desplazamientos de UBICACIONES.
  for (const codigo of Object.keys(FIJAS)) assert.equal(ubicar({ codigo_iso: codigo }, datos), FIJAS[codigo], codigo)

  const ubicacionChile = ubicar(chile, datos)
  assert.equal(ubicacionChile.idNumerico, '152')
  assert.equal(ubicacionChile.pin, null)
  const formaChile = topojson.feature(atlas, atlas.objects.countries.geometries.find(forma => forma.id === '152'))
  assert.ok(d3.geoContains(formaChile, ubicacionChile.coordenadas), 'el centroide de Chile cae dentro de su territorio')
  const [longitud, latitud] = ubicacionChile.coordenadas
  assert.ok(longitud > -76 && longitud < -66 && latitud > -56 && latitud < -17, 'en el territorio continental')
  // Antes de cargar la geometría ya cuenta como ubicado, sin coordenadas todavía.
  assert.deepEqual(ubicar(chile), { coordenadas: null, idNumerico: '152', pin: null })

  assert.equal(ubicar({ codigo_iso: 'nl' }, datos).idNumerico, '528')
  assert.deepEqual(ubicar({ codigo_iso: 'YU' }, datos), { coordenadas: CODIGOS_HISTORICOS.YU.coordenadas, idNumerico: null, pin: null, historico: true })
  assert.equal(ubicar({ codigo_iso: 'XX' }, datos), null)
  assert.ok(CODIGOS_ISO.MC && !IDS_MAPA_110M.has(CODIGOS_ISO.MC.numerico), 'Mónaco no tiene forma en 110m')
  assert.equal(ubicar({ codigo_iso: 'MC' }, datos), null)
})

test('un país nuevo (Chile, con un arma de prueba) aparece con pin y bandera y abre su expediente en /mapa/cl', async () => {
  const { datos } = await geometria()
  const { MapaListo } = await server.ssrLoadModule('/src/components/WorldMap.jsx')
  const mapa = renderToStaticMarkup(createElement(MapaListo, { datos, paises: [...countries, chile], onSeleccionar: () => {}, ancho: 1280 }))
  assert.match(mapa, /<button[^>]*aria-label="Chile"[^>]*data-pin="bandera"/)
  assert.ok(mapa.includes('src="https://flagcdn.com/w80/cl.png"'))
  // 7 formas de los 8 (la URSS no pinta territorio) más la de Chile.
  assert.equal([...mapa.matchAll(/fill-primary\/35/g)].length, 8)

  const pagina = await render({ countries: [...countries, chile], weapons: [...weapons, fusilChileno] })
  assert.ok(pagina.includes('Países en el mapa: 9'))
  assert.ok(pagina.includes('title="Chile"'), 'Chile está en la fila de botones del celular')
  assert.ok(!pagina.includes('sin ubicación en el mapa'))

  assert.deepEqual(resolvePage('/mapa/cl'), { view: 'map', codigo: 'cl' })
  assert.equal(pageUrl({ view: 'map', codigo: codigoRuta(chile) }), '/mapa/cl')
  const expediente = await render({ countries: [...countries, chile], weapons: [...weapons, fusilChileno], codigo: 'cl' })
  const paneles = panelesDe(expediente)
  assert.match(expediente, /<h1 tabindex="-1"[^>]*>Chile<\/h1>/)
  assert.ok(expediente.includes('src="https://flagcdn.com/w320/cl.png"'))
  assert.deepEqual(pestanasDe(expediente).map(pestana => pestana.texto), ['País', 'Armas del país', 'Información'])
  assert.ok(paneles['panel-pais'].html.includes('Sin historia registrada'))
  assert.ok(paneles['panel-pais'].html.includes('América del Sur'))
  assert.ok(paneles['panel-pais'].html.includes('Sin registro del papel de este país en este conflicto.'))
  assert.ok(paneles['panel-armas'].html.includes('Armas de origen (1)'))
  assert.ok(paneles['panel-armas'].html.includes('Fusil de prueba chileno'))
  assert.ok(paneles['panel-armas'].html.includes('Conflictos donde se usaron (1)'))
  assert.ok(paneles['panel-informacion'].html.includes('Guerra del Golfo (1990–1991)'))
})

test('el aviso del código ISO distingue mapa, histórico y sin ubicación, y bloquea un código repetido', async () => {
  const chileAviso = avisoCodigoIso('cl', countries)
  assert.deepEqual(chileAviso, { tipo: 'mapa', nombre: 'Chile', bandera: 'https://flagcdn.com/w20/cl.png', texto: '✓ Se ubicará en el mapa: Chile' })
  assert.deepEqual(avisoCodigoIso('YU', countries), { tipo: 'historico', texto: 'Código histórico: se marcará en su capital' })
  for (const codigo of ['XX', 'MC', 'ABC']) {
    assert.deepEqual(avisoCodigoIso(codigo, countries), { tipo: 'sin', texto: 'Este código no está en el mapa: el país aparecerá en la lista sin ubicación' }, codigo)
  }
  assert.equal(avisoCodigoIso('', countries), null)
  const estadosUnidos = countries.find(pais => pais.codigo_iso === 'US')
  assert.equal(avisoCodigoIso('us', countries, 'otro-pais').tipo, 'repetido')
  assert.match(avisoCodigoIso('us', countries, 'otro-pais').texto, /ya lo usa Estados Unidos/)
  assert.equal(avisoCodigoIso('US', countries, estadosUnidos._id).tipo, 'mapa', 'editar el mismo país no es un código repetido')

  const { CountryForm } = await server.ssrLoadModule('/src/pages/AdminDashboard.jsx')
  const formulario = record => renderToStaticMarkup(createElement(CountryForm, { record, countries, busy: false, onSubmit: () => {}, onClose: () => {} }))
  const conChile = formulario({ codigo_iso: 'CL' })
  assert.ok(conChile.includes('✓ Se ubicará en el mapa: Chile'))
  assert.ok(conChile.includes('src="https://flagcdn.com/w20/cl.png"'))
  assert.ok(formulario({ codigo_iso: 'YU' }).includes('Código histórico: se marcará en su capital'))
  assert.ok(formulario({ codigo_iso: 'XX' }).includes('Este código no está en el mapa: el país aparecerá en la lista sin ubicación'))
  const enviar = html => html.match(/<button type="submit"[^>]*>/)[0]
  assert.ok(!enviar(conChile).includes('disabled=""'), 'los avisos no bloquean el guardado')
  const repetido = formulario({ _id: 'nuevo', codigo_iso: 'US' })
  assert.match(repetido, /role="alert"[^>]*>El código US ya lo usa Estados Unidos/)
  assert.ok(enviar(repetido).includes('disabled=""'), 'un código repetido no deja guardar')
  assert.ok(!enviar(formulario({ ...estadosUnidos })).includes('disabled=""'))
})

test('los pines de los 8 más Países Bajos, Italia, Chile, Argentina, China y Rusia no se tapan entre 320 y 1920 px', async () => {
  const { datos } = await geometria()
  const extra = [['NL', 'Países Bajos'], ['IT', 'Italia'], ['CL', 'Chile'], ['AR', 'Argentina'], ['CN', 'China'], ['RU', 'Rusia']].map(([codigo, nombre]) => paisNuevo(codigo, nombre))
  const paises = [...paisesDelMapa, ...extra]
  const sinLugar = new Map()
  for (let ancho = 320; ancho <= 1920; ancho += 5) {
    const escala = ancho / 960
    const puntos = paises.map(pais => {
      const ubicacion = ubicar(pais, datos)
      const [x, y] = datos.proyectar(ubicacion.coordenadas)
      return { id: pais._id, codigo: pais.codigo_iso, x: x * escala, y: y * escala, fijo: ubicacion.pin ?? null }
    })
    const desplazamientos = distribuirPines(puntos, { ancho, alto: datos.alto * escala })
    const colocados = []
    for (const punto of puntos) {
      const desplazamiento = desplazamientos.get(punto.id)
      if (punto.fijo) assert.deepEqual(desplazamiento, punto.fijo, `${ancho}px: ${punto.codigo} conserva su desplazamiento fijo`)
      if (!desplazamiento) { sinLugar.set(punto.codigo, [...(sinLugar.get(punto.codigo) ?? []), ancho]); continue }
      const centro = { codigo: punto.codigo, x: punto.x + desplazamiento[0], y: punto.y + desplazamiento[1] }
      assert.ok(centro.x - TAMANO_PIN / 2 >= 0 && centro.x + TAMANO_PIN / 2 <= ancho, `${ancho}px: ${punto.codigo} se sale`)
      for (const otro of colocados) {
        assert.ok(Math.max(Math.abs(centro.x - otro.x), Math.abs(centro.y - otro.y)) >= TAMANO_PIN, `${ancho}px: ${punto.codigo} tapa a ${otro.codigo}`)
      }
      colocados.push(centro)
    }
  }
  // Los 8 fijos siempre tienen pin; si un pin nuevo no cabe, su punto sigue siendo un botón y el país
  // está en la fila del celular.
  for (const codigo of Object.keys(FIJAS)) assert.ok(!sinLugar.has(codigo), codigo)
  const { MapaListo } = await server.ssrLoadModule('/src/components/WorldMap.jsx')
  const pagina = await render({ countries: paises })
  for (const [codigo, anchos] of sinLugar) {
    const pais = extra.find(item => item.codigo_iso === codigo)
    const html = renderToStaticMarkup(createElement(MapaListo, { datos, paises, onSeleccionar: () => {}, ancho: anchos[0] }))
    assert.match(html, new RegExp(`<button[^>]*aria-label="${pais.nombre}"[^>]*data-pin="punto"`), `${codigo} a ${anchos[0]}px`)
    assert.ok(pagina.includes(`title="${pais.nombre}"`), `${codigo} en la fila del celular`)
  }
})
