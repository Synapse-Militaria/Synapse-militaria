export const MS_POR_DIA = 86_400_000

const FORMATO_CORTO_UTC = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

const FORMATO_LARGO_UTC = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

const MESES_CORTOS_NORMALIZADOS = {
  sept: 'sep',
}

const PALABRAS_OMITIDAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'por', 'para'])

export function obtenerHoyUtc() {
  const ahora = new Date()
  return new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate()))
}

export function parsearFechaUtc(valor) {
  const crudo = valor && typeof valor === 'object' && '$date' in valor ? valor.$date : valor
  if (!crudo) return null
  if (crudo instanceof Date) {
    if (Number.isNaN(crudo.getTime())) return null
    return new Date(Date.UTC(crudo.getUTCFullYear(), crudo.getUTCMonth(), crudo.getUTCDate()))
  }
  if (typeof crudo !== 'string') return null
  const texto = crudo.trim()
  if (!texto) return null

  const coincidencia = texto.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/)
  if (coincidencia) {
    const anio = Number(coincidencia[1])
    const mes = Number(coincidencia[2])
    const dia = Number(coincidencia[3])
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null
    const fecha = new Date(Date.UTC(anio, mes - 1, dia))
    if (
      fecha.getUTCFullYear() !== anio ||
      fecha.getUTCMonth() !== mes - 1 ||
      fecha.getUTCDate() !== dia
    ) {
      return null
    }
    return fecha
  }
  return null
}

export function formatearFechaCortaUtc(valor) {
  const fecha = parsearFechaUtc(valor)
  if (!fecha) return 'Sin fecha registrada'
  const partes = FORMATO_CORTO_UTC.formatToParts(fecha)
  const dia = partes.find(parte => parte.type === 'day')?.value ?? String(fecha.getUTCDate())
  const mesCrudo = (partes.find(parte => parte.type === 'month')?.value ?? '')
    .toLowerCase()
    .replace(/\.$/, '')
  const mes = MESES_CORTOS_NORMALIZADOS[mesCrudo] ?? mesCrudo
  const anio = partes.find(parte => parte.type === 'year')?.value ?? String(fecha.getUTCFullYear())
  return `${dia} ${mes} ${anio}`
}

export function formatearFechaLargaUtc(valor) {
  const fecha = parsearFechaUtc(valor)
  if (!fecha) return 'Sin fecha registrada'
  return FORMATO_LARGO_UTC.format(fecha)
}

export function esConflictoEnCurso(conflicto) {
  if (!conflicto) return false
  if (conflicto.conflicto_finalizado === false) return true
  return !parsearFechaUtc(conflicto.fecha_fin)
}

function sumarMesesUtc(fechaBase, totalMeses) {
  const anioBase = fechaBase.getUTCFullYear()
  const mesBase = fechaBase.getUTCMonth()
  const diaBase = fechaBase.getUTCDate()
  const sumaMeses = mesBase + totalMeses
  const anioDestino = anioBase + Math.floor(sumaMeses / 12)
  const mesDestino = ((sumaMeses % 12) + 12) % 12
  const ultimoDiaMes = new Date(Date.UTC(anioDestino, mesDestino + 1, 0)).getUTCDate()
  return new Date(Date.UTC(anioDestino, mesDestino, Math.min(diaBase, ultimoDiaMes)))
}

export function formatearPartesDuracion(anios, meses, dias) {
  const partes = []
  if (anios > 0) partes.push(anios === 1 ? '1 año' : `${anios} años`)
  if (meses > 0) partes.push(meses === 1 ? '1 mes' : `${meses} meses`)
  if (dias > 0) partes.push(dias === 1 ? '1 día' : `${dias} días`)
  if (partes.length === 0) return '0 días'
  if (partes.length === 1) return partes[0]
  if (partes.length === 2) return `${partes[0]} y ${partes[1]}`
  return `${partes[0]}, ${partes[1]} y ${partes[2]}`
}

export function calcularDuracion(fechaInicio, fechaFin, { enCurso = false, hoy = obtenerHoyUtc() } = {}) {
  const inicio = parsearFechaUtc(fechaInicio)
  const curso = Boolean(enCurso || !parsearFechaUtc(fechaFin))
  const fin = curso ? parsearFechaUtc(hoy) : parsearFechaUtc(fechaFin)
  if (!inicio || !fin || fin.getTime() < inicio.getTime()) {
    return {
      anios: 0,
      meses: 0,
      dias: 0,
      totalDias: 0,
      texto: '0 días',
      textoDias: '0 días',
      enCurso: curso,
    }
  }

  let mesesTotales =
    (fin.getUTCFullYear() - inicio.getUTCFullYear()) * 12 +
    (fin.getUTCMonth() - inicio.getUTCMonth())

  if (sumarMesesUtc(inicio, mesesTotales).getTime() > fin.getTime()) {
    mesesTotales -= 1
  }

  const ancla = sumarMesesUtc(inicio, mesesTotales)
  const anios = Math.floor(mesesTotales / 12)
  const meses = mesesTotales % 12
  const dias = Math.round((fin.getTime() - ancla.getTime()) / MS_POR_DIA)
  const totalDias = Math.round((fin.getTime() - inicio.getTime()) / MS_POR_DIA)

  return {
    anios,
    meses,
    dias,
    totalDias,
    texto: formatearPartesDuracion(anios, meses, dias),
    textoDias: totalDias === 1 ? '1 día' : `${totalDias} días`,
    enCurso: curso,
  }
}

export function inicialesConflicto(nombre = '') {
  const palabras = String(nombre || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!palabras.length) return 'CF'
  const principales = palabras.filter(palabra => !PALABRAS_OMITIDAS.has(palabra.toLowerCase()))
  const base = principales.length ? principales : palabras
  return base
    .slice(0, 2)
    .map(palabra => palabra[0].toUpperCase())
    .join('')
}

function normalizarItemCronologia(conflicto, indice, hoyUtc) {
  const id = String(conflicto?._id ?? conflicto?.id ?? `conflicto-${indice}`)
  const nombre = String(conflicto?.nombre_conflicto ?? conflicto?.name ?? 'Conflicto sin nombre').trim() || 'Conflicto sin nombre'
  const inicioDate = parsearFechaUtc(conflicto?.fecha_inicio)
  if (!inicioDate) {
    return { valido: false, registro: { ...conflicto, id, _id: id, nombre } }
  }

  const enCurso = esConflictoEnCurso(conflicto)
  const finPropio = parsearFechaUtc(conflicto?.fecha_fin)
  const finEfectivoDate = enCurso ? hoyUtc : finPropio

  if (!finEfectivoDate || finEfectivoDate.getTime() < inicioDate.getTime()) {
    return { valido: false, registro: { ...conflicto, id, _id: id, nombre } }
  }

  const duracion = calcularDuracion(inicioDate, enCurso ? null : finEfectivoDate, { enCurso, hoy: hoyUtc })

  return {
    valido: true,
    registro: {
      ...conflicto,
      id,
      _id: id,
      nombre,
      imagen: conflicto?.imagen ?? conflicto?.image ?? '',
      teatro: conflicto?.teatro_operaciones ?? conflicto?.theater ?? '',
      facciones: Array.isArray(conflicto?.facciones) ? conflicto.facciones : (Array.isArray(conflicto?.factions) ? conflicto.factions : []),
      armasIds: Array.isArray(conflicto?.armas_involucradas) ? conflicto.armas_involucradas.map(String) : [],
      descripcion: conflicto?.descripcion ?? conflicto?.description ?? '',
      inicioDate,
      finEfectivoDate,
      inicioMs: inicioDate.getTime(),
      finMs: finEfectivoDate.getTime(),
      anioInicio: inicioDate.getUTCFullYear(),
      anioFinEfectivo: finEfectivoDate.getUTCFullYear(),
      inicioCorto: formatearFechaCortaUtc(inicioDate),
      finCorto: enCurso ? 'En curso' : formatearFechaCortaUtc(finEfectivoDate),
      inicioLargo: formatearFechaLargaUtc(inicioDate),
      finLargo: enCurso ? `En curso (hasta ${formatearFechaLargaUtc(finEfectivoDate)})` : formatearFechaLargaUtc(finEfectivoDate),
      enCurso,
      duracion,
      iniciales: inicialesConflicto(nombre),
    },
  }
}

export function clasificarConflictos(conflictos = [], { hoy = obtenerHoyUtc() } = {}) {
  const hoyUtc = parsearFechaUtc(hoy) || obtenerHoyUtc()
  const conFecha = []
  const sinFecha = []

  conflictos.forEach((conflicto, indice) => {
    const resultado = normalizarItemCronologia(conflicto, indice, hoyUtc)
    if (resultado.valido) conFecha.push(resultado.registro)
    else sinFecha.push(resultado.registro)
  })

  conFecha.sort((a, b) => a.inicioMs - b.inicioMs || a.finMs - b.finMs || a.nombre.localeCompare(b.nombre, 'es'))
  return { conFecha, sinFecha }
}

export function asignarCarriles(conflictos = [], { hoy = obtenerHoyUtc() } = {}) {
  const { conFecha, sinFecha } = clasificarConflictos(conflictos, { hoy })
  const ultimoFinPorCarril = []
  const carriles = []

  const items = conFecha.map(item => {
    let carril = ultimoFinPorCarril.findIndex(ultimoFin => ultimoFin < item.inicioMs)
    if (carril === -1) {
      carril = ultimoFinPorCarril.length
      ultimoFinPorCarril.push(item.finMs)
      carriles.push([])
    } else {
      ultimoFinPorCarril[carril] = item.finMs
    }
    const asignado = { ...item, carril }
    carriles[carril].push(asignado)
    return asignado
  })

  return {
    items,
    carriles,
    totalCarriles: carriles.length,
    sinFecha,
  }
}

export function construirSecuenciaEventos(conflictos = [], { hoy = obtenerHoyUtc() } = {}) {
  const { conFecha } = clasificarConflictos(conflictos, { hoy })
  const eventos = []

  for (const item of conFecha) {
    eventos.push({
      id: `${item.id}-inicio`,
      conflictoId: item.id,
      tipo: 'inicio',
      nombre: item.nombre,
      etiqueta: `Inicio ${item.nombre}`,
      fechaDate: item.inicioDate,
      fechaMs: item.inicioMs,
      fechaCorta: item.inicioCorto,
      fechaLarga: item.inicioLargo,
    })

    if (!item.enCurso) {
      eventos.push({
        id: `${item.id}-fin`,
        conflictoId: item.id,
        tipo: 'fin',
        nombre: item.nombre,
        etiqueta: `Fin ${item.nombre}`,
        fechaDate: item.finEfectivoDate,
        fechaMs: item.finMs,
        fechaCorta: item.finCorto,
        fechaLarga: formatearFechaLargaUtc(item.finEfectivoDate),
        duracionTexto: item.duracion.texto,
      })
    }
  }

  eventos.sort((a, b) => {
    if (a.fechaMs !== b.fechaMs) return a.fechaMs - b.fechaMs
    const ordenTipoA = a.tipo === 'fin' ? 0 : 1
    const ordenTipoB = b.tipo === 'fin' ? 0 : 1
    if (ordenTipoA !== ordenTipoB) return ordenTipoA - ordenTipoB
    return a.nombre.localeCompare(b.nombre, 'es')
  })

  return eventos
}

export function conflictosActivosEn(conflictos = [], fechaOAnio, { hoy = obtenerHoyUtc() } = {}) {
  if (fechaOAnio === null || fechaOAnio === undefined || fechaOAnio === '') return []
  const { conFecha } = clasificarConflictos(conflictos, { hoy })

  const esAnioEntero =
    (typeof fechaOAnio === 'number' && Number.isFinite(fechaOAnio)) ||
    (typeof fechaOAnio === 'string' && /^\d{4}$/.test(fechaOAnio.trim()))

  if (esAnioEntero) {
    const anio = Math.trunc(Number(fechaOAnio))
    const inicioAnioMs = Date.UTC(anio, 0, 1)
    const finAnioMs = Date.UTC(anio, 11, 31)
    return conFecha.filter(item => item.inicioMs <= finAnioMs && item.finMs >= inicioAnioMs)
  }

  const fecha = parsearFechaUtc(fechaOAnio)
  if (!fecha) return []
  const instanteMs = fecha.getTime()
  return conFecha.filter(item => item.inicioMs <= instanteMs && item.finMs >= instanteMs)
}

export function calcularEscala(conflictos = [], { hoy = obtenerHoyUtc() } = {}) {
  const { conFecha } = clasificarConflictos(conflictos, { hoy })
  if (!conFecha.length) {
    const anioActual = (parsearFechaUtc(hoy) || obtenerHoyUtc()).getUTCFullYear()
    const anioInicio = Math.floor(anioActual / 10) * 10
    const anioFin = anioInicio + 10
    const inicioMs = Date.UTC(anioInicio, 0, 1)
    const finMs = Date.UTC(anioFin, 0, 1)
    return {
      anioMinimo: anioActual,
      anioMaximo: anioActual,
      anioInicio,
      anioFin,
      inicioMs,
      finMs,
      decadas: [
        { anio: anioInicio, fechaMs: inicioMs, porcentaje: 0 },
        { anio: anioFin, fechaMs: finMs, porcentaje: 100 },
      ],
    }
  }

  const anioMinimo = Math.min(...conFecha.map(item => item.anioInicio))
  const anioMaximo = Math.max(...conFecha.map(item => item.anioFinEfectivo))
  const maxFinMs = Math.max(...conFecha.map(item => item.finMs))

  const anioInicio = Math.floor(anioMinimo / 10) * 10
  let anioFin = Math.ceil(anioMaximo / 10) * 10
  if (maxFinMs > Date.UTC(anioFin, 0, 1)) anioFin += 10
  if (anioFin <= anioInicio) anioFin = anioInicio + 10

  const inicioMs = Date.UTC(anioInicio, 0, 1)
  const finMs = Date.UTC(anioFin, 0, 1)
  const decadas = []
  for (let anio = anioInicio; anio <= anioFin; anio += 10) {
    const fechaMs = Date.UTC(anio, 0, 1)
    const porcentaje = ((fechaMs - inicioMs) / (finMs - inicioMs)) * 100
    decadas.push({ anio, fechaMs, porcentaje })
  }

  return {
    anioMinimo,
    anioMaximo,
    anioInicio,
    anioFin,
    inicioMs,
    finMs,
    decadas,
  }
}

export function fechaAPorcentaje(fecha, escala) {
  if (!escala || escala.finMs <= escala.inicioMs) return 0
  const ms = typeof fecha === 'number' ? fecha : parsearFechaUtc(fecha)?.getTime()
  if (ms === undefined || ms === null || Number.isNaN(ms)) return 0
  const bruto = ((ms - escala.inicioMs) / (escala.finMs - escala.inicioMs)) * 100
  return Math.min(100, Math.max(0, bruto))
}

export function calcularSuperposiciones(item, todosLosItems = []) {
  if (!item) return []
  const coincidencias = []
  for (const otro of todosLosItems) {
    if (otro.id === item.id) continue
    if (item.inicioMs <= otro.finMs && otro.inicioMs <= item.finMs) {
      const inicioComunMs = Math.max(item.inicioMs, otro.inicioMs)
      const finComunMs = Math.min(item.finMs, otro.finMs)
      const dias = Math.max(1, Math.round((finComunMs - inicioComunMs) / MS_POR_DIA))
      coincidencias.push({
        id: otro.id,
        nombre: otro.nombre,
        dias,
        textoDias: dias === 1 ? '1 día' : `${dias} días`,
        inicioComunCorto: formatearFechaCortaUtc(new Date(inicioComunMs)),
        finComunCorto: formatearFechaCortaUtc(new Date(finComunMs)),
      })
    }
  }
  coincidencias.sort((a, b) => b.dias - a.dias || a.nombre.localeCompare(b.nombre, 'es'))
  return coincidencias
}

export function prepararCronologia(conflictos = [], { hoy = obtenerHoyUtc() } = {}) {
  const { items: baseItems, sinFecha, totalCarriles } = asignarCarriles(conflictos, { hoy })
  const escala = calcularEscala(conflictos, { hoy })
  const secuencia = construirSecuenciaEventos(conflictos, { hoy })

  const conPorcentajes = baseItems.map(item => {
    const inicioPct = fechaAPorcentaje(item.inicioMs, escala)
    const finPct = fechaAPorcentaje(item.finMs, escala)
    const anchoPct = Math.max(finPct - inicioPct, 0.8)
    const superposiciones = calcularSuperposiciones(item, baseItems)
    return {
      ...item,
      inicioPct,
      finPct,
      anchoPct,
      superposiciones,
      region: regionDeTeatro(item.teatro),
      barra: dimensionesBarra(item, escala),
      duracionCorta: duracionResumida(item.duracion),
    }
  })

  const items = conPorcentajes
  const carriles = Array.from({ length: totalCarriles }, () => [])
  for (const item of items) {
    carriles[item.carril].push(item)
  }

  const totalSuperpuestos = items.filter(item => item.superposiciones.length > 0).length
  const serie = serieSimultaneidad(items, escala)

  return {
    items,
    carriles,
    totalCarriles,
    sinFecha,
    escala,
    secuencia,
    totalSuperpuestos,
    serie,
    maximo: maximoSimultaneidad(serie),
    maximoDia: maximoMismoDia(items),
    bandas: bandasEpoca(escala),
    gruposSecuencia: agruparSecuenciaPorDecada(secuencia),
  }
}

// --- Regiones, épocas y simultaneidad (diseño de la cronología) ---

// Tonos apagados que combinan con el dorado del sitio; sobre ellos el texto oscuro tiene buen contraste.
export const REGIONES = [
  { id: 'europa', nombre: 'Europa', color: '#6b8fbf' },
  { id: 'asia', nombre: 'Asia y Pacífico', color: '#5c9e86' },
  { id: 'medio-oriente', nombre: 'Medio Oriente y norte de África', color: '#c27f55' },
  { id: 'america', nombre: 'América', color: '#9b82c2' },
  { id: 'global', nombre: 'Global / varias', color: '#8d929e' },
]
const REGION_POR_ID = Object.fromEntries(REGIONES.map(region => [region.id, region]))

// Palabras clave (sin tildes) que se buscan al comienzo de una palabra de teatro_operaciones.
const PALABRAS_REGION = {
  europa: ['europa', 'espana', 'francia', 'alemania', 'italia', 'polonia', 'balcan', 'reino unido', 'gran bretana', 'irlanda', 'yugoslavia', 'grecia', 'ucrania', 'normandia', 'escandinavia', 'belgica', 'paises bajos'],
  asia: ['asia', 'asiatic', 'pacifico', 'china', 'japon', 'corea', 'vietnam', 'laos', 'camboya', 'indochina', 'filipinas', 'india', 'pakistan', 'afganistan', 'birmania', 'manchuria', 'malasia', 'indonesia', 'taiwan'],
  'medio-oriente': ['oriente medio', 'medio oriente', 'oriente proximo', 'egipto', 'sinai', 'suez', 'gaza', 'cisjordania', 'jerusalen', 'golan', 'israel', 'palestina', 'siria', 'irak', 'iran', 'kuwait', 'arabia', 'golfo persico', 'libano', 'jordania', 'yemen', 'norte de africa', 'africa del norte', 'libia', 'argelia', 'marruecos', 'tunez'],
  america: ['america', 'malvinas', 'atlantico sur', 'argentina', 'chile', 'mexico', 'cuba', 'caribe', 'peru', 'bolivia', 'paraguay', 'colombia', 'venezuela', 'brasil', 'nicaragua', 'panama', 'estados unidos', 'canada', 'centroamerica', 'sudamerica'],
}

const sinTildes = texto => String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const escaparRegExp = texto => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const EXPRESIONES_REGION = Object.entries(PALABRAS_REGION).map(([id, palabras]) => [id, new RegExp(`(^|[^a-z])(${palabras.map(escaparRegExp).join('|')})`)])

// Región de un conflicto según su teatro de operaciones. Si coincide más de una región, o ninguna,
// es "Global / varias".
export function regionDeTeatro(teatro) {
  const texto = sinTildes(teatro)
  const coincidencias = EXPRESIONES_REGION.filter(([, expresion]) => expresion.test(texto)).map(([id]) => id)
  return REGION_POR_ID[coincidencias.length === 1 ? coincidencias[0] : 'global']
}

// Épocas del fondo de la línea de tiempo (fechas de inicio y fin en UTC).
export const EPOCAS = [
  { id: 'pgm', nombre: 'Primera Guerra Mundial', anios: '1914–1918', inicio: '1914-07-28', fin: '1918-11-11' },
  { id: 'entreguerras', nombre: 'Entreguerras', anios: '1918–1939', inicio: '1918-11-11', fin: '1939-09-01' },
  { id: 'sgm', nombre: 'Segunda Guerra Mundial', anios: '1939–1945', inicio: '1939-09-01', fin: '1945-09-02' },
  { id: 'guerra-fria', nombre: 'Guerra Fría', anios: '1947–1991', inicio: '1947-03-12', fin: '1991-12-26' },
]

// Época de una fecha, o null si no cae en ninguna (por ejemplo, 1946 o después de 1991).
export function epocaDeFecha(fecha) {
  const ms = parsearFechaUtc(fecha)?.getTime()
  if (ms === undefined) return null
  return EPOCAS.find(epoca => ms >= Date.parse(`${epoca.inicio}T00:00:00Z`) && ms < Date.parse(`${epoca.fin}T00:00:00Z`)) ?? null
}

export function bandasEpoca(escala) {
  return EPOCAS.map(epoca => {
    const inicioPct = fechaAPorcentaje(epoca.inicio, escala)
    const finPct = fechaAPorcentaje(epoca.fin, escala)
    return { ...epoca, inicioPct, anchoPct: finPct - inicioPct }
  }).filter(banda => banda.anchoPct > 0)
}

// Cuántas guerras estuvieron activas cada año de la escala (en algún momento de ese año).
export function serieSimultaneidad(items = [], escala) {
  const serie = []
  if (!escala) return serie
  for (let anio = escala.anioInicio; anio < escala.anioFin; anio += 1) {
    const inicioAnioMs = Date.UTC(anio, 0, 1)
    const finAnioMs = Date.UTC(anio, 11, 31)
    const activos = items.filter(item => item.inicioMs <= finAnioMs && item.finMs >= inicioAnioMs)
    serie.push({ anio, cantidad: activos.length, nombres: activos.map(item => item.nombre) })
  }
  return serie
}

// Año con más guerras activas (el primero si hay empate).
export function maximoSimultaneidad(serie = []) {
  return serie.reduce((mejor, punto) => (punto.cantidad > mejor.cantidad ? { cantidad: punto.cantidad, anio: punto.anio } : mejor), { cantidad: 0, anio: null })
}

// Máximo de guerras activas el mismo día y desde cuándo (más estricto que contar por año).
export function maximoMismoDia(items = []) {
  const eventos = items.flatMap(item => [[item.inicioMs, 1], [item.finMs + MS_POR_DIA, -1]])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let actual = 0
  let mejor = { cantidad: 0, desdeMs: null }
  for (const [ms, cambio] of eventos) {
    actual += cambio
    if (actual > mejor.cantidad) mejor = { cantidad: actual, desdeMs: ms }
  }
  return mejor
}

// Guerras de menos de 60 días: se dibujan con un ancho mínimo para que se vean.
export const DIAS_GUERRA_CORTA = 60
export const ANCHO_MINIMO_CORTA_PX = 10
export const ANCHO_MINIMO_BARRA_PX = 6

export function dimensionesBarra(item, escala) {
  const inicioPct = fechaAPorcentaje(item.inicioMs, escala)
  const finPct = fechaAPorcentaje(item.finMs, escala)
  const corta = item.duracion.totalDias < DIAS_GUERRA_CORTA
  return { inicioPct, anchoPct: Math.max(0, finPct - inicioPct), corta, minimoPx: corta ? ANCHO_MINIMO_CORTA_PX : ANCHO_MINIMO_BARRA_PX }
}

// Duración breve para escribir dentro o al lado de la barra: como máximo dos unidades.
export function duracionResumida(duracion) {
  if (!duracion) return ''
  const { anios, meses, dias } = duracion
  if (anios > 0) return formatearPartesDuracion(anios, meses, 0)
  return formatearPartesDuracion(0, meses, dias)
}

// ¿Cabe el texto dentro de una barra de `anchoPx`? (fuente mono de 11 px: unos 6,7 px por carácter).
export function etiquetaCabe(anchoPx, texto) {
  return anchoPx >= String(texto).length * 6.7 + 14
}

// Secuencia agrupada por década. El texto es el nombre sin repetir "Inicio" o "Fin" (el tipo lo indica
// el ícono); los fines llevan la duración.
export function agruparSecuenciaPorDecada(secuencia = []) {
  const grupos = []
  for (const evento of secuencia) {
    const decada = Math.floor(evento.fechaDate.getUTCFullYear() / 10) * 10
    let grupo = grupos.at(-1)
    if (!grupo || grupo.decada !== decada) {
      grupo = { decada, titulo: `Década de ${decada}`, eventos: [] }
      grupos.push(grupo)
    }
    grupo.eventos.push({
      ...evento,
      icono: evento.tipo === 'inicio' ? '●' : '◆',
      texto: evento.nombre,
      detalle: evento.tipo === 'fin' ? evento.duracionTexto ?? null : null,
    })
  }
  return grupos
}

// Mini línea de tiempo del panel de detalle: el conflicto y los que se superpusieron con él, en una
// escala que va del primer inicio al último fin del grupo.
export function miniCronologia(item, items = []) {
  if (!item) return null
  const ids = new Set([item.id, ...(item.superposiciones ?? []).map(coincidencia => coincidencia.id)])
  const grupo = items.filter(otro => ids.has(otro.id))
  const inicioMs = Math.min(...grupo.map(otro => otro.inicioMs))
  const finMs = Math.max(...grupo.map(otro => otro.finMs))
  const rango = Math.max(MS_POR_DIA, finMs - inicioMs)
  const comun = new Map((item.superposiciones ?? []).map(coincidencia => [coincidencia.id, coincidencia]))
  return {
    inicioMs,
    finMs,
    anioInicio: new Date(inicioMs).getUTCFullYear(),
    anioFin: new Date(finMs).getUTCFullYear(),
    filas: grupo.map(otro => ({
      id: otro.id,
      nombre: otro.nombre,
      region: otro.region ?? regionDeTeatro(otro.teatro),
      propio: otro.id === item.id,
      inicioPct: ((otro.inicioMs - inicioMs) / rango) * 100,
      anchoPct: Math.max(0.5, ((otro.finMs - otro.inicioMs) / rango) * 100),
      coincidencia: comun.get(otro.id) ?? null,
    })),
  }
}
