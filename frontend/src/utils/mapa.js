// Datos y cálculos del mapa de armamento. Funciones puras sobre los registros ya normalizados por
// data/mockData.js (normalizeCountry, normalizeWeapon y normalizeConflict).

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
// Desplazamiento de un país sin `pin` propio: la bandera queda justo encima de la capital.
const PIN_POR_DEFECTO = [0, -48]

export function desplazamientoPin(pais) {
  return ubicacionDe(pais)?.pin ?? PIN_POR_DEFECTO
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

export function ubicacionDe(pais) {
  return UBICACIONES[codigoDe(pais)] ?? null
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
