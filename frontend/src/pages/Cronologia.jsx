import { useEffect, useMemo, useRef, useState } from 'react'
import {
  REGIONES,
  conflictosActivosEn,
  etiquetaCabe,
  fechaAPorcentaje,
  formatearFechaCortaUtc,
  miniCronologia,
  prepararCronologia,
} from '../utils/cronologia'

// Recorrer toda la escala a 1x tarda 14 s; a 2x, la mitad.
const DURACION_REPRODUCCION_MS = 14_000
const ALTO_FILA_PX = 48
const ALTO_GRAFICO = 60
const ANCHO_PISTA_SUPUESTO = 900

function leerMovimientoReducido() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function leerCelular() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 639px)').matches)
}

const aniosDe = item => (item.enCurso ? `${item.anioInicio}–` : item.anioInicio === item.anioFinEfectivo ? String(item.anioInicio) : `${item.anioInicio}–${item.anioFinEfectivo}`)
const plural = (n, singular, pluralTexto) => `${n} ${n === 1 ? singular : pluralTexto}`

function descripcionAccesible(item, armas) {
  return `${item.nombre}: ${item.inicioLargo} a ${item.finLargo}, duración ${item.duracion.texto}, región ${item.region.nombre}, ${plural(armas, 'arma', 'armas')} en el catálogo`
}

// Barra de un conflicto en la escala común: pastilla de ancho mínimo para las guerras cortas,
// borde punteado y degradado para las que siguen en curso.
function Barra({ item, crecidas, resaltada, atenuada, superpuesta, alto = 'h-5' }) {
  const { inicioPct, anchoPct, corta, minimoPx } = item.barra
  const fondo = item.enCurso ? `linear-gradient(90deg, ${item.region.color}, ${item.region.color}33)` : item.region.color
  return <span
    aria-hidden="true"
    data-barra={item.id}
    className={`absolute top-1/2 ${alto} ${corta ? 'rounded-full' : 'rounded-[2px]'} ${item.enCurso ? 'border border-dashed border-foreground/70' : ''} ${superpuesta ? 'outline outline-2 outline-offset-1 outline-foreground/80' : ''} ${resaltada ? 'ring-2 ring-primary' : ''}`}
    style={{
      left: `${inicioPct}%`,
      width: `max(${minimoPx}px, ${anchoPct}%)`,
      background: fondo,
      opacity: atenuada ? 0.28 : 1,
      transform: `translateY(-50%) scaleX(${crecidas ? 1 : 0})`,
      transformOrigin: 'left center',
      transition: 'transform 700ms cubic-bezier(.2,.7,.2,1), opacity 200ms',
    }}
  />
}

// Texto de la duración dentro de la barra si cabe; si no, a su derecha (o a su izquierda al final de la escala).
function EtiquetaDuracion({ item, anchoPista, atenuada }) {
  const { inicioPct, anchoPct, corta, minimoPx } = item.barra
  const texto = item.duracionCorta
  const anchoPx = Math.max(minimoPx, (anchoPct / 100) * anchoPista)
  const dentro = !corta && etiquetaCabe(anchoPx, texto)
  const base = `pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-[11px] leading-none transition-opacity ${atenuada ? 'opacity-30' : ''}`
  if (dentro) return <span aria-hidden="true" className={`${base} px-2 font-semibold text-background`} style={{ left: `${inicioPct}%` }}>{texto}</span>
  const alFinal = inicioPct + anchoPct > 80
  return alFinal
    ? <span aria-hidden="true" className={`${base} text-right text-secondary-foreground`} style={{ right: `calc(${100 - inicioPct}% + 6px)` }}>{texto}</span>
    : <span aria-hidden="true" className={`${base} text-secondary-foreground`} style={{ left: `calc(${inicioPct}% + max(${minimoPx}px, ${anchoPct}%) + 6px)` }}>{texto}</span>
}

function Tooltip({ item, armas }) {
  const { inicioPct } = item.barra
  return <span
    role="presentation"
    className="pointer-events-none absolute top-full z-40 mt-1 w-64 border border-primary/50 bg-background/95 p-3 text-left shadow-xl"
    style={{ left: `clamp(0px, calc(${inicioPct}% - 8px), calc(100% - 16rem))` }}
  >
    <span className="block font-heading text-sm uppercase leading-tight text-foreground">{item.nombre}</span>
    <span className="mt-1.5 block font-mono text-[11px] leading-relaxed text-secondary-foreground">{item.inicioLargo} – {item.finLargo}</span>
    <span className="block font-mono text-[11px] text-primary">{item.duracion.texto}</span>
    <span className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-secondary-foreground">
      <span className="inline-block size-2.5 rounded-sm" style={{ background: item.region.color }} />{item.region.nombre}
    </span>
    <span className="block font-mono text-[11px] text-muted-foreground">{plural(armas, 'arma', 'armas')} en el catálogo</span>
  </span>
}

// Gráfico escalonado de guerras activas por año, en la misma escala que la línea de tiempo.
function GraficoSimultaneidad({ serie, maximo, escala, cursorPct, mostrarCursor, compacto = false }) {
  const [anioSobre, setAnioSobre] = useState(null)
  const tope = Math.max(1, maximo.cantidad)
  const x = anio => fechaAPorcentaje(Date.UTC(anio, 0, 1), escala) * 10
  const y = cantidad => ALTO_GRAFICO - (cantidad / tope) * (ALTO_GRAFICO - 6)
  let camino = serie.length ? `M ${x(serie[0].anio)} ${ALTO_GRAFICO}` : ''
  for (const punto of serie) camino += ` L ${x(punto.anio)} ${y(punto.cantidad)} L ${x(punto.anio + 1)} ${y(punto.cantidad)}`
  if (serie.length) camino += ` L ${x(serie.at(-1).anio + 1)} ${ALTO_GRAFICO} Z`
  const punto = serie.find(item => item.anio === anioSobre)
  const resumen = `Guerras activas por año: máximo ${maximo.cantidad} en ${maximo.anio ?? '—'}`

  return <div className="relative" data-grafico="simultaneidad">
    <svg viewBox={`0 0 1000 ${ALTO_GRAFICO}`} preserveAspectRatio="none" role="img" aria-label={resumen} className="block h-[60px] w-full overflow-visible" onMouseLeave={() => setAnioSobre(null)}>
      <line x1="0" x2="1000" y1={ALTO_GRAFICO} y2={ALTO_GRAFICO} className="stroke-border" vectorEffect="non-scaling-stroke" />
      <line x1="0" x2="1000" y1={y(tope)} y2={y(tope)} className="stroke-border" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      <path d={camino} className="fill-primary/25 stroke-primary" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      {serie.map(item => <rect key={item.anio} x={x(item.anio)} y="0" width={Math.max(0.1, x(item.anio + 1) - x(item.anio))} height={ALTO_GRAFICO} fill="transparent" onMouseEnter={() => setAnioSobre(item.anio)}>
        <title>{`${item.anio}: ${plural(item.cantidad, 'guerra activa', 'guerras activas')}`}</title>
      </rect>)}
      {compacto && mostrarCursor && <line x1={cursorPct * 10} x2={cursorPct * 10} y1="0" y2={ALTO_GRAFICO} className="stroke-primary" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
    </svg>
    {compacto && <>
      <span aria-hidden="true" className="pointer-events-none absolute left-1 top-0 font-mono text-[10px] text-muted-foreground">{tope}</span>
      <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-1 font-mono text-[10px] text-muted-foreground">0</span>
    </>}
    {punto && <div aria-hidden="true" className="pointer-events-none absolute bottom-full z-40 mb-1 w-56 border border-primary/50 bg-background/95 p-2 font-mono text-[11px] shadow-xl" style={{ left: `clamp(0px, calc(${fechaAPorcentaje(Date.UTC(punto.anio, 0, 1), escala)}% - 7rem), calc(100% - 14rem))` }}>
      <span className="block text-primary">{punto.anio} · {plural(punto.cantidad, 'guerra activa', 'guerras activas')}</span>
      {punto.nombres.length > 0 && <span className="mt-1 block text-secondary-foreground">{punto.nombres.join(', ')}</span>}
    </div>}
    {/* Alternativa accesible del gráfico: los años con alguna guerra activa. */}
    {/* El div oculta también el <caption>, que sr-only no recorta dentro de una tabla. */}
    <div className="sr-only">
      <table>
        <caption>{resumen}</caption>
        <thead><tr><th scope="col">Año</th><th scope="col">Guerras activas</th><th scope="col">Conflictos</th></tr></thead>
        <tbody>{serie.filter(item => item.cantidad > 0).map(item => <tr key={item.anio}><td>{item.anio}</td><td>{item.cantidad}</td><td>{item.nombres.join(', ')}</td></tr>)}</tbody>
      </table>
    </div>
  </div>
}

function Leyenda({ hayEnCurso }) {
  return <ul aria-label="Leyenda de regiones" className="flex flex-wrap gap-x-4 gap-y-2 font-mono text-[11px] uppercase tracking-wider text-secondary-foreground">
    {REGIONES.map(region => <li key={region.id} className="flex items-center gap-1.5">
      <span aria-hidden="true" className="inline-block h-3 w-5 rounded-[2px]" style={{ background: region.color }} />{region.nombre}
    </li>)}
    <li className="flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-2.5 rounded-full bg-secondary-foreground" />Guerra corta (menos de 60 días)</li>
    {hayEnCurso && <li className="flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-5 rounded-[2px] border border-dashed border-foreground/70" />En curso</li>}
  </ul>
}

// Etiquetas de las épocas en dos filas (para que las bandas angostas no se encimen); usan el nombre
// completo con sus años si caben, o una versión más corta.
function EtiquetasEpoca({ bandas, anchoPista }) {
  return bandas.map((banda, indice) => {
    const mismaFila = bandas.filter((_, otro) => otro % 2 === indice % 2)
    const siguiente = mismaFila[mismaFila.indexOf(banda) + 1]
    const espacioPx = (((siguiente ? siguiente.inicioPct : 100) - banda.inicioPct) / 100) * anchoPista - 8
    const opciones = [`${banda.nombre} · ${banda.anios}`, banda.nombre, banda.anios]
    const texto = opciones.find(opcion => opcion.length * 6.2 <= espacioPx) ?? banda.anios
    return <span key={banda.id} title={`${banda.nombre} (${banda.anios})`} className="absolute whitespace-nowrap font-mono text-[10px] uppercase tracking-wider text-primary/80" style={{ left: `${banda.inicioPct}%`, top: indice % 2 ? '16px' : '2px' }}>{texto}</span>
  })
}

function Eje({ escala, posicion }) {
  return <div aria-hidden="true" className={`relative h-6 ${posicion === 'arriba' ? 'border-b' : 'border-t'} border-border`}>
    {escala.decadas.map(decada => <span key={decada.anio} className={`absolute font-mono text-[10px] tabular-nums text-muted-foreground ${posicion === 'arriba' ? 'bottom-1' : 'top-1'}`} style={{ left: `${decada.porcentaje}%`, transform: decada.porcentaje >= 100 ? 'translateX(-100%)' : decada.porcentaje <= 0 ? 'none' : 'translateX(-50%)' }}>{decada.anio}</span>)}
  </div>
}

function ImagenDetalleConflicto({ item }) {
  const [falloSrc, setFalloSrc] = useState(null)
  const mostrarImagen = Boolean(item.imagen) && falloSrc !== item.imagen
  return <figure className="space-y-2">
    {mostrarImagen ? (
      <div className="h-56 w-full overflow-hidden border border-border bg-muted sm:h-64">
        <img src={item.imagen} alt={`Arma asociada a ${item.nombre} en el catálogo`} onError={() => setFalloSrc(item.imagen)} className="h-full w-full object-cover grayscale transition-all duration-300 hover:grayscale-0" />
      </div>
    ) : (
      <div role="img" aria-label={`${item.nombre}. Sin fotografía disponible`} className="flex h-56 w-full flex-col items-center justify-center gap-2 border border-border bg-muted px-4 text-center sm:h-64">
        <span className="font-heading text-4xl uppercase tracking-widest text-primary">{item.iniciales}</span>
        <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{item.nombre}</span>
      </div>
    )}
    {mostrarImagen && <figcaption className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Arma asociada en el catálogo</figcaption>}
  </figure>
}

// Mini línea de tiempo del detalle: el conflicto y los que se superpusieron con él, alineados.
function ConflictosSimultaneos({ item, items, onSelect }) {
  const mini = miniCronologia(item, items)
  if (!item.superposiciones.length) {
    return <p className="font-mono text-xs uppercase text-muted-foreground">No se superpuso temporalmente con ningún otro conflicto del catálogo.</p>
  }
  return <div className="border border-border bg-background/50 p-3 sm:p-4">
    <ul className="space-y-3">
      {mini.filas.map(fila => <li key={fila.id} className="grid grid-cols-1 gap-1.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-center sm:gap-3">
        {fila.propio
          ? <span className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">{fila.nombre}</span>
          : <button type="button" onClick={() => onSelect(fila.id)} className="text-left font-mono text-xs uppercase tracking-wider text-foreground underline-offset-2 hover:text-primary hover:underline">{fila.nombre}</button>}
        <div className="min-w-0">
          <div className="relative h-3 bg-muted/60">
            <span aria-hidden="true" className={`absolute inset-y-0 rounded-[2px] ${fila.propio ? 'ring-1 ring-primary' : ''}`} style={{ left: `${fila.inicioPct}%`, width: `max(6px, ${fila.anchoPct}%)`, background: fila.region.color }} />
          </div>
          {fila.coincidencia && <p className="mt-1 font-mono text-[11px] text-muted-foreground">
            <strong className="text-primary">{fila.coincidencia.textoDias} en común</strong> ({fila.coincidencia.inicioComunCorto} – {fila.coincidencia.finComunCorto})
          </p>}
        </div>
      </li>)}
    </ul>
    <div aria-hidden="true" className="mt-2 flex justify-between font-mono text-[10px] text-muted-foreground sm:ml-[12rem]"><span>{mini.anioInicio}</span><span>{mini.anioFin}</span></div>
  </div>
}

export default function Cronologia({ navigate, mode, conflicts = [], weapons = [] }) {
  const cronologia = useMemo(() => prepararCronologia(conflicts), [conflicts])
  const { items, sinFecha, escala, totalSuperpuestos, serie, maximo, maximoDia, bandas, gruposSecuencia } = cronologia
  const inicioEscalaMs = Date.UTC(escala.anioMinimo, 0, 1)
  const finEscalaMs = Date.UTC(escala.anioMaximo, 11, 31)

  const [movimientoReducido, setMovimientoReducido] = useState(leerMovimientoReducido)
  const [esCelular, setEsCelular] = useState(leerCelular)
  const [crecidas, setCrecidas] = useState(leerMovimientoReducido)
  const [seleccionadoId, setSeleccionadoId] = useState(null)
  const [enfocadoId, setEnfocadoId] = useState(null)
  const [reproduciendo, setReproduciendo] = useState(false)
  const [velocidad, setVelocidad] = useState(1)
  const [cursorMs, setCursorMs] = useState(null)
  const [anchoPista, setAnchoPista] = useState(null)

  const desdeRef = useRef(inicioEscalaMs)
  const pistaRef = useRef(null)
  const graficoRef = useRef(null)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const movimiento = window.matchMedia('(prefers-reduced-motion: reduce)')
    const celular = window.matchMedia('(max-width: 639px)')
    const alCambiarMovimiento = evento => {
      setMovimientoReducido(evento.matches)
      if (evento.matches) {
        setReproduciendo(false)
        setCrecidas(true)
      }
    }
    const alCambiarCelular = evento => setEsCelular(evento.matches)
    movimiento.addEventListener?.('change', alCambiarMovimiento)
    celular.addEventListener?.('change', alCambiarCelular)
    return () => {
      movimiento.removeEventListener?.('change', alCambiarMovimiento)
      celular.removeEventListener?.('change', alCambiarCelular)
    }
  }, [])

  // Crecimiento inicial de las barras (no con prefers-reduced-motion).
  useEffect(() => {
    if (movimientoReducido || crecidas || typeof requestAnimationFrame !== 'function') return undefined
    const frame = requestAnimationFrame(() => setCrecidas(true))
    return () => cancelAnimationFrame(frame)
  }, [movimientoReducido, crecidas])

  // Ancho real de la pista, para decidir si la duración cabe dentro de cada barra.
  useEffect(() => {
    const pista = pistaRef.current
    if (!pista || typeof ResizeObserver === 'undefined') return undefined
    const observador = new ResizeObserver(([entrada]) => setAnchoPista(Math.round(entrada.contentRect.width)))
    observador.observe(pista)
    return () => observador.disconnect()
  }, [items.length])

  // Reproducción: mueve el cursor desde la posición actual hasta el final de la escala.
  useEffect(() => {
    if (!reproduciendo || movimientoReducido) return undefined
    const desde = desdeRef.current
    const restanteMs = Math.max(300, ((finEscalaMs - desde) / Math.max(1, finEscalaMs - inicioEscalaMs)) * (DURACION_REPRODUCCION_MS / velocidad))
    let inicio = null
    let rafId
    const avanzar = ahora => {
      inicio ??= ahora
      const avance = Math.min(1, (ahora - inicio) / restanteMs)
      const ms = desde + avance * (finEscalaMs - desde)
      desdeRef.current = ms
      setCursorMs(ms)
      if (avance < 1) rafId = requestAnimationFrame(avanzar)
      else setReproduciendo(false)
    }
    rafId = requestAnimationFrame(avanzar)
    return () => cancelAnimationFrame(rafId)
  }, [reproduciendo, velocidad, movimientoReducido, inicioEscalaMs, finEscalaMs])

  const cursorEfectivoMs = cursorMs ?? inicioEscalaMs
  const anioActual = new Date(cursorEfectivoMs).getUTCFullYear()
  const cursorPct = fechaAPorcentaje(cursorEfectivoMs, escala)
  const mostrarCursor = cursorMs !== null
  const activosEnAnio = useMemo(() => conflictosActivosEn(items, anioActual), [items, anioActual])
  const idsActivos = useMemo(() => new Set(activosEnAnio.map(item => item.id)), [activosEnAnio])

  const armasPorConflicto = useMemo(() => {
    const conteo = new Map()
    for (const item of items) {
      const ids = new Set(item.armasIds)
      conteo.set(item.id, weapons.filter(arma => ids.has(String(arma._id)) || ids.has(String(arma.id)) || (arma.eventos ?? []).some(evento => String(evento.id_evento) === item.id)).length)
    }
    return conteo
  }, [items, weapons])

  const conflictoSeleccionado = useMemo(() => items.find(item => item.id === seleccionadoId) ?? items[0] ?? null, [items, seleccionadoId])
  const enfocado = items.find(item => item.id === enfocadoId) ?? null
  const idsSuperpuestos = new Set((enfocado?.superposiciones ?? []).map(coincidencia => coincidencia.id))

  const armasDelSeleccionado = useMemo(() => {
    if (!conflictoSeleccionado) return []
    const ids = new Set(conflictoSeleccionado.armasIds)
    return weapons.filter(arma => ids.has(String(arma._id)) || ids.has(String(arma.id)) || (arma.eventos ?? []).some(evento => String(evento.id_evento) === conflictoSeleccionado.id))
  }, [conflictoSeleccionado, weapons])

  // Durante la reproducción (o tras mover el cursor) se atenúan las guerras que no estaban activas.
  const atenuar = item => (enfocado ? item.id !== enfocado.id : mostrarCursor && !idsActivos.has(item.id))

  function moverCursor(ms) {
    setReproduciendo(false)
    desdeRef.current = ms
    setCursorMs(ms)
  }

  function alternarReproduccion() {
    if (movimientoReducido || !items.length) return
    if (reproduciendo) {
      setReproduciendo(false)
      return
    }
    const desde = cursorMs === null || cursorMs >= finEscalaMs ? inicioEscalaMs : cursorMs
    desdeRef.current = desde
    setCursorMs(desde)
    setReproduciendo(true)
  }

  function seleccionarEvento(evento) {
    setSeleccionadoId(evento.conflictoId)
    moverCursor(evento.fechaMs)
    graficoRef.current?.scrollIntoView?.({ behavior: movimientoReducido ? 'auto' : 'smooth', block: 'start' })
  }

  const periodoCubierto = items.length ? `${escala.anioMinimo} — ${escala.anioMaximo}` : 'Sin período registrado'
  const anchoParaEtiquetas = anchoPista ?? ANCHO_PISTA_SUPUESTO
  const hayEnCurso = items.some(item => item.enCurso)

  return (
    <main className="min-h-screen bg-background bg-grid pt-14 overflow-x-clip">
      <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6">
        {/* 1. Encabezado */}
        <header className="space-y-5">
          <div>
            <p className="mb-2 font-mono text-xs uppercase tracking-widest text-primary">
              Trazabilidad histórica · {mode === 'online' ? 'Catálogo conectado a la API' : mode === 'loading' ? 'Comprobando conexión…' : 'Datos locales de presentación'}
            </p>
            <h1 className="font-heading text-3xl font-bold uppercase tracking-wide sm:text-5xl">Cronología de conflictos</h1>
            <p className="mt-3 max-w-3xl text-sm text-secondary-foreground sm:text-base">
              Duración, simultaneidad y secuencia de los conflictos documentados en el catálogo, en una escala común.
            </p>
          </div>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="border border-border bg-card px-4 py-3.5">
              <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Total de conflictos</dt>
              <dd className="mt-1 font-mono text-2xl font-bold uppercase text-primary">
                {conflicts.length}
                {sinFecha.length > 0 && <span className="ml-2 text-xs font-normal text-muted-foreground">({items.length} con fecha · {sinFecha.length} sin fecha)</span>}
              </dd>
            </div>
            <div className="border border-border bg-card px-4 py-3.5">
              <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Período cubierto</dt>
              <dd className="mt-1 font-mono text-2xl font-bold uppercase text-foreground">{periodoCubierto}</dd>
            </div>
            <div className="border border-border bg-card px-4 py-3.5">
              <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Con superposición</dt>
              <dd className="mt-1 font-mono text-2xl font-bold uppercase text-primary">
                {totalSuperpuestos} <span className="text-xs font-normal text-muted-foreground">conflictos simultáneos</span>
              </dd>
              {maximo.anio !== null && maximo.cantidad > 0 && <dd className="mt-1.5 font-mono text-xs text-secondary-foreground">
                Máximo: <strong className="text-primary">{maximo.cantidad} activas en {maximo.anio}</strong>
                {maximoDia.cantidad > 0 && maximoDia.cantidad < maximo.cantidad && <span className="block text-muted-foreground">El mismo día, como máximo {maximoDia.cantidad} a la vez (desde {formatearFechaCortaUtc(new Date(maximoDia.desdeMs))})</span>}
              </dd>}
            </div>
          </dl>
        </header>

        {items.length === 0 ? (
          <section className="border border-border bg-card p-8 text-center">
            <p className="font-mono text-xs uppercase tracking-widest text-secondary-foreground">No hay conflictos con fecha de inicio válida para graficar en la línea de tiempo.</p>
          </section>
        ) : (
          <>
            {/* 2–4. Control, simultaneidad y línea de tiempo (el control queda pegado mientras se recorre la sección) */}
            <section ref={graficoRef} aria-labelledby="titulo-linea-tiempo" className="scroll-mt-20 border border-border bg-card">
              <h2 id="titulo-linea-tiempo" className="sr-only">Línea de tiempo de los conflictos</h2>

              <div className="sticky top-14 z-30 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-card/95 px-3 py-2.5 backdrop-blur sm:px-5">
                <button
                  type="button"
                  onClick={alternarReproduccion}
                  disabled={movimientoReducido}
                  aria-pressed={reproduciendo}
                  title={movimientoReducido ? 'Reproducción desactivada por la preferencia de movimiento reducido' : undefined}
                  className="shrink-0 border border-primary bg-primary px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-widest text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {reproduciendo ? '❚❚ Pausar' : '▶ Reproducir'}
                </button>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-heading text-3xl font-bold tabular-nums text-primary sm:text-4xl">{anioActual}</span>
                  <span className="font-mono text-xs uppercase tracking-wider text-secondary-foreground">{plural(activosEnAnio.length, 'guerra activa', 'guerras activas')}</span>
                </div>
                <label className="flex min-w-[10rem] flex-1 items-center gap-2">
                  <span className="sr-only">Año del cursor</span>
                  <input
                    type="range"
                    min={escala.anioMinimo}
                    max={escala.anioMaximo}
                    step={1}
                    value={anioActual}
                    onChange={evento => moverCursor(Date.UTC(Number(evento.target.value), 6, 1))}
                    aria-valuetext={`${anioActual}: ${plural(activosEnAnio.length, 'guerra activa', 'guerras activas')}`}
                    className="w-full accent-[#c9a227]"
                  />
                </label>
                <div role="group" aria-label="Velocidad de reproducción" className="flex shrink-0">
                  {[1, 2].map(valor => <button key={valor} type="button" aria-pressed={velocidad === valor} onClick={() => setVelocidad(valor)} className={`border px-2.5 py-1.5 font-mono text-xs ${velocidad === valor ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}>{valor}x</button>)}
                </div>
                <p className="sr-only" aria-live={reproduciendo ? 'off' : 'polite'}>Conflictos activos: {activosEnAnio.length} en {anioActual}{activosEnAnio.length ? ` (${activosEnAnio.map(item => item.nombre).join(', ')})` : ''}.</p>
                {movimientoReducido && <p className="basis-full font-mono text-[11px] text-muted-foreground">Movimiento reducido: la reproducción está desactivada; usa el control de año.</p>}
              </div>

              <div className="space-y-4 px-3 py-4 sm:px-5">
                <Leyenda hayEnCurso={hayEnCurso} />

                {/* Escritorio: columna de nombres fija y pista común para épocas, simultaneidad y barras. */}
                <div className="relative hidden [--col:11.5rem] sm:block lg:[--col:14rem]">
                  {/* Fondo de la pista: bandas de época, décadas y cursor. */}
                  <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-[var(--col)] right-0">
                    {bandas.map((banda, indice) => <div key={banda.id} className={`absolute inset-y-0 ${indice % 2 ? 'bg-primary/[0.035]' : 'bg-foreground/[0.035]'} border-x border-primary/10`} style={{ left: `${banda.inicioPct}%`, width: `${banda.anchoPct}%` }} />)}
                    {escala.decadas.map(decada => <div key={decada.anio} className="absolute inset-y-0 w-px bg-border/70" style={{ left: `${decada.porcentaje}%` }} />)}
                    {mostrarCursor && <div className="absolute inset-y-0 z-30 w-0.5 -translate-x-1/2 bg-primary shadow-[0_0_8px_rgba(201,162,39,.7)]" style={{ left: `${cursorPct}%` }} />}
                  </div>

                  <div className="grid grid-cols-[var(--col)_minmax(0,1fr)]">
                    <span aria-hidden="true" className="self-end pb-1 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Épocas</span>
                    <div ref={pistaRef} className="relative h-8"><EtiquetasEpoca bandas={bandas} anchoPista={anchoParaEtiquetas} /></div>

                    <div className="flex items-stretch justify-between pr-3">
                      <span className="self-center font-mono text-[10px] uppercase leading-tight tracking-widest text-muted-foreground">Guerras activas<br />por año</span>
                      <span aria-hidden="true" className="flex flex-col justify-between py-0.5 text-right font-mono text-[10px] tabular-nums text-muted-foreground"><span>{Math.max(1, maximo.cantidad)}</span><span>0</span></span>
                    </div>
                    <GraficoSimultaneidad serie={serie} maximo={maximo} escala={escala} cursorPct={cursorPct} mostrarCursor={mostrarCursor} />

                    <span />
                    <Eje escala={escala} posicion="arriba" />
                  </div>

                  <ul aria-label="Conflictos ordenados por fecha de inicio" className="relative">
                    {items.map(item => {
                      const armas = armasPorConflicto.get(item.id) ?? 0
                      const atenuada = atenuar(item)
                      const seleccionado = conflictoSeleccionado?.id === item.id
                      return <li key={item.id}>
                        <button
                          type="button"
                          data-fila={item.id}
                          aria-label={descripcionAccesible(item, armas)}
                          aria-pressed={seleccionado}
                          onClick={() => setSeleccionadoId(item.id)}
                          onMouseEnter={() => setEnfocadoId(item.id)}
                          onMouseLeave={() => setEnfocadoId(actual => (actual === item.id ? null : actual))}
                          onFocus={() => setEnfocadoId(item.id)}
                          onBlur={() => setEnfocadoId(actual => (actual === item.id ? null : actual))}
                          className={`group grid w-full grid-cols-[var(--col)_minmax(0,1fr)] items-center text-left outline-none focus-visible:bg-primary/10 ${seleccionado ? 'bg-primary/[0.07]' : 'hover:bg-foreground/[0.03]'}`}
                          style={{ minHeight: `${ALTO_FILA_PX}px` }}
                        >
                          <span className={`min-w-0 border-r border-border py-1.5 pr-3 transition-opacity ${atenuada ? 'opacity-40' : ''}`}>
                            <span className={`block font-heading text-sm uppercase leading-tight tracking-wide ${seleccionado || enfocado?.id === item.id ? 'text-primary' : 'text-foreground'}`}>{item.nombre}</span>
                            <span className="mt-0.5 block font-mono text-[11px] tabular-nums text-muted-foreground">{aniosDe(item)}</span>
                          </span>
                          <span className="relative block h-full min-h-[inherit]">
                            <Barra item={item} crecidas={crecidas} resaltada={enfocado?.id === item.id || seleccionado} atenuada={atenuada} superpuesta={idsSuperpuestos.has(item.id)} />
                            <EtiquetaDuracion item={item} anchoPista={anchoParaEtiquetas} atenuada={atenuada} />
                            {enfocado?.id === item.id && <Tooltip item={item} armas={armas} />}
                          </span>
                        </button>
                      </li>
                    })}
                  </ul>

                  <div className="grid grid-cols-[var(--col)_minmax(0,1fr)]">
                    <span />
                    <Eje escala={escala} posicion="abajo" />
                  </div>
                </div>

                {/* Celular: simultaneidad arriba y una tarjeta por conflicto con su barra en la escala común. */}
                <div className="space-y-4 sm:hidden">
                  <div>
                    <p className="mb-1 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Guerras activas por año · {escala.anioInicio}–{escala.anioFin}</p>
                    <GraficoSimultaneidad serie={serie} maximo={maximo} escala={escala} cursorPct={cursorPct} mostrarCursor={mostrarCursor} compacto />
                  </div>
                  <ul aria-label="Conflictos ordenados por fecha de inicio" className="space-y-2.5">
                    {items.map(item => {
                      const armas = armasPorConflicto.get(item.id) ?? 0
                      const seleccionado = conflictoSeleccionado?.id === item.id
                      const atenuada = mostrarCursor && !idsActivos.has(item.id)
                      return <li key={item.id}>
                        <button type="button" data-tarjeta={item.id} aria-label={descripcionAccesible(item, armas)} aria-pressed={seleccionado} onClick={() => setSeleccionadoId(item.id)} className={`w-full border bg-background/40 p-3 text-left transition-opacity ${seleccionado ? 'border-primary' : 'border-border'} ${atenuada ? 'opacity-50' : ''}`}>
                          <span className="flex items-start justify-between gap-3">
                            <span className={`min-w-0 font-heading text-base uppercase leading-tight ${seleccionado ? 'text-primary' : 'text-foreground'}`}>{item.nombre}</span>
                            <span className="shrink-0 font-mono text-xs tabular-nums text-secondary-foreground">{aniosDe(item)}</span>
                          </span>
                          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: item.region.color }} />{item.region.nombre}</span>
                            <span>· {item.duracionCorta}</span>
                          </span>
                          <span aria-hidden="true" className="relative mt-2.5 block h-3 bg-muted/60">
                            {mostrarCursor && <span className="absolute inset-y-[-3px] z-10 w-0.5 bg-primary" style={{ left: `${cursorPct}%` }} />}
                            <Barra item={item} crecidas={crecidas} alto="h-3" />
                          </span>
                          <span aria-hidden="true" className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground"><span>{escala.anioInicio}</span><span>{escala.anioFin}</span></span>
                        </button>
                      </li>
                    })}
                  </ul>
                </div>
              </div>
            </section>

            {/* 5. Detalle del conflicto seleccionado */}
            {conflictoSeleccionado && (
              <section aria-labelledby="titulo-detalle-conflicto" className="space-y-6 border border-border bg-card p-5 sm:p-8">
                <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <p className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs uppercase tracking-widest text-primary">
                      <span>Ficha cronológica</span>
                      <span className="inline-flex items-center gap-2"><span aria-hidden="true">·</span><span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: conflictoSeleccionado.region.color }} />{conflictoSeleccionado.region.nombre}</span>
                    </p>
                    <h2 id="titulo-detalle-conflicto" className="break-words font-heading text-2xl font-bold uppercase tracking-wide sm:text-4xl">{conflictoSeleccionado.nombre}</h2>
                  </div>
                  <button type="button" onClick={() => navigate({ view: 'encyclopedia', conflict: conflictoSeleccionado.id })} className="shrink-0 bg-primary px-4 py-3 font-mono text-xs font-semibold uppercase tracking-widest text-primary-foreground hover:bg-primary/90">
                    Ver en la Enciclopedia
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="min-w-0 space-y-4 lg:col-span-5">
                    <ImagenDetalleConflicto key={conflictoSeleccionado.id} item={conflictoSeleccionado} />
                    {conflictoSeleccionado.descripcion && <p className="text-sm leading-relaxed text-secondary-foreground">{conflictoSeleccionado.descripcion}</p>}
                  </div>

                  <div className="min-w-0 space-y-6 lg:col-span-7">
                    <dl className="grid grid-cols-1 gap-4 border border-border bg-background/60 p-4 sm:grid-cols-2">
                      <div>
                        <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Fecha de inicio (UTC)</dt>
                        <dd className="mt-1 font-mono text-sm text-foreground">{conflictoSeleccionado.inicioLargo}</dd>
                      </div>
                      <div>
                        <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Fecha de término (UTC)</dt>
                        <dd className="mt-1 font-mono text-sm text-foreground">{conflictoSeleccionado.finLargo}</dd>
                      </div>
                      <div>
                        <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Duración exacta</dt>
                        <dd className="mt-1 font-mono text-sm uppercase text-primary">
                          {conflictoSeleccionado.duracion.enCurso ? `En curso · ${conflictoSeleccionado.duracion.texto}` : conflictoSeleccionado.duracion.texto}{' '}
                          <span className="text-muted-foreground">({conflictoSeleccionado.duracion.textoDias})</span>
                        </dd>
                      </div>
                      <div>
                        <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Teatro de operaciones</dt>
                        <dd className="mt-1 break-words font-mono text-sm text-foreground">{conflictoSeleccionado.teatro || 'No especificado'}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Facciones beligerantes</dt>
                        <dd className="mt-1.5 flex flex-wrap gap-2">
                          {conflictoSeleccionado.facciones.length > 0
                            ? conflictoSeleccionado.facciones.map(faccion => <span key={faccion} className="border border-border bg-card px-2.5 py-1 font-mono text-xs uppercase tracking-wider text-secondary-foreground">{faccion}</span>)
                            : <span className="font-mono text-xs text-muted-foreground">Sin facciones registradas</span>}
                        </dd>
                      </div>
                    </dl>

                    <div className="space-y-2.5">
                      <h3 className="font-mono text-xs uppercase tracking-widest text-primary">Armas involucradas ({armasDelSeleccionado.length})</h3>
                      {armasDelSeleccionado.length > 0 ? (
                        <ul className="flex flex-wrap gap-2">
                          {armasDelSeleccionado.map(arma => <li key={arma._id || arma.id}>
                            <button type="button" onClick={() => navigate({ view: 'weapon', id: arma._id || arma.id })} className="border border-border bg-background px-3 py-1.5 text-left font-mono text-xs uppercase tracking-wider text-primary underline transition-colors hover:border-primary">
                              {arma.nombre || arma.name}
                            </button>
                          </li>)}
                        </ul>
                      ) : <p className="font-mono text-xs uppercase text-muted-foreground">Sin armamento asociado en el catálogo público.</p>}
                    </div>

                    <div className="space-y-2.5">
                      <h3 className="font-mono text-xs uppercase tracking-widest text-primary">Conflictos simultáneos ({conflictoSeleccionado.superposiciones.length})</h3>
                      <ConflictosSimultaneos item={conflictoSeleccionado} items={items} onSelect={setSeleccionadoId} />
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* 6. Secuencia de eventos por década */}
            <section aria-labelledby="titulo-secuencia-eventos" className="space-y-4 border border-border bg-card p-5 sm:p-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-4">
                <div>
                  <p className="mb-1 font-mono text-xs uppercase tracking-widest text-primary">Registro cronológico · ● inicio · ◆ fin</p>
                  <h2 id="titulo-secuencia-eventos" className="font-heading text-2xl font-bold uppercase tracking-wide sm:text-3xl">Secuencia de eventos</h2>
                </div>
                <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{cronologia.secuencia.length} hitos en {gruposSecuencia.length} décadas</span>
              </div>
              <div className="space-y-2">
                {gruposSecuencia.map((grupo, indice) => (
                  <details key={`${grupo.decada}-${esCelular ? 'celular' : 'escritorio'}`} open={!esCelular || indice < 2} className="group border border-border bg-background/40">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-2.5 font-heading text-sm uppercase tracking-wider text-foreground hover:bg-muted/40 sm:px-5">
                      <span>{grupo.titulo}</span>
                      <span className="font-mono text-[11px] text-muted-foreground"><span aria-hidden="true" className="mr-2 inline-block transition-transform group-open:rotate-90">›</span>{plural(grupo.eventos.length, 'evento', 'eventos')}</span>
                    </summary>
                    <ol className="divide-y divide-border border-t border-border">
                      {grupo.eventos.map(evento => {
                        const seleccionado = conflictoSeleccionado?.id === evento.conflictoId
                        const esInicio = evento.tipo === 'inicio'
                        return <li key={evento.id}>
                          <button
                            type="button"
                            onClick={() => seleccionarEvento(evento)}
                            aria-label={`${esInicio ? 'Inicio' : 'Fin'} ${evento.nombre}, ${evento.fechaLarga}${evento.detalle ? `, duración ${evento.detalle}` : ''}`}
                            className={`flex w-full items-baseline gap-3 px-3.5 py-2 text-left transition-colors sm:px-5 ${seleccionado ? 'bg-primary/15' : 'hover:bg-muted/60'}`}
                          >
                            <span aria-hidden="true" className={`w-3 shrink-0 text-center text-xs ${esInicio ? 'text-primary' : 'text-secondary-foreground'}`}>{evento.icono}</span>
                            <span className="min-w-0 flex-1 font-mono text-xs uppercase tracking-wider text-foreground">
                              {evento.texto}
                              {evento.detalle && <span className="ml-2 normal-case tracking-normal text-muted-foreground">· {evento.detalle}</span>}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] tabular-nums uppercase text-muted-foreground">{evento.fechaCorta}</span>
                          </button>
                        </li>
                      })}
                    </ol>
                  </details>
                ))}
              </div>
            </section>
          </>
        )}

        {/* Conflictos sin fecha registrada */}
        {sinFecha.length > 0 && (
          <section aria-labelledby="titulo-sin-fecha" className="space-y-3 border border-border bg-card p-5 sm:p-6">
            <h2 id="titulo-sin-fecha" className="font-heading text-xl uppercase tracking-wide text-secondary-foreground">Sin fecha registrada ({sinFecha.length})</h2>
            <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Registros excluidos de la escala gráfica por no contar con una fecha de inicio válida.</p>
            <ul className="divide-y divide-border border border-border bg-background/40">
              {sinFecha.map(item => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <span className="font-mono text-xs uppercase tracking-wider text-foreground">{item.nombre}</span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Sin fecha registrada</span>
                    <button type="button" onClick={() => navigate({ view: 'encyclopedia', conflict: item.id })} className="font-mono text-xs uppercase tracking-wider text-primary underline">Ver en la Enciclopedia</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  )
}
