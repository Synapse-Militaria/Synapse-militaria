import { useCallback, useEffect, useRef, useState } from 'react'
import WorldMap from '../components/WorldMap'
import {
  ubicacionDe, armasDePais, conflictosDePais, aniosConflicto, urlBandera, etiquetaPin, nombreCorto,
  codigoRuta, paisPorCodigo, formatearCoordenadas, estadoCarga, saltaCarga, DURACION_CARGA,
  PESTANAS_EXPEDIENTE, siguientePestana, papelesDePais, fuentesDePais, resumenPais,
} from '../utils/mapa'

const prefiereSinMovimiento = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

// Esquinas tipo visor alrededor de un recuadro. Solo decoración.
function Esquinas({ className = 'border-primary/60' }) {
  const base = `pointer-events-none absolute size-5 ${className}`
  return <span aria-hidden="true">
    <span className={`${base} left-2 top-2 border-l-2 border-t-2`} />
    <span className={`${base} right-2 top-2 border-r-2 border-t-2`} />
    <span className={`${base} bottom-2 left-2 border-b-2 border-l-2`} />
    <span className={`${base} bottom-2 right-2 border-b-2 border-r-2`} />
  </span>
}

// Reloj UTC en su propio componente para que su tictac no vuelva a dibujar el mapa.
function Reloj() {
  const [hora, setHora] = useState('')
  useEffect(() => {
    const actualizar = () => setHora(new Date().toISOString().slice(11, 19))
    const primera = setTimeout(actualizar, 0)
    const intervalo = setInterval(actualizar, 1000)
    return () => { clearTimeout(primera); clearInterval(intervalo) }
  }, [])
  return <span>UTC {hora || '--:--:--'}</span>
}

// Pantalla de carga de unos 1,5 s al elegir un país. Es solo ambientación: no muestra datos.
// Se salta con clic, Enter o Escape; con prefers-reduced-motion no se muestra.
export function CargaExpediente({ pais, onTerminar }) {
  const [ms, setMs] = useState(0)
  const caja = useRef(null)
  const terminado = useRef(false)
  const alTerminar = useRef(onTerminar)
  useEffect(() => { alTerminar.current = onTerminar })

  const terminar = useCallback(() => {
    if (terminado.current) return
    terminado.current = true
    alTerminar.current()
  }, [])

  useEffect(() => {
    caja.current?.focus()
    let marco
    let inicio
    const paso = tiempo => {
      inicio ??= tiempo
      const transcurrido = tiempo - inicio
      setMs(transcurrido)
      if (transcurrido >= DURACION_CARGA) terminar()
      else marco = requestAnimationFrame(paso)
    }
    marco = requestAnimationFrame(paso)
    const tecla = event => {
      if (!saltaCarga(event.key)) return
      event.preventDefault()
      terminar()
    }
    window.addEventListener('keydown', tecla)
    return () => { cancelAnimationFrame(marco); window.removeEventListener('keydown', tecla) }
  }, [terminar])

  const { lineas, activa, progreso, terminado: completo } = estadoCarga(ms, pais.nombre)
  return <div ref={caja} role="dialog" aria-modal="true" aria-label={`Abriendo el expediente de ${pais.nombre}`} tabIndex={-1} onClick={terminar} className="fixed inset-0 z-[60] grid cursor-pointer place-items-center bg-background/75 px-4 outline-none">
    <div aria-hidden="true" className="hud-lineas absolute inset-0" />
    <div className="relative w-full max-w-lg border border-primary/40 bg-card/95 p-6 font-mono text-xs shadow-2xl sm:text-sm">
      <Esquinas />
      {lineas.map((texto, indice) => <p key={indice} aria-hidden="true" className={`min-h-[1.6em] break-words tracking-wider ${indice === lineas.length - 1 ? 'text-green-400' : 'text-primary'} ${indice === activa && !completo ? 'hud-cursor' : ''}`}>{texto}</p>)}
      <div role="progressbar" aria-label="Progreso de la carga" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progreso * 100)} className="mt-4 h-1.5 bg-muted">
        <div className="h-full bg-primary" style={{ width: `${progreso * 100}%` }} />
      </div>
      <p className="mt-3 text-[10px] uppercase tracking-widest text-muted-foreground">Clic, Enter o Escape para saltar</p>
    </div>
  </div>
}

function BanderaGrande({ pais }) {
  const [fallo, setFallo] = useState(false)
  const url = urlBandera(pais, 320)
  if (url && !fallo) return <img src={url} alt={`Bandera de ${pais.nombre}`} width={160} onError={() => setFallo(true)} className="h-auto w-40 border border-border shadow-lg" />
  return <span role="img" aria-label={`Bandera de ${pais.nombre}`} className="grid h-[107px] w-40 place-items-center border border-primary/50 bg-primary/10 font-mono text-3xl font-semibold tracking-widest text-primary">{etiquetaPin(pais)}</span>
}

function Dato({ etiqueta, children }) {
  return <div className="min-w-0 border-l-2 border-primary/40 pl-3">
    <dt className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{etiqueta}</dt>
    <dd className="mt-0.5 break-words text-sm text-foreground">{children}</dd>
  </div>
}

function Seccion({ titulo, children }) {
  return <section className="border-t border-border px-5 py-6 sm:px-8">
    <h2 className="mb-4 font-heading text-xl font-semibold uppercase tracking-wide">{titulo}</h2>
    {children}
  </section>
}

const claseFila = 'flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border border-transparent px-3 py-2 text-left hover:border-primary/40 hover:bg-muted'
const SIN_REGISTRO = 'Sin registro'

// Pestañas del expediente (patrón de pestañas de WAI-ARIA con activación automática).
function Pestanas({ activa, onCambiar }) {
  const botones = useRef([])
  function alPulsarTecla(event, indice) {
    const siguiente = siguientePestana(indice, event.key)
    if (siguiente === null) return
    event.preventDefault()
    onCambiar(PESTANAS_EXPEDIENTE[siguiente].id)
    botones.current[siguiente]?.focus()
  }
  return <div role="tablist" aria-label="Secciones del expediente" className="flex flex-wrap border-t border-border px-3 sm:px-6">
    {PESTANAS_EXPEDIENTE.map(({ id, etiqueta }, indice) => {
      const seleccionada = id === activa
      return <button
        key={id}
        ref={elemento => { botones.current[indice] = elemento }}
        type="button"
        role="tab"
        id={`pestana-${id}`}
        aria-selected={seleccionada}
        aria-controls={`panel-${id}`}
        tabIndex={seleccionada ? 0 : -1}
        onClick={() => onCambiar(id)}
        onKeyDown={event => alPulsarTecla(event, indice)}
        className={`-mb-px border-b-2 px-2.5 py-3 font-mono text-[11px] uppercase tracking-wider transition-colors sm:px-4 sm:text-xs sm:tracking-widest ${seleccionada ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
      >{etiqueta}</button>
    })}
  </div>
}

function Panel({ id, activa, children }) {
  return <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`pestana-${id}`} tabIndex={0} hidden={id !== activa} className="border-t border-border outline-none">
    {children}
  </div>
}

function PanelPais({ pais, weapons, conflicts, navigate }) {
  const papeles = papelesDePais(pais, weapons, conflicts)
  const fuentes = fuentesDePais(pais)
  return <>
    <dl className="grid grid-cols-1 gap-4 px-5 py-6 min-[420px]:grid-cols-2 sm:px-8 lg:grid-cols-4">
      <Dato etiqueta="Tipo de facción">{pais.tipo_faccion || SIN_REGISTRO}</Dato>
      <Dato etiqueta="Región">{pais.region || SIN_REGISTRO}</Dato>
      <Dato etiqueta="Año de fundación">{pais.anio_fundacion ?? SIN_REGISTRO}</Dato>
      <Dato etiqueta="Existe actualmente">{pais.existe_actualmente === false ? 'No' : 'Sí'}</Dato>
    </dl>
    <Seccion titulo="Historia">
      {pais.historia ? <p className="max-w-3xl leading-relaxed text-secondary-foreground">{pais.historia}</p> : <p className="text-sm text-muted-foreground">Sin historia registrada</p>}
    </Seccion>
    <Seccion titulo={`Papel en los conflictos (${papeles.length})`}>
      {!papeles.length ? <p className="text-sm text-muted-foreground">Sin conflictos registrados para este país.</p> : <ul className="space-y-4">
        {papeles.map(({ conflicto, papel }) => <li key={conflicto._id} className="border-l-2 border-primary/40 pl-3">
          <button type="button" onClick={() => navigate({ view: 'encyclopedia', conflict: conflicto._id })} className="text-left hover:text-primary">
            <span className="font-heading text-base font-semibold uppercase tracking-wide">{conflicto.nombre_conflicto}</span>
            <span className="ml-2 font-mono text-xs text-muted-foreground">{aniosConflicto(conflicto)}</span>
          </button>
          <p className={`mt-1 text-sm ${papel ? 'text-secondary-foreground' : 'text-muted-foreground'}`}>{papel || 'Sin registro del papel de este país en este conflicto.'}</p>
        </li>)}
      </ul>}
    </Seccion>
    <Seccion titulo="Fuentes">
      {!fuentes.length ? <p className="text-sm text-muted-foreground">Sin fuentes registradas</p> : <ul className="space-y-1.5 text-sm">
        {fuentes.map((fuente, indice) => <li key={indice} className="break-words">
          {fuente.url ? <a href={fuente.url} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline">{fuente.titulo}</a> : <span className="text-secondary-foreground">{fuente.titulo}</span>}
        </li>)}
      </ul>}
    </Seccion>
  </>
}

function PanelArmas({ pais, weapons, conflicts, navigate }) {
  const armas = armasDePais(pais, weapons)
  const usados = conflictosDePais(pais, weapons, conflicts)
  if (!armas.length) return <p className="px-5 py-6 text-sm text-secondary-foreground sm:px-8">Este país todavía no tiene armas registradas en el catálogo.</p>
  return <>
    <Seccion titulo={`Armas de origen (${armas.length})`}>
      <ul className="space-y-1">
        {armas.map(arma => <li key={arma._id}>
          <button type="button" onClick={() => navigate({ view: 'weapon', id: arma.id })} className={claseFila}>
            <span className="min-w-0 text-sm text-foreground">{arma.nombre}</span>
            <span className="font-mono text-xs text-muted-foreground">{[arma.tipo_arma, arma.anio_creacion ?? 's. f.'].filter(Boolean).join(' · ')}</span>
          </button>
        </li>)}
      </ul>
    </Seccion>
    <Seccion titulo={`Conflictos donde se usaron (${usados.length})`}>
      {!usados.length ? <p className="text-sm text-muted-foreground">Sus armas no tienen conflictos registrados.</p> : <ul className="space-y-1">
        {usados.map(({ conflicto, cantidadArmas }) => <li key={conflicto._id}>
          <button type="button" onClick={() => navigate({ view: 'encyclopedia', conflict: conflicto._id })} className={claseFila}>
            <span className="min-w-0 text-sm text-foreground">{conflicto.nombre_conflicto}</span>
            <span className="font-mono text-xs text-muted-foreground">{aniosConflicto(conflicto)} · {cantidadArmas} {cantidadArmas === 1 ? 'arma' : 'armas'} de {pais.nombre}</span>
          </button>
        </li>)}
      </ul>}
    </Seccion>
  </>
}

function EnlaceArma({ arma, navigate }) {
  return <button type="button" onClick={() => navigate({ view: 'weapon', id: arma.id })} className="text-left text-primary underline-offset-2 hover:underline">{arma.nombre}</button>
}

function PanelInformacion({ pais, weapons, conflicts, navigate }) {
  const resumen = resumenPais(pais, weapons, conflicts)
  // Sin armas, todos los datos dicen "Sin registro".
  const hay = resumen.totalArmas > 0
  const guerra = conflicto => conflicto ? `${conflicto.nombre_conflicto} (${aniosConflicto(conflicto)})` : SIN_REGISTRO
  const arma = item => item ? <><EnlaceArma arma={item} navigate={navigate} /> <span className="font-mono text-xs text-muted-foreground">({item.anio_creacion})</span></> : SIN_REGISTRO
  return <div className="px-5 py-6 sm:px-8">
    <p className="mb-5 border border-primary/30 bg-primary/5 px-3 py-2 font-mono text-[11px] uppercase tracking-widest text-primary">Datos calculados a partir del catálogo</p>
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
      <Dato etiqueta="Última guerra registrada">{hay ? guerra(resumen.ultimaGuerra) : SIN_REGISTRO}</Dato>
      <Dato etiqueta="Primera guerra registrada">{hay ? guerra(resumen.primeraGuerra) : SIN_REGISTRO}</Dato>
      <Dato etiqueta="Total de armas">{hay ? resumen.totalArmas : SIN_REGISTRO}</Dato>
      <Dato etiqueta="Total de conflictos">{hay ? resumen.totalConflictos : SIN_REGISTRO}</Dato>
      <Dato etiqueta="Arma más antigua">{hay ? arma(resumen.armaMasAntigua) : SIN_REGISTRO}</Dato>
      <Dato etiqueta="Arma más reciente">{hay ? arma(resumen.armaMasReciente) : SIN_REGISTRO}</Dato>
      <Dato etiqueta="Armas por tipo">{hay ? resumen.armasPorTipo.map(({ tipo, cantidad }) => `${tipo}: ${cantidad}`).join(' · ') : SIN_REGISTRO}</Dato>
      <Dato etiqueta="Arma usada en más conflictos">{hay && resumen.armaMasConflictos ? <><EnlaceArma arma={resumen.armaMasConflictos.arma} navigate={navigate} /> <span className="font-mono text-xs text-muted-foreground">({resumen.armaMasConflictos.cantidad} {resumen.armaMasConflictos.cantidad === 1 ? 'conflicto' : 'conflictos'})</span></> : SIN_REGISTRO}</Dato>
      <Dato etiqueta="Período cubierto">{hay && resumen.periodo ? (resumen.periodo.desde === resumen.periodo.hasta ? resumen.periodo.desde : `${resumen.periodo.desde}–${resumen.periodo.hasta}`) : SIN_REGISTRO}</Dato>
    </dl>
  </div>
}

export function Expediente({ pais, weapons, conflicts, navigate }) {
  const titulo = useRef(null)
  // La pestaña inicial es País; WorldMapPage monta un expediente nuevo (key) al cambiar de país.
  const [pestana, setPestana] = useState('pais')
  // Al abrir el expediente, el foco va al nombre del país.
  useEffect(() => { titulo.current?.focus() }, [pais._id])
  const datos = { pais, weapons, conflicts, navigate }

  return <main className="min-h-screen bg-background bg-grid pt-14 overflow-x-clip">
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <button type="button" onClick={() => navigate({ view: 'map' })} className="font-mono text-xs uppercase tracking-widest text-primary hover:underline">← Volver al mapa</button>
      <article className="relative mt-6 border border-border bg-card">
        <Esquinas />
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-10 py-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
          <span>Expediente · {etiquetaPin(pais)}</span>
          <span aria-hidden="true" className="-rotate-2 border-2 border-accent px-2 py-0.5 font-semibold text-accent-foreground">Clasificado</span>
        </header>
        <div className="flex flex-col gap-5 px-5 py-6 sm:flex-row sm:items-center sm:px-8">
          <BanderaGrande key={pais._id} pais={pais} />
          <div className="min-w-0">
            <p className="mb-1 font-mono text-xs uppercase tracking-widest text-primary">País / facción</p>
            <h1 ref={titulo} tabIndex={-1} className="break-words font-heading text-4xl font-bold uppercase tracking-tight outline-none sm:text-5xl">{pais.nombre}</h1>
          </div>
        </div>
        <Pestanas activa={pestana} onCambiar={setPestana} />
        <Panel id="pais" activa={pestana}><PanelPais {...datos} /></Panel>
        <Panel id="armas" activa={pestana}><PanelArmas {...datos} /></Panel>
        <Panel id="informacion" activa={pestana}><PanelInformacion {...datos} /></Panel>
      </article>
    </div>
  </main>
}

function NoEncontrado({ navigate, cargando }) {
  const titulo = useRef(null)
  useEffect(() => { titulo.current?.focus() }, [cargando])
  return <main className="min-h-screen bg-background bg-grid pt-32 px-6 text-center">
    {cargando ? <p role="status" className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Cargando catálogo…</p> : <>
      <h1 ref={titulo} tabIndex={-1} className="mb-6 font-heading text-3xl uppercase outline-none">País no encontrado</h1>
      <button type="button" onClick={() => navigate({ view: 'map' })} className="font-mono text-xs uppercase tracking-widest text-primary underline">← Volver al mapa</button>
    </>}
  </main>
}

export default function WorldMapPage({ navigate, weapons, countries, conflicts, codigo = '', mode }) {
  const [carga, setCarga] = useState(null)
  const [cursor, setCursor] = useState(null)
  const [codigoPrevio, setCodigoPrevio] = useState(codigo)
  const [enfocar, setEnfocar] = useState('')

  // Al pasar de un expediente al mapa (con "Volver al mapa" o con Atrás), el foco vuelve al pin de ese país.
  if (codigo !== codigoPrevio) {
    if (!codigo && codigoPrevio) setEnfocar(paisPorCodigo(countries, codigoPrevio)?._id ?? '')
    setCodigoPrevio(codigo)
  }

  const abrir = useCallback(pais => {
    setCarga(null)
    navigate({ view: 'map', codigo: codigoRuta(pais) })
  }, [navigate])

  function seleccionar(pais) {
    if (prefiereSinMovimiento()) abrir(pais)
    else setCarga(pais)
  }

  if (codigo) {
    const pais = paisPorCodigo(countries, codigo)
    // key: al entrar a otro país (por ejemplo, con Atrás o Adelante) el expediente vuelve a la pestaña País.
    if (pais) return <Expediente key={pais._id} pais={pais} weapons={weapons} conflicts={conflicts} navigate={navigate} />
    return <NoEncontrado navigate={navigate} cargando={mode === 'loading'} />
  }

  const ubicados = countries.filter(pais => ubicacionDe(pais))
  const sinUbicacion = countries.filter(pais => !ubicacionDe(pais))
  const marcado = carga?._id ?? enfocar
  const coordenadas = formatearCoordenadas(cursor)

  return <main className="min-h-screen bg-background pt-14 overflow-x-clip">
    <section aria-labelledby="titulo-mapa" className="relative flex flex-col overflow-hidden border-b border-border bg-grid sm:h-[calc(100dvh-3.5rem)] sm:min-h-[480px]">
      <div aria-hidden="true" className="hud-radar absolute left-1/2 top-1/2 size-[140vmax] -translate-x-1/2 -translate-y-1/2" />
      <div aria-hidden="true" className="hud-lineas absolute inset-0" />
      <div aria-hidden="true" className="hud-barrido" />

      <header className="relative z-10 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-4 pt-4 sm:px-6">
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-widest text-primary">Sala de mando · Origen del catálogo</p>
          <h1 id="titulo-mapa" className="font-heading text-2xl uppercase tracking-wide sm:text-3xl">Mapa de armamento</h1>
          <p className="max-w-2xl text-sm text-secondary-foreground">Muestra el país de origen del armamento del catálogo. Pulsa una bandera para abrir el expediente del país.</p>
        </div>
        <div aria-hidden="true" className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground sm:text-right">
          <p className="text-primary"><Reloj /></p>
          <p>Países en el mapa: {ubicados.length}</p>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden pb-3 pt-[54px] sm:[container-type:size]">
        <Esquinas className="border-primary/50" />
        <WorldMap paises={countries} onSeleccionar={seleccionar} objetivo={carga?._id ?? ''} enfocar={enfocar} onCursor={setCursor} />
      </div>

      <footer aria-hidden="true" className="relative z-10 flex flex-wrap justify-between gap-x-4 px-4 pb-3 font-mono text-[10px] uppercase tracking-widest text-muted-foreground sm:px-6">
        <span>Cursor {coordenadas ?? '—'}</span>
        <span>Proyección Natural Earth I · Natural Earth 1:110m</span>
      </footer>
    </section>

    <div className="px-4 sm:px-6">
      {/* En pantallas chicas también se puede elegir cada país con estos botones. */}
      {ubicados.length > 0 && <div role="group" aria-label="Elegir un país del mapa" className="mt-4 flex flex-wrap gap-2 sm:hidden">
        {ubicados.map(item => <button key={item._id} type="button" title={item.nombre} aria-pressed={item._id === marcado} onClick={() => seleccionar(item)} className={`border px-3 py-2 font-mono text-xs uppercase tracking-wider ${item._id === marcado ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}>{nombreCorto(item)}</button>)}
      </div>}
      {sinUbicacion.length > 0 && <div className="mt-4 pb-6">
        <p className="mb-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">Países del catálogo sin ubicación en el mapa</p>
        <div className="flex flex-wrap gap-2">
          {sinUbicacion.map(item => <button key={item._id} type="button" onClick={() => seleccionar(item)} className="border border-border px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-muted-foreground hover:text-foreground">{item.bandera} {item.nombre}</button>)}
        </div>
      </div>}
    </div>

    {carga && <CargaExpediente key={carga._id} pais={carga} onTerminar={() => abrir(carga)} />}
  </main>
}
