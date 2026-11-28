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

function asignarNivelesMiniatura(itemsConEscala, separacionMinimaPct = 8.5, maxNiveles = 4) {
  const ultimoPctPorNivel = Array(maxNiveles).fill(-Infinity)
  return itemsConEscala.map((item, indice) => {
    let nivel = ultimoPctPorNivel.findIndex(ultimoPct => item.inicioPct - ultimoPct >= separacionMinimaPct)
    if (nivel === -1) nivel = indice % maxNiveles
    ultimoPctPorNivel[nivel] = item.inicioPct
    return { ...item, nivelMiniatura: nivel }
  })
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
    }
  })

  const items = asignarNivelesMiniatura(conPorcentajes)
  const carriles = Array.from({ length: totalCarriles }, () => [])
  for (const item of items) {
    carriles[item.carril].push(item)
  }

  const totalSuperpuestos = items.filter(item => item.superposiciones.length > 0).length

  return {
    items,
    carriles,
    totalCarriles,
    sinFecha,
    escala,
    secuencia,
    totalSuperpuestos,
  }
}
