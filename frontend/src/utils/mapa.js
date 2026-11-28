// Datos y cálculos del mapa de armamento. Funciones puras sobre los registros ya normalizados por
// data/mockData.js (normalizeCountry, normalizeWeapon y normalizeConflict).

// Capital de cada país del catálogo ([longitud, latitud]) y su código ISO 3166-1 numérico, que es el
// id de los países en world-atlas. La Unión Soviética no existe en los mapas actuales: se marca en
// Moscú con idNumerico null para no pintar como URSS el territorio de la Rusia actual.
export const UBICACIONES = {
  US: { coordenadas: [-77.0369, 38.9072], idNumerico: '840' }, // Washington D. C.
  SU: { coordenadas: [37.6173, 55.7558], idNumerico: null }, // Moscú
  DE: { coordenadas: [13.405, 52.52], idNumerico: '276' }, // Berlín
  GB: { coordenadas: [-0.1276, 51.5072], idNumerico: '826' }, // Londres
  FR: { coordenadas: [2.3522, 48.8566], idNumerico: '250' }, // París
  BE: { coordenadas: [4.3517, 50.8503], idNumerico: '056' }, // Bruselas
  JP: { coordenadas: [139.6917, 35.6895], idNumerico: '392' }, // Tokio
  IL: { coordenadas: [35.2137, 31.7683], idNumerico: '376' }, // Jerusalén (sede del gobierno)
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

// Bandera actual desde flagcdn.com. Los países que ya no existen (como la URSS) no tienen una.
export function urlBandera(pais) {
  const codigo = codigoDe(pais)
  if (!/^[A-Z]{2}$/.test(codigo) || CODIGOS_RETIRADOS.has(codigo) || pais?.existe_actualmente === false) return null
  return `https://flagcdn.com/w80/${codigo.toLowerCase()}.png`
}
