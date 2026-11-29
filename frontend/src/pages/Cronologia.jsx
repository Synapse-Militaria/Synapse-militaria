import { useEffect, useMemo, useRef, useState } from 'react'
import {
  conflictosActivosEn,
  fechaAPorcentaje,
  prepararCronologia,
} from '../utils/cronologia'

const DURACION_REPRODUCCION_MS = 12_000
const ALTURA_NIVEL_MINIATURA_PX = 50
const BASE_MINIATURAS_PX = 216

function leerMovimientoReducido() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function MiniaturaConflicto({ item, seleccionado, activo, onSelect }) {
  const [falloSrc, setFalloSrc] = useState(null)
  const mostrarImagen = Boolean(item.imagen) && falloSrc !== item.imagen
  const etiquetaAria = `${item.nombre}: ${item.inicioCorto} a ${item.finCorto}, duración ${item.duracion.texto}`
  const topPx = 8 + item.nivelMiniatura * ALTURA_NIVEL_MINIATURA_PX
  const altoGuiaPx = Math.max(8, BASE_MINIATURAS_PX - topPx - 40)

  return (
    <div
      className="absolute"
      style={{ left: `${item.inicioPct}%`, top: `${topPx}px`, transform: 'translateX(-50%)', zIndex: seleccionado ? 30 : activo ? 20 : 10 }}
    >
      <button
        type="button"
        onClick={() => onSelect(item.id)}
        aria-label={`Seleccionar miniatura de ${etiquetaAria}`}
        aria-pressed={seleccionado}
        title={`${item.nombre} (${item.inicioCorto})`}
        className={`group relative w-10 h-10 overflow-hidden border bg-card flex items-center justify-center font-mono text-xs font-semibold uppercase transition-colors ${
          seleccionado
            ? 'border-primary ring-2 ring-primary text-primary'
            : activo
              ? 'border-primary/80 text-primary bg-primary/15'
              : 'border-border text-secondary-foreground hover:border-primary hover:text-primary'
        }`}
      >
        {mostrarImagen ? (
          <img
            src={item.imagen}
            alt=""
            loading="lazy"
            onError={() => setFalloSrc(item.imagen)}
            className="w-full h-full object-cover grayscale group-hover:grayscale-0"
          />
        ) : (
          <span>{item.iniciales}</span>
        )}
      </button>
      <div
        aria-hidden="true"
        className={`mx-auto w-px ${seleccionado || activo ? 'bg-primary/70' : 'bg-border'}`}
        style={{ height: `${altoGuiaPx}px` }}
      />
    </div>
  )
}

function ImagenDetalleConflicto({ item }) {
  const [falloSrc, setFalloSrc] = useState(null)
  const mostrarImagen = Boolean(item.imagen) && falloSrc !== item.imagen

  if (!mostrarImagen) {
    return (
      <div
        role="img"
        aria-label={`${item.nombre}. Sin fotografía disponible`}
        className="w-full h-64 sm:h-72 bg-muted border border-border flex flex-col items-center justify-center gap-2 px-4 text-center"
      >
        <span className="font-heading text-4xl text-primary tracking-widest uppercase">{item.iniciales}</span>
        <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider">{item.nombre}</span>
      </div>
    )
  }

  return (
    <div className="w-full h-64 sm:h-72 bg-muted border border-border overflow-hidden">
      <img
        src={item.imagen}
        alt={item.nombre}
        onError={() => setFalloSrc(item.imagen)}
        className="w-full h-full object-cover grayscale hover:grayscale-0 transition-all duration-300"
      />
    </div>
  )
}

export default function Cronologia({ navigate, mode, conflicts = [], weapons = [] }) {
  const cronologia = useMemo(() => prepararCronologia(conflicts), [conflicts])
  const { items, carriles, sinFecha, escala, secuencia, totalSuperpuestos } = cronologia

  const primerAnio = escala.anioMinimo
  const ultimoAnio = escala.anioMaximo

  const [movimientoReducido, setMovimientoReducido] = useState(leerMovimientoReducido)
  const [crecidas, setCrecidas] = useState(leerMovimientoReducido)
  const [seleccionadoId, setSeleccionadoId] = useState(null)
  const [reproduciendo, setReproduciendo] = useState(false)
  const [anioCursor, setAnioCursor] = useState(null)
  const [progresoFraccional, setProgresoFraccional] = useState(null)

  const inicioAnimacionRef = useRef(null)
  const anioInicialAnimacionRef = useRef(primerAnio)
  const detalleRef = useRef(null)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const actualizar = evento => {
      setMovimientoReducido(evento.matches)
      if (evento.matches) {
        setReproduciendo(false)
        setCrecidas(true)
      }
    }
    media.addEventListener?.('change', actualizar)
    return () => media.removeEventListener?.('change', actualizar)
  }, [])

  useEffect(() => {
    if (movimientoReducido || crecidas || typeof requestAnimationFrame !== 'function') return undefined
    const frame = requestAnimationFrame(() => setCrecidas(true))
    return () => cancelAnimationFrame(frame)
  }, [movimientoReducido, crecidas])

  const anioActual =
    anioCursor !== null && anioCursor >= primerAnio && anioCursor <= ultimoAnio
      ? anioCursor
      : primerAnio

  useEffect(() => {
    if (!reproduciendo || movimientoReducido) return undefined
    const rangoAnios = Math.max(1, ultimoAnio - primerAnio)
    const fraccionInicial = (anioInicialAnimacionRef.current - primerAnio) / rangoAnios
    const duracionRestanteMs = Math.max(400, (1 - fraccionInicial) * DURACION_REPRODUCCION_MS)
    inicioAnimacionRef.current = performance.now()

    let rafId
    const avanzar = ahora => {
      const transcurrido = ahora - inicioAnimacionRef.current
      const avance = Math.min(1, transcurrido / duracionRestanteMs)
      const anioInterpolado = anioInicialAnimacionRef.current + avance * (ultimoAnio - anioInicialAnimacionRef.current)
      setProgresoFraccional(anioInterpolado)
      setAnioCursor(Math.round(anioInterpolado))

      if (avance < 1) {
        rafId = requestAnimationFrame(avanzar)
      } else {
        setProgresoFraccional(null)
        setAnioCursor(ultimoAnio)
        setReproduciendo(false)
      }
    }

    rafId = requestAnimationFrame(avanzar)
    return () => cancelAnimationFrame(rafId)
  }, [reproduciendo, movimientoReducido, primerAnio, ultimoAnio])

  const activosEnAnio = useMemo(
    () => conflictosActivosEn(items, anioActual),
    [items, anioActual]
  )
  const idsActivos = useMemo(() => new Set(activosEnAnio.map(item => item.id)), [activosEnAnio])

  const conflictoSeleccionado = useMemo(
    () => items.find(item => item.id === seleccionadoId) ?? items[0] ?? null,
    [items, seleccionadoId]
  )

  const armasDelSeleccionado = useMemo(() => {
    if (!conflictoSeleccionado) return []
    const ids = new Set(conflictoSeleccionado.armasIds)
    return weapons.filter(
      arma =>
        ids.has(String(arma._id)) ||
        ids.has(String(arma.id)) ||
        (arma.eventos ?? []).some(ev => String(ev.id_evento) === conflictoSeleccionado.id)
    )
  }, [conflictoSeleccionado, weapons])

  const anioParaCursorVisual = reproduciendo && progresoFraccional !== null ? progresoFraccional : anioActual
  const msCursorVisual = useMemo(() => {
    const entero = Math.floor(anioParaCursorVisual)
    const fraccion = anioParaCursorVisual - entero
    const inicioAnio = Date.UTC(entero, 0, 1)
    const finAnio = Date.UTC(entero + 1, 0, 1)
    return inicioAnio + fraccion * (finAnio - inicioAnio)
  }, [anioParaCursorVisual])

  const cursorPct = fechaAPorcentaje(msCursorVisual, escala)

  function seleccionarConflicto(id, desplazarAlDetalle = false) {
    setSeleccionadoId(id)
    if (desplazarAlDetalle && detalleRef.current) {
      detalleRef.current.scrollIntoView({ behavior: movimientoReducido ? 'auto' : 'smooth', block: 'nearest' })
    }
  }

  function alternarReproduccion() {
    if (movimientoReducido || !items.length) return
    if (reproduciendo) {
      setReproduciendo(false)
      setProgresoFraccional(null)
      return
    }
    const baseAnio = anioActual >= ultimoAnio ? primerAnio : anioActual
    anioInicialAnimacionRef.current = baseAnio
    setAnioCursor(baseAnio)
    setProgresoFraccional(baseAnio)
    setReproduciendo(true)
  }

  function cambiarAnioManual(evento) {
    const nuevoAnio = Number(evento.target.value)
    setReproduciendo(false)
    setProgresoFraccional(null)
    anioInicialAnimacionRef.current = nuevoAnio
    setAnioCursor(nuevoAnio)
  }

  const periodoCubierto = items.length ? `${primerAnio} — ${ultimoAnio}` : 'Sin período registrado'

  return (
    <main className="min-h-screen bg-background bg-grid pt-14 overflow-x-clip">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* a) Encabezado */}
        <header className="space-y-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-primary mb-2">
              Trazabilidad histórica · {mode === 'online' ? 'Catálogo conectado a la API' : mode === 'loading' ? 'Comprobando conexión…' : 'Datos locales de presentación'}
            </p>
            <h1 className="font-heading text-3xl sm:text-5xl font-bold uppercase tracking-wide">
              Cronología de conflictos
            </h1>
            <p className="mt-3 text-secondary-foreground max-w-3xl text-sm sm:text-base">
              Visualización comparada de la duración, simultaneidad y secuencia de los conflictos documentados en el catálogo.
            </p>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-card border border-border px-4 py-3.5">
              <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Total de conflictos</dt>
              <dd className="mt-1 font-mono text-2xl font-bold text-primary uppercase">
                {conflicts.length}
                {sinFecha.length > 0 && (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    ({items.length} con fecha · {sinFecha.length} sin fecha)
                  </span>
                )}
              </dd>
            </div>
            <div className="bg-card border border-border px-4 py-3.5">
              <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Período cubierto</dt>
              <dd className="mt-1 font-mono text-2xl font-bold text-foreground uppercase">{periodoCubierto}</dd>
            </div>
            <div className="bg-card border border-border px-4 py-3.5">
              <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Con superposición</dt>
              <dd className="mt-1 font-mono text-2xl font-bold text-primary uppercase">
                {totalSuperpuestos} <span className="text-xs font-normal text-muted-foreground">conflictos simultáneos</span>
              </dd>
            </div>
          </dl>
        </header>

        {items.length === 0 ? (
          <section className="bg-card border border-border p-8 text-center">
            <p className="font-mono text-xs uppercase tracking-widest text-secondary-foreground">
              No hay conflictos con fecha de inicio válida para graficar en la línea de tiempo.
            </p>
          </section>
        ) : (
          <>
            {/* Vista horizontal >= 640px: b) Miniaturas, c) Línea de tiempo, d) Barras Gantt */}
            <section
              aria-label="Diagrama temporal de conflictos"
              className="hidden sm:block bg-card border border-border p-4 lg:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3 font-mono text-xs uppercase tracking-wider text-muted-foreground">
                <span>Escala decenal UTC ({escala.anioInicio} – {escala.anioFin})</span>
                <span className="flex items-center gap-4">
                  <span><span className="text-primary">●</span> Inicio</span>
                  <span><span className="text-primary">◆</span> Fin</span>
                  <span className="inline-block w-5 border-t border-dashed border-primary align-middle" /> En curso
                </span>
              </div>

              <div className="overflow-x-auto pb-3">
                <div className="relative min-w-[920px] px-8 pt-2 pb-4">
                  <div className="relative">
                    {/* Guías verticales por década y cursor de reproducción */}
                    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 bottom-0">
                      {escala.decadas.map(decada => (
                        <div
                          key={decada.anio}
                          className="absolute top-52 bottom-0 border-l border-border/60"
                          style={{ left: `${decada.porcentaje}%` }}
                        />
                      ))}
                      <div
                        className="absolute top-48 bottom-0 w-0.5 bg-primary/90 z-30"
                        style={{ left: `${cursorPct}%` }}
                      >
                        <span
                          className="absolute -top-6 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground font-mono text-[11px] font-bold px-1.5 py-0.5 uppercase tracking-wider whitespace-nowrap"
                        >
                          {anioActual}
                        </span>
                      </div>
                    </div>

                    {/* b) Elementos visuales arriba de la línea: miniaturas escalonadas */}
                    <div
                      aria-label="Miniaturas por inicio de conflicto"
                      className="relative w-full"
                      style={{ height: `${BASE_MINIATURAS_PX}px` }}
                    >
                      {items.map(item => (
                        <MiniaturaConflicto
                          key={item.id}
                          item={item}
                          seleccionado={conflictoSeleccionado?.id === item.id}
                          activo={idsActivos.has(item.id)}
                          onSelect={id => seleccionarConflicto(id)}
                        />
                      ))}
                    </div>

                    {/* c) La línea de tiempo horizontal con marcas por década, ● inicio y ◆ fin */}
                    <div className="relative h-14 flex items-center" aria-label="Eje horizontal por décadas">
                      <div className="w-full border-t-2 border-primary/50 relative">
                        {escala.decadas.map(decada => (
                          <div
                            key={decada.anio}
                            className="absolute -top-2 flex flex-col items-center"
                            style={{ left: `${decada.porcentaje}%`, transform: 'translateX(-50%)' }}
                          >
                            <span className="w-0.5 h-3.5 bg-primary/70 block" />
                            <span className="mt-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                              {decada.anio}
                            </span>
                          </div>
                        ))}

                        {items.map(item => {
                          const seleccionado = conflictoSeleccionado?.id === item.id
                          const resumenAria = `${item.nombre}, ${item.inicioCorto} a ${item.finCorto}, duración ${item.duracion.texto}`
                          return (
                            <div key={`hitos-${item.id}`}>
                              <button
                                type="button"
                                onClick={() => seleccionarConflicto(item.id)}
                                aria-label={`Inicio de ${resumenAria}`}
                                title={`Inicio ${item.nombre}: ${item.inicioCorto}`}
                                style={{ left: `${item.inicioPct}%`, transform: 'translate(-50%, -50%)' }}
                                className={`group absolute top-0 z-20 w-5 h-5 flex items-center justify-center font-mono text-xs leading-none ${
                                  seleccionado ? 'text-primary scale-125' : 'text-primary/80 hover:text-primary'
                                }`}
                              >
                                <span aria-hidden="true">●</span>
                                <span
                                  role="tooltip"
                                  className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 absolute -top-8 left-1/2 -translate-x-1/2 bg-background border border-primary px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-foreground whitespace-nowrap z-40"
                                >
                                  ● {item.inicioCorto} · {item.nombre}
                                </span>
                              </button>

                              {!item.enCurso && (
                                <button
                                  type="button"
                                  onClick={() => seleccionarConflicto(item.id)}
                                  aria-label={`Fin de ${resumenAria}`}
                                  title={`Fin ${item.nombre}: ${item.finCorto}`}
                                  style={{ left: `${item.finPct}%`, transform: 'translate(-50%, -50%)' }}
                                  className={`group absolute top-0 z-20 w-5 h-5 flex items-center justify-center font-mono text-xs leading-none ${
                                    seleccionado ? 'text-primary scale-125' : 'text-secondary-foreground hover:text-primary'
                                  }`}
                                >
                                  <span aria-hidden="true">◆</span>
                                  <span
                                    role="tooltip"
                                    className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 absolute -top-8 left-1/2 -translate-x-1/2 bg-background border border-primary px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-foreground whitespace-nowrap z-40"
                                  >
                                    ◆ {item.finCorto} · {item.nombre}
                                  </span>
                                </button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>

                    {/* d) Barras por carril (Gantt) */}
                    <div className="mt-4 space-y-3" role="list" aria-label="Carriles de conflictos sin superposición">
                      {carriles.map((fila, indiceCarril) => (
                        <div
                          key={`carril-${indiceCarril}`}
                          role="listitem"
                          aria-label={`Carril ${indiceCarril + 1}`}
                          className="relative h-28 bg-background/60 border border-border/60"
                        >
                          <span className="pointer-events-none absolute left-2 top-1.5 font-mono text-[10px] uppercase tracking-widest text-primary/70">
                            Carril {indiceCarril + 1}
                          </span>
                          {/* Riel central del carril */}
                          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-border/50" />

                          {fila.map((item, idxEnFila) => {
                            const seleccionado = conflictoSeleccionado?.id === item.id
                            const activo = idsActivos.has(item.id)
                            const etiquetaAria = `${item.nombre}: ${item.inicioCorto} a ${item.finCorto}, duración ${item.duracion.texto}`
                            const slot = idxEnFila % 3
                            const alinearDerecha = item.inicioPct > 70
                            const siguienteMismoSlot = fila[idxEnFila + 3]
                            const maxAnchoEtiquetaPct = alinearDerecha
                              ? Math.max(18, item.finPct - 2)
                              : siguienteMismoSlot
                                ? Math.max(16, siguienteMismoSlot.inicioPct - item.inicioPct - 1.2)
                                : Math.max(18, 99 - item.inicioPct)

                            const posicionEtiquetaStyle =
                              slot === 0
                                ? { top: '6px' }
                                : slot === 1
                                  ? { top: '62px' }
                                  : { top: '84px' }

                            return (
                              <div key={item.id}>
                                {/* Barra proporcional del conflicto sobre el riel del carril */}
                                <div
                                  className="absolute top-9 h-5"
                                  style={{
                                    left: `${item.inicioPct}%`,
                                    width: `max(${item.anchoPct}%, 10px)`,
                                    transform: crecidas ? 'scaleX(1)' : 'scaleX(0)',
                                    transformOrigin: 'left center',
                                    transition: movimientoReducido ? 'none' : 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                                    zIndex: seleccionado ? 25 : activo ? 18 : 12,
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => seleccionarConflicto(item.id)}
                                    aria-label={etiquetaAria}
                                    aria-pressed={seleccionado}
                                    title={`${item.nombre} (${item.inicioCorto} — ${item.finCorto} · ${item.duracion.texto})`}
                                    className={`w-full h-full block border transition-colors ${
                                      item.enCurso ? 'border-dashed' : 'border-solid'
                                    } ${
                                      seleccionado
                                        ? 'bg-primary border-primary ring-1 ring-primary'
                                        : activo
                                          ? 'bg-primary/45 border-primary ring-1 ring-primary/80'
                                          : 'bg-secondary border-primary/50 hover:border-primary hover:bg-primary/25'
                                    }`}
                                  />
                                </div>

                                {/* Etiqueta escalonada dentro del carril con nombre y duración */}
                                <button
                                  type="button"
                                  onClick={() => seleccionarConflicto(item.id)}
                                  tabIndex={-1}
                                  aria-hidden="true"
                                  style={{
                                    ...posicionEtiquetaStyle,
                                    ...(alinearDerecha
                                      ? { right: `${Math.max(0.5, 100 - Math.max(item.finPct, item.inicioPct + 1))}%` }
                                      : { left: `${item.inicioPct}%` }),
                                    maxWidth: `${maxAnchoEtiquetaPct}%`,
                                    zIndex: seleccionado ? 26 : activo ? 19 : 11,
                                  }}
                                  className={`absolute truncate font-mono text-[10px] leading-tight uppercase tracking-wider px-1.5 py-0.5 border transition-colors ${
                                    seleccionado
                                      ? 'bg-primary text-primary-foreground border-primary font-semibold'
                                      : activo
                                        ? 'bg-background text-primary border-primary/70'
                                        : 'bg-background/95 text-secondary-foreground border-border/80 hover:text-primary hover:border-primary/60'
                                  }`}
                                >
                                  {item.nombre} · {item.duracion.enCurso ? `En curso (${item.duracion.texto})` : item.duracion.texto}
                                </button>
                              </div>
                            )
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Vista vertical móvil < 640px */}
            <section
              aria-label="Cronología vertical para pantalla compacta"
              className="sm:hidden space-y-3"
            >
              <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Ordenado por inicio ({escala.anioInicio} – {escala.anioFin})
              </p>
              <ol className="relative border-l-2 border-primary/40 pl-3.5 space-y-3">
                {items.map(item => {
                  const seleccionado = conflictoSeleccionado?.id === item.id
                  const activo = idsActivos.has(item.id)
                  const etiquetaAria = `${item.nombre}: ${item.inicioCorto} a ${item.finCorto}, duración ${item.duracion.texto}`
                  return (
                    <li key={`movil-${item.id}`} className="relative min-w-0">
                      <span
                        aria-hidden="true"
                        className={`absolute -left-[1.15rem] top-4 w-2.5 h-2.5 border ${
                          seleccionado || activo ? 'bg-primary border-primary' : 'bg-background border-primary/60'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => seleccionarConflicto(item.id, true)}
                        aria-label={etiquetaAria}
                        aria-pressed={seleccionado}
                        className={`w-full text-left bg-card border p-3.5 space-y-2.5 min-w-0 transition-colors ${
                          item.enCurso ? 'border-dashed' : 'border-solid'
                        } ${
                          seleccionado
                            ? 'border-primary ring-1 ring-primary'
                            : activo
                              ? 'border-primary/80 bg-primary/10'
                              : 'border-border'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <h2 className="font-heading text-lg uppercase leading-snug break-words min-w-0">
                            {item.nombre}
                          </h2>
                          <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-primary border border-primary/40 px-1.5 py-0.5">
                            C{item.carril + 1}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] uppercase tracking-wider text-secondary-foreground break-words">
                          <span className="text-primary">●</span> {item.inicioCorto}{' '}
                          <span className="text-muted-foreground mx-1">→</span>
                          {item.enCurso ? (
                            <span className="text-primary">En curso</span>
                          ) : (
                            <>
                              <span className="text-primary">◆</span> {item.finCorto}
                            </>
                          )}
                        </p>
                        <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                          Duración: <span className="text-foreground">{item.duracion.texto}</span>
                        </p>
                        <div className="w-full h-2 bg-muted relative overflow-hidden" aria-hidden="true">
                          <div
                            className={`absolute top-0 bottom-0 ${
                              item.enCurso ? 'bg-primary/60 border border-dashed border-primary' : 'bg-primary'
                            }`}
                            style={{
                              left: `${item.inicioPct}%`,
                              width: `max(${item.anchoPct}%, 6px)`,
                            }}
                          />
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </section>

            {/* e) Control "Reproducir" */}
            <section
              aria-label="Control de reproducción por año"
              className="bg-card border border-border p-4 sm:p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={alternarReproduccion}
                    disabled={movimientoReducido || primerAnio === ultimoAnio}
                    className="bg-primary text-primary-foreground font-mono text-xs font-semibold uppercase tracking-widest px-4 py-2.5 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {reproduciendo ? 'Pausar' : 'Reproducir'}
                  </button>
                  {reproduciendo && (
                    <button
                      type="button"
                      onClick={() => {
                        setReproduciendo(false)
                        setProgresoFraccional(null)
                      }}
                      className="border border-border text-secondary-foreground hover:border-primary hover:text-primary font-mono text-xs uppercase tracking-widest px-3 py-2.5"
                    >
                      Detener
                    </button>
                  )}
                  <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                    Año seleccionado:{' '}
                    <span className="text-lg font-bold text-primary ml-1 tabular-nums">{anioActual}</span>
                  </div>
                </div>

                <div role="status" aria-live="polite" className="font-mono text-xs uppercase tracking-wider text-foreground">
                  Conflictos activos: <span className="text-primary font-bold">{activosEnAnio.length}</span>
                </div>
              </div>

              <div>
                <label htmlFor="selector-anio-cronologia" className="block font-mono text-xs uppercase tracking-widest text-muted-foreground mb-2">
                  Explorar año en la cronología ({primerAnio} – {ultimoAnio})
                </label>
                <input
                  id="selector-anio-cronologia"
                  type="range"
                  min={primerAnio}
                  max={ultimoAnio}
                  step={1}
                  value={anioActual}
                  onChange={cambiarAnioManual}
                  className="w-full accent-[#c9a227] cursor-pointer"
                />
                <div className="flex justify-between font-mono text-[11px] text-muted-foreground uppercase mt-1">
                  <span>{primerAnio}</span>
                  <span>{Math.round((primerAnio + ultimoAnio) / 2)}</span>
                  <span>{ultimoAnio}</span>
                </div>
              </div>

              {movimientoReducido && (
                <p className="font-mono text-xs text-muted-foreground">
                  Reproducción automática desactivada por preferencia de movimiento reducido. Usa el control deslizante para recorrer los años.
                </p>
              )}

              <div className="border-t border-border pt-3">
                {activosEnAnio.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {activosEnAnio.map(activo => (
                      <button
                        key={`activo-${activo.id}`}
                        type="button"
                        onClick={() => seleccionarConflicto(activo.id)}
                        className={`font-mono text-xs uppercase tracking-wider px-2.5 py-1 border transition-colors ${
                          conflictoSeleccionado?.id === activo.id
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-primary/50 bg-primary/10 text-primary hover:bg-primary/20'
                        }`}
                      >
                        {activo.nombre}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                    Ningún conflicto registrado activo en {anioActual}.
                  </p>
                )}
              </div>
            </section>

            {/* f) Panel de detalle del conflicto seleccionado */}
            {conflictoSeleccionado && (
              <section
                ref={detalleRef}
                aria-labelledby="titulo-detalle-conflicto"
                className="bg-card border border-border p-5 sm:p-8 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
                  <div>
                    <p className="font-mono text-xs uppercase tracking-widest text-primary mb-1">
                      Ficha cronológica · Carril {conflictoSeleccionado.carril + 1}
                    </p>
                    <h2 id="titulo-detalle-conflicto" className="font-heading text-2xl sm:text-4xl font-bold uppercase tracking-wide">
                      {conflictoSeleccionado.nombre}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate({ view: 'encyclopedia', conflict: conflictoSeleccionado.id })}
                    className="bg-primary text-primary-foreground font-mono text-xs font-semibold uppercase tracking-widest px-4 py-3 hover:bg-primary/90 shrink-0"
                  >
                    Ver en la Enciclopedia
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-5 space-y-4 min-w-0">
                    <ImagenDetalleConflicto key={conflictoSeleccionado.id} item={conflictoSeleccionado} />
                    {conflictoSeleccionado.descripcion && (
                      <p className="text-sm text-secondary-foreground leading-relaxed">
                        {conflictoSeleccionado.descripcion}
                      </p>
                    )}
                  </div>

                  <div className="lg:col-span-7 space-y-6 min-w-0">
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-background/60 border border-border p-4">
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
                        <dd className="mt-1 font-mono text-sm text-primary uppercase">
                          {conflictoSeleccionado.duracion.enCurso
                            ? `En curso · ${conflictoSeleccionado.duracion.texto}`
                            : conflictoSeleccionado.duracion.texto}{' '}
                          <span className="text-muted-foreground">({conflictoSeleccionado.duracion.textoDias})</span>
                        </dd>
                      </div>
                      <div>
                        <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Teatro de operaciones</dt>
                        <dd className="mt-1 font-mono text-sm text-foreground break-words">
                          {conflictoSeleccionado.teatro || 'No especificado'}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Facciones beligerantes</dt>
                        <dd className="mt-1.5 flex flex-wrap gap-2">
                          {conflictoSeleccionado.facciones.length > 0 ? (
                            conflictoSeleccionado.facciones.map(faccion => (
                              <span
                                key={faccion}
                                className="border border-border bg-card px-2.5 py-1 font-mono text-xs uppercase tracking-wider text-secondary-foreground"
                              >
                                {faccion}
                              </span>
                            ))
                          ) : (
                            <span className="font-mono text-xs text-muted-foreground">Sin facciones registradas</span>
                          )}
                        </dd>
                      </div>
                    </dl>

                    {/* Armas involucradas */}
                    <div className="space-y-2.5">
                      <h3 className="font-mono text-xs uppercase tracking-widest text-primary">
                        Armas involucradas ({armasDelSeleccionado.length})
                      </h3>
                      {armasDelSeleccionado.length > 0 ? (
                        <ul className="flex flex-wrap gap-2">
                          {armasDelSeleccionado.map(arma => (
                            <li key={arma._id || arma.id}>
                              <button
                                type="button"
                                onClick={() => navigate({ view: 'weapon', id: arma._id || arma.id })}
                                className="border border-border bg-background hover:border-primary text-primary underline font-mono text-xs px-3 py-1.5 uppercase tracking-wider transition-colors text-left"
                              >
                                {arma.nombre || arma.name}
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="font-mono text-xs text-muted-foreground uppercase">
                          Sin armamento asociado en el catálogo público.
                        </p>
                      )}
                    </div>

                    {/* Superposiciones con otros conflictos */}
                    <div className="space-y-2.5">
                      <h3 className="font-mono text-xs uppercase tracking-widest text-primary">
                        Superposiciones temporales ({conflictoSeleccionado.superposiciones.length})
                      </h3>
                      {conflictoSeleccionado.superposiciones.length > 0 ? (
                        <ul className="divide-y divide-border border border-border bg-background/50">
                          {conflictoSeleccionado.superposiciones.map(coincidencia => (
                            <li key={coincidencia.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => seleccionarConflicto(coincidencia.id)}
                                className="font-mono text-xs uppercase tracking-wider text-foreground hover:text-primary underline text-left"
                              >
                                {coincidencia.nombre}
                              </button>
                              <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                                Coincidieron <strong className="text-primary">{coincidencia.textoDias}</strong>{' '}
                                ({coincidencia.inicioComunCorto} – {coincidencia.finComunCorto})
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="font-mono text-xs text-muted-foreground uppercase">
                          No se superpuso temporalmente con ningún otro conflicto del catálogo.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* g) Secuencia de eventos */}
            <section aria-labelledby="titulo-secuencia-eventos" className="bg-card border border-border p-5 sm:p-8 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-4">
                <div>
                  <p className="font-mono text-xs uppercase tracking-widest text-primary mb-1">Registro cronológico lineal</p>
                  <h2 id="titulo-secuencia-eventos" className="font-heading text-2xl sm:text-3xl font-bold uppercase tracking-wide">
                    Secuencia de eventos
                  </h2>
                </div>
                <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                  {secuencia.length} hitos ordenados
                </span>
              </div>

              <ol className="divide-y divide-border border border-border bg-background/40">
                {secuencia.map(evento => {
                  const esInicio = evento.tipo === 'inicio'
                  const seleccionado = conflictoSeleccionado?.id === evento.conflictoId
                  return (
                    <li key={evento.id}>
                      <button
                        type="button"
                        onClick={() => seleccionarConflicto(evento.conflictoId, true)}
                        className={`w-full px-3.5 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left transition-colors ${
                          seleccionado ? 'bg-primary/15' : 'hover:bg-muted/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                          <span
                            className={`shrink-0 font-mono text-[11px] font-semibold uppercase tracking-widest px-2 py-0.5 border ${
                              esInicio
                                ? 'border-primary/60 bg-primary/15 text-primary'
                                : 'border-border bg-secondary text-secondary-foreground'
                            }`}
                          >
                            {esInicio ? '● Inicio' : '◆ Fin'}
                          </span>
                          <span className="font-mono text-xs sm:text-sm uppercase tracking-wider text-foreground break-words">
                            {evento.etiqueta}
                          </span>
                        </div>
                        <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground shrink-0 tabular-nums">
                          {evento.fechaCorta} <span className="hidden md:inline">({evento.fechaLarga})</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </section>
          </>
        )}

        {/* Conflictos sin fecha registrada */}
        {sinFecha.length > 0 && (
          <section aria-labelledby="titulo-sin-fecha" className="bg-card border border-border p-5 sm:p-6 space-y-3">
            <h2 id="titulo-sin-fecha" className="font-heading text-xl uppercase tracking-wide text-secondary-foreground">
              Sin fecha registrada ({sinFecha.length})
            </h2>
            <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider">
              Registros excluidos de la escala gráfica por no contar con una fecha de inicio válida.
            </p>
            <ul className="divide-y divide-border border border-border bg-background/40">
              {sinFecha.map(item => (
                <li key={item.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono text-xs uppercase tracking-wider text-foreground">{item.nombre}</span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                      Sin fecha registrada
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate({ view: 'encyclopedia', conflict: item.id })}
                      className="font-mono text-xs uppercase tracking-wider text-primary underline"
                    >
                      Ver en la Enciclopedia
                    </button>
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
