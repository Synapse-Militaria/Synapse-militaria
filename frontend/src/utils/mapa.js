// Datos y cálculos del mapa de armamento. Funciones puras sobre los registros ya normalizados por
// data/mockData.js (normalizeCountry, normalizeWeapon y normalizeConflict).
import { CODIGOS_ISO, CODIGOS_HISTORICOS, IDS_MAPA_110M } from './codigosIso.js'

// Capital de cada país del catálogo ([longitud, latitud]) y su código ISO 3166-1 numérico, que es el
// id de los países en world-atlas. La Unión Soviética no existe en los mapas actuales: se marca en
// Moscú con idNumerico null para no pintar como URSS el territorio de la Rusia actual.
// `pin` es el desplazamiento en píxeles de la bandera respecto de la capital. En Europa las capitales
// quedan a pocos píxeles: los pines se abren en dos filas (GB, BE, DE y SU arriba; FR e IL abajo) para
// que los botones de 44 × 44 px no se tapen en ningún ancho desde 320 px (lo comprueba mapa.test.js).
export const UBICACIONES = {
  US: { coordenadas: [-77.0369, 38.9072], idNumerico: '840', pin: [0, 48] }, // Washington D. C.
  SU: { coordenadas: [37.6173, 55.7558], idNumerico: null, pin: [86, -44] }, // Moscú
  DE: { coordenadas: [13.405, 52.52], idNumerico: '276', pin: [50, -48] }, // Berlín
  GB: { coordenadas: [-0.1276, 51.5072], idNumerico: '826', pin: [-48, -50] }, // Londres
  FR: { coordenadas: [2.3522, 48.8566], idNumerico: '250', pin: [-12, 48] }, // París
  BE: { coordenadas: [4.3517, 50.8503], idNumerico: '056', pin: [2, -50] }, // Bruselas
  JP: { coordenadas: [139.6917, 35.6895], idNumerico: '392', pin: [6, 48] }, // Tokio
  IL: { coordenadas: [35.2137, 31.7683], idNumerico: '376', pin: [26, 46] }, // Jerusalén (sede del gobierno)
}

// Tamaño del área táctil de cada pin, en píxeles.
export const TAMANO_PIN = 44

// Desplazamiento fijo del pin (los 8 de UBICACIONES) o null si se elige solo con distribuirPines.
export function desplazamientoPin(pais) {
  return ubicacionDe(pais)?.pin ?? null
}

// Desplazamientos que se prueban, en orden, para los pines sin `pin` fijo: arriba, abajo, a los lados,
// en abanico y luego más lejos. La línea une siempre el pin con su punto.
export const CANDIDATOS_PIN = [
  [0, -48], [0, 48], [52, 0], [-52, 0], [44, -44], [-44, -44], [44, 44], [-44, 44],
  [0, -96], [0, 96], [96, 0], [-96, 0], [88, -48], [-88, -48], [88, 48], [-88, 48],
  [48, -92], [-48, -92], [48, 92], [-48, 92],
]
// Espacio que los pines pueden ocupar fuera del mapa: arriba la página deja 54 px y abajo 12 px.
const MARGEN_SUPERIOR = 50
const MARGEN_INFERIOR = 10

// Elige el desplazamiento de cada pin para un mapa de `ancho` × `alto` px. `puntos` tiene la posición
// en px de cada punto (x, y) y su desplazamiento fijo, si lo tiene. Los fijos se respetan siempre; a los
// demás se les da el primer candidato que no tape a otro pin ni se salga, o null si no queda lugar
// (entonces se muestra solo el punto, que sigue siendo un botón).
export function distribuirPines(puntos, { ancho, alto }) {
  const resultado = new Map()
  const ocupados = []
  const cabe = (x, y) => x - TAMANO_PIN / 2 >= 0 && x + TAMANO_PIN / 2 <= ancho &&
    y - TAMANO_PIN / 2 >= -MARGEN_SUPERIOR && y + TAMANO_PIN / 2 <= alto + MARGEN_INFERIOR
  const libre = (x, y) => ocupados.every(([ox, oy]) => Math.max(Math.abs(ox - x), Math.abs(oy - y)) >= TAMANO_PIN)
  for (const punto of puntos.filter(item => item.fijo)) {
    resultado.set(punto.id, punto.fijo)
    ocupados.push([punto.x + punto.fijo[0], punto.y + punto.fijo[1]])
  }
  for (const punto of puntos.filter(item => !item.fijo).sort((a, b) => a.x - b.x || porNombre(a.id, b.id))) {
    const elegido = CANDIDATOS_PIN.find(([dx, dy]) => cabe(punto.x + dx, punto.y + dy) && libre(punto.x + dx, punto.y + dy)) ?? null
    resultado.set(punto.id, elegido)
    if (elegido) ocupados.push([punto.x + elegido[0], punto.y + elegido[1]])
  }
  return resultado
}

// Punto donde va el pin de un país con forma en world-atlas: el centroide de su polígono más grande
// (así Chile no queda fuera de su territorio continental ni Francia en la Guayana). Si el centroide cae
// fuera del polígono, usa el punto interior más cercano de una grilla. Recibe las funciones de d3-geo
// para que este archivo no las importe y el bundle principal no crezca.
export function centroidePrincipal(forma, { geoArea, geoCentroid, geoContains, geoBounds }) {
  const geometria = forma?.geometry
  const poligonos = geometria?.type === 'MultiPolygon' ? geometria.coordinates.map(coordinates => ({ type: 'Polygon', coordinates }))
    : geometria?.type === 'Polygon' ? [geometria] : []
  if (!poligonos.length) return null
  const mayor = poligonos.reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a))
  const centro = geoCentroid(mayor)
  if (geoContains(mayor, centro)) return centro
  const [[oeste, sur], [esteOriginal, norte]] = geoBounds(mayor)
  const este = esteOriginal < oeste ? esteOriginal + 360 : esteOriginal
  let mejor = null
  for (let i = 1; i < 40; i += 1) {
    for (let j = 1; j < 40; j += 1) {
      const longitud = oeste + ((este - oeste) * i) / 40
      const punto = [longitud > 180 ? longitud - 360 : longitud, sur + ((norte - sur) * j) / 40]
      if (!geoContains(mayor, punto)) continue
      const distancia = (punto[0] - centro[0]) ** 2 + (punto[1] - centro[1]) ** 2
      if (!mejor || distancia < mejor.distancia) mejor = { punto, distancia }
    }
  }
  return mejor?.punto ?? centro
}

const NOMBRES_CORTOS = { US: 'EE. UU.', SU: 'URSS', GB: 'R. Unido' }

// Nombre corto para la fila de botones del celular; si no hay uno, el nombre completo.
export function nombreCorto(pais) {
  return NOMBRES_CORTOS[codigoDe(pais)] ?? pais?.nombre ?? ''
}

// Texto del pin cuando no hay bandera (o no carga): "URSS" para la Unión Soviética y el código en los demás.
export function etiquetaPin(pais) {
  const codigo = codigoDe(pais)
  if (codigo === 'SU') return 'URSS'
  return codigo || String(pais?.nombre ?? '').slice(0, 3).toLocaleUpperCase('es')
}

// Segmento de la ruta /mapa/<codigo>: el código ISO en minúsculas o, si no tiene, su id.
export function codigoRuta(pais) {
  const codigo = codigoDe(pais)
  return codigo ? codigo.toLowerCase() : idDe(pais)
}

export function paisPorCodigo(paises = [], codigo) {
  const buscado = String(codigo ?? '').trim().toLowerCase()
  if (!buscado) return null
  return paises.find(pais => codigoRuta(pais) === buscado) ?? null
}

// "48.86°N 2.35°E" para el lector de coordenadas del mapa (O = oeste).
export function formatearCoordenadas(coordenadas) {
  const [longitud, latitud] = coordenadas ?? []
  if (!Number.isFinite(longitud) || !Number.isFinite(latitud) || Math.abs(latitud) > 90 || Math.abs(longitud) > 180) return null
  return `${Math.abs(latitud).toFixed(2)}°${latitud >= 0 ? 'N' : 'S'} ${Math.abs(longitud).toFixed(2)}°${longitud >= 0 ? 'E' : 'O'}`
}

// --- Animación de carga al abrir un expediente (solo ambientación: no muestra datos) ---

export const DURACION_CARGA = 1500
// Tramo de tiempo (ms) en que se escribe cada línea.
const TRAMOS_CARGA = [[0, 450], [450, 1050], [1050, 1350]]

export function lineasCarga(nombre) {
  return ['ESTABLECIENDO ENLACE SEGURO…', `DESCIFRANDO EXPEDIENTE: ${String(nombre ?? '').toLocaleUpperCase('es')}…`, 'ACCESO CONCEDIDO']
}

// Lo que se ve a los `ms` milisegundos: el texto escrito de cada línea, la línea activa y el progreso.
export function estadoCarga(ms, nombre) {
  const transcurrido = Math.max(0, Number(ms) || 0)
  const lineas = lineasCarga(nombre).map((texto, indice) => {
    const [desde, hasta] = TRAMOS_CARGA[indice]
    const avance = Math.min(1, Math.max(0, (transcurrido - desde) / (hasta - desde)))
    return texto.slice(0, Math.round(texto.length * avance))
  })
  const activa = TRAMOS_CARGA.findIndex(([, hasta]) => transcurrido < hasta)
  return {
    lineas,
    activa: activa === -1 ? lineas.length - 1 : activa,
    progreso: Math.min(1, transcurrido / DURACION_CARGA),
    terminado: transcurrido >= DURACION_CARGA,
  }
}

// Teclas que saltan la animación (además del clic).
export function saltaCarga(tecla) {
  return tecla === 'Enter' || tecla === 'Escape'
}

// Códigos ISO de 2 letras retirados: no tienen una bandera actual que mostrar.
const CODIGOS_RETIRADOS = new Set(['SU', 'YU', 'CS', 'DD', 'ZR', 'BU', 'TP', 'AN'])

const codigoDe = pais => String(pais?.codigo_iso ?? '').trim().toUpperCase()
const idDe = registro => String(registro?._id ?? registro?.id ?? '')
const porNombre = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'es')

// Dónde va un país en el mapa, o null si no tiene ubicación (aparece en la lista sin ubicación).
// - Los 8 de UBICACIONES: su capital, su forma y su desplazamiento fijo.
// - Códigos históricos (SU, YU, CS, DD): su capital, sin pintar territorio.
// - Cualquier otro código ISO con forma en countries-110m: su forma y el centroide de su polígono más
//   grande. Ese punto se conoce cuando la geometría está cargada (`geometria.centroides`); antes,
//   `coordenadas` es null pero el país ya cuenta como ubicado.
export function ubicacionDe(pais, geometria) {
  const codigo = codigoDe(pais)
  if (UBICACIONES[codigo]) return UBICACIONES[codigo]
  const historico = CODIGOS_HISTORICOS[codigo]
  if (historico) return { coordenadas: historico.coordenadas, idNumerico: null, pin: null, historico: true }
  const numerico = CODIGOS_ISO[codigo]?.numerico
  if (!numerico || !IDS_MAPA_110M.has(numerico)) return null
  return { coordenadas: geometria?.centroides?.get(numerico) ?? null, idNumerico: numerico, pin: null }
}

// Aviso del formulario de países según el código ISO escrito: si va al mapa, si es histórico, si no
// está en el mapa o si ya lo usa otro país del catálogo (en ese caso no se puede guardar, porque
// /mapa/<codigo> abriría el país equivocado).
export function avisoCodigoIso(codigo, paises = [], idActual = '') {
  const valor = String(codigo ?? '').trim().toUpperCase()
  if (!valor) return null
  const repetido = paises.find(pais => codigoDe(pais) === valor && idDe(pais) !== String(idActual ?? ''))
  if (repetido) {
    return { tipo: 'repetido', texto: `El código ${valor} ya lo usa ${repetido.nombre}. Cada país necesita un código distinto, porque /mapa/${valor.toLowerCase()} abriría ese país.` }
  }
  if (CODIGOS_HISTORICOS[valor]) return { tipo: 'historico', texto: 'Código histórico: se marcará en su capital' }
  if (ubicacionDe({ codigo_iso: valor })) {
    const nombre = CODIGOS_ISO[valor]?.nombre ?? valor
    return { tipo: 'mapa', nombre, bandera: urlBandera({ codigo_iso: valor }, 20), texto: `✓ Se ubicará en el mapa: ${nombre}` }
  }
  return { tipo: 'sin', texto: 'Este código no está en el mapa: el país aparecerá en la lista sin ubicación' }
}

// Las armas cuyo país de origen es `pais`, de la más antigua a la más reciente (sin año al final).
export function armasDePais(pais, armas = []) {
  const id = idDe(pais)
  if (!id) return []
  const anio = ({ anio_creacion: valor }) => (valor === null || valor === undefined || valor === '' || !Number.isFinite(Number(valor)) ? Infinity : Number(valor))
  return armas
    .filter(arma => String(arma.pais_origen?.id_pais ?? '') === id)
    .sort((a, b) => anio(a) - anio(b) || porNombre(a.nombre, b.nombre))
}

function tiempo(fecha) {
  const valor = Date.parse(fecha ?? '')
  return Number.isNaN(valor) ? Infinity : valor
}

// Conflictos distintos donde participó al menos un arma del país, ordenados por fecha de inicio,
// con la cantidad de armas del país que participaron en cada uno. Si un evento apunta a un conflicto
// que no está en la lista, se usan los datos guardados en el propio evento.
export function conflictosDePais(pais, armas = [], conflictos = []) {
  const resultado = new Map()
  for (const arma of armasDePais(pais, armas)) {
    const vistos = new Set()
    for (const evento of arma.eventos ?? []) {
      const id = String(evento.id_evento ?? '')
      if (!id || vistos.has(id)) continue
      vistos.add(id)
      if (!resultado.has(id)) {
        const conflicto = conflictos.find(item => idDe(item) === id) ?? {
          _id: id, id, nombre_conflicto: evento.nombre_conflicto ?? '', fecha_inicio: evento.fecha_inicio ?? null, fecha_fin: evento.fecha_fin ?? null,
        }
        resultado.set(id, { conflicto, cantidadArmas: 0 })
      }
      resultado.get(id).cantidadArmas += 1
    }
  }
  return [...resultado.values()].sort((a, b) => tiempo(a.conflicto.fecha_inicio) - tiempo(b.conflicto.fecha_inicio) || porNombre(a.conflicto.nombre_conflicto, b.conflicto.nombre_conflicto))
}

// Años del conflicto para mostrar: "1939–1945", "1950" o "desde 1955".
export function aniosConflicto(conflicto) {
  const anio = fecha => {
    const valor = Number(String(fecha ?? '').slice(0, 4))
    return fecha && Number.isFinite(valor) ? valor : null
  }
  const inicio = anio(conflicto?.fecha_inicio)
  const fin = anio(conflicto?.fecha_fin)
  if (inicio && fin) return inicio === fin ? String(inicio) : `${inicio}–${fin}`
  if (inicio) return `desde ${inicio}`
  return fin ? `hasta ${fin}` : 'Sin fechas registradas'
}

// Anchos que ofrece flagcdn.com.
const ANCHOS_BANDERA = [20, 40, 80, 160, 320, 640, 1280]

// Bandera actual desde flagcdn.com. Los países que ya no existen (como la URSS) no tienen una.
export function urlBandera(pais, ancho = 80) {
  const codigo = codigoDe(pais)
  if (!/^[A-Z]{2}$/.test(codigo) || CODIGOS_RETIRADOS.has(codigo) || pais?.existe_actualmente === false) return null
  return `https://flagcdn.com/w${ANCHOS_BANDERA.includes(ancho) ? ancho : 80}/${codigo.toLowerCase()}.png`
}

// --- Expediente del país: pestañas País | Armas del país | Información ---

export const PESTANAS_EXPEDIENTE = [
  { id: 'pais', etiqueta: 'País' },
  { id: 'armas', etiqueta: 'Armas del país' },
  { id: 'informacion', etiqueta: 'Información' },
]

// Índice de la pestaña a la que lleva una tecla (flechas con vuelta al otro extremo, Inicio y Fin) o null.
export function siguientePestana(indice, tecla, total = PESTANAS_EXPEDIENTE.length) {
  if (tecla === 'ArrowRight') return (indice + 1) % total
  if (tecla === 'ArrowLeft') return (indice - 1 + total) % total
  if (tecla === 'Home') return 0
  if (tecla === 'End') return total - 1
  return null
}

const anioDe = fecha => {
  const valor = Number(String(fecha ?? '').slice(0, 4))
  return fecha && Number.isFinite(valor) ? valor : null
}

// Cada conflicto donde se usaron armas del país, con su papel registrado o null. También incluye los
// papeles de conflictos del catálogo donde no se usaron sus armas. Ordenados por fecha de inicio.
export function papelesDePais(pais, armas = [], conflictos = []) {
  const papeles = new Map((pais?.papel_conflictos ?? []).map(item => [String(item.id_evento), item.papel]))
  const usados = conflictosDePais(pais, armas, conflictos).map(({ conflicto }) => conflicto)
  const vistos = new Set(usados.map(conflicto => idDe(conflicto)))
  const extra = conflictos.filter(conflicto => papeles.has(idDe(conflicto)) && !vistos.has(idDe(conflicto)))
  return [...usados, ...extra]
    .map(conflicto => ({ conflicto, papel: papeles.get(idDe(conflicto)) || null }))
    .sort((a, b) => tiempo(a.conflicto.fecha_inicio) - tiempo(b.conflicto.fecha_inicio) || porNombre(a.conflicto.nombre_conflicto, b.conflicto.nombre_conflicto))
}

// Fuentes del país; solo los enlaces http(s) se muestran como enlace.
export function fuentesDePais(pais) {
  return (pais?.fuentes ?? [])
    .filter(fuente => String(fuente?.titulo ?? '').trim())
    .map(fuente => ({ titulo: String(fuente.titulo).trim(), url: /^https?:\/\/\S+$/i.test(String(fuente.url ?? '')) ? fuente.url : null }))
}

// Datos de la pestaña Información, calculados a partir del catálogo (armas y conflictos).
export function resumenPais(pais, armas = [], conflictos = []) {
  const propias = armasDePais(pais, armas)
  const usados = conflictosDePais(pais, armas, conflictos)
  const conAnio = propias.filter(arma => Number.isFinite(Number(arma.anio_creacion)) && arma.anio_creacion !== null && arma.anio_creacion !== '')

  // Última guerra: el año de fin más reciente (o el de inicio si no terminó); a igual año, la que empezó después.
  const ultima = usados
    .map(({ conflicto }) => ({ conflicto, fin: anioDe(conflicto.fecha_fin) ?? anioDe(conflicto.fecha_inicio), inicio: tiempo(conflicto.fecha_inicio) }))
    .filter(item => item.fin !== null)
    .sort((a, b) => b.fin - a.fin || b.inicio - a.inicio)[0]?.conflicto ?? null

  const tipos = new Map()
  for (const arma of propias) {
    const tipo = arma.tipo_arma || 'Sin tipo'
    tipos.set(tipo, (tipos.get(tipo) ?? 0) + 1)
  }

  let masConflictos = null
  for (const arma of propias) {
    const cantidad = new Set((arma.eventos ?? []).map(evento => String(evento.id_evento ?? '')).filter(Boolean)).size
    if (cantidad && (!masConflictos || cantidad > masConflictos.cantidad)) masConflictos = { arma, cantidad }
  }

  const anios = [
    ...conAnio.map(arma => Number(arma.anio_creacion)),
    ...usados.flatMap(({ conflicto }) => [anioDe(conflicto.fecha_inicio), anioDe(conflicto.fecha_fin)]),
  ].filter(anio => anio !== null)

  return {
    totalArmas: propias.length,
    totalConflictos: usados.length,
    ultimaGuerra: ultima,
    primeraGuerra: usados.find(({ conflicto }) => anioDe(conflicto.fecha_inicio) !== null)?.conflicto ?? null,
    armaMasAntigua: conAnio[0] ?? null,
    armaMasReciente: conAnio.at(-1) ?? null,
    armasPorTipo: [...tipos].map(([tipo, cantidad]) => ({ tipo, cantidad })).sort((a, b) => b.cantidad - a.cantidad || porNombre(a.tipo, b.tipo)),
    armaMasConflictos: masConflictos,
    periodo: anios.length ? { desde: Math.min(...anios), hasta: Math.max(...anios) } : null,
  }
}

// --- Geometría del mapa ---

export const ANCHO_MAPA = 960
// La Antártida (id 010) no tiene países del catálogo; sin ella el mapa aprovecha mejor el espacio.
const ANTARTIDA = '010'
const ANCHO = ANCHO_MAPA

// Proyección, formas y centroides a partir de world-atlas. Función pura: la usan la carga diferida y las
// pruebas. `d3` es el módulo d3-geo y `topojson` el de topojson-client.
export function construirGeometria(d3, { feature }, atlas) {
  const paises = feature(atlas, atlas.objects.countries).features.filter(forma => String(forma.id) !== ANTARTIDA)
  const coleccion = { type: 'FeatureCollection', features: paises }
  const proyeccion = d3.geoNaturalEarth1().fitWidth(ANCHO, coleccion)
  const camino = d3.geoPath(proyeccion)
  // Punto del pin de cada país con forma (centroide de su polígono más grande), por id numérico ISO.
  const centroides = new Map()
  for (const forma of paises) {
    if (forma.id === undefined) continue
    const centro = centroidePrincipal(forma, d3)
    if (centro) centroides.set(String(forma.id), centro)
  }
  return {
    alto: Math.ceil(camino.bounds(coleccion)[1][1]),
    proyectar: coordenadas => proyeccion(coordenadas),
    invertir: punto => proyeccion.invert(punto),
    formas: paises.map(forma => ({ id: String(forma.id ?? ''), d: camino(forma) })),
    centroides,
  }
}

