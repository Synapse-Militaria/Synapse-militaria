import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  UBICACIONES, TAMANO_PIN, ubicacionDe, armasDePais, conflictosDePais, aniosConflicto, urlBandera, etiquetaPin, nombreCorto,
  codigoRuta, paisPorCodigo, formatearCoordenadas, lineasCarga, estadoCarga, saltaCarga, DURACION_CARGA,
} from '../src/utils/mapa.js'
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
  const { default: WorldMapPage } = await serverHooks.ssrLoadModule('/src/pages/WorldMapPage.jsx')
  const hooks = simularHooks()
  const destinos = []
  const unionSovietica = countries.find(pais => pais.codigo_iso === 'SU')
  const pagina = hooks.render(() => WorldMapPage({ weapons, countries, conflicts, navigate: destino => destinos.push(destino), codigo: 'su', mode: 'demo' }))
  const expediente = pagina.type(pagina.props)
  for (const boton of buscarTodos(expediente, nodo => nodo.type === 'button')) boton.props.onClick()
  const [primero, ...resto] = destinos
  assert.deepEqual(primero, { view: 'map' })
  const armas = armasDePais(unionSovietica, weapons)
  const usados = conflictosDePais(unionSovietica, weapons, conflicts)
  assert.deepEqual(resto, [
    ...armas.map(arma => ({ view: 'weapon', id: arma.id })),
    ...usados.map(({ conflicto }) => ({ view: 'encyclopedia', conflict: conflicto._id })),
  ])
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
