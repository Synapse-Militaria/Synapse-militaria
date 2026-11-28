import { memo, useEffect, useRef, useState } from 'react'
import { ubicacionDe, distribuirPines, construirGeometria, etiquetaPin, urlBandera, TAMANO_PIN, ANCHO_MAPA } from '../utils/mapa'

const ANCHO = ANCHO_MAPA
const ALTO_APROXIMADO = 418

let geometria = null

// d3-geo, topojson-client y la geometría de world-atlas se cargan solo al abrir el mapa, en un
// fragmento aparte, para no agrandar el bundle principal. Se reutiliza si se vuelve a la página.
function obtenerGeometria() {
  geometria ??= Promise.all([import('d3-geo'), import('topojson-client'), import('world-atlas/countries-110m.json')])
    .then(([d3, topojson, modulo]) => construirGeometria(d3, topojson, modulo.default ?? modulo))
    .catch(error => {
      geometria = null
      throw error
    })
  return geometria
}

// Bandera del pin: la de flagcdn.com o, si no hay (URSS) o no carga, el código en un recuadro.
export function BanderaPin({ pais }) {
  const [fallo, setFallo] = useState(false)
  const url = urlBandera(pais, 80)
  const etiqueta = etiquetaPin(pais)
  return <>
    {url && !fallo
      ? <img src={url} alt="" width={34} height={23} onError={() => setFallo(true)} className="h-[23px] w-[34px] object-cover" />
      : <span className="grid h-[23px] w-[34px] place-items-center border border-primary/50 bg-primary/10 font-mono text-[9px] font-semibold leading-none tracking-wider text-primary">{etiqueta}</span>}
    <span className="font-mono text-[9px] leading-none tracking-widest text-secondary-foreground">{url && !fallo ? etiqueta : ' '}</span>
  </>
}

// Las 177 formas solo se vuelven a dibujar si cambian los países resaltados o el objetivo, no con cada
// movimiento del cursor (memo compara las props: el arreglo cacheado y dos cadenas).
const Formas = memo(function Formas({ formas, claveDestacados, idObjetivo }) {
  const destacados = new Set(claveDestacados.split(',').filter(Boolean))
  return formas.map((forma, indice) => <path
    key={indice}
    d={forma.d}
    strokeWidth={destacados.has(forma.id) ? 0.8 : 0.4}
    // Somalilandia, Kosovo y el norte de Chipre no tienen id en world-atlas: nunca coinciden con el objetivo.
    className={idObjetivo && forma.id === idObjetivo ? 'fill-primary stroke-foreground' : destacados.has(forma.id) ? 'fill-primary/35 stroke-primary/70' : 'fill-secondary stroke-background'}
  />)
})

// Mapa con la geometría ya cargada. Mide su ancho real para repartir los pines sin choques; las pruebas
// pueden pasar `ancho` fijo. Los países sin lugar para su pin quedan como un punto que también es botón.
export function MapaListo({ datos, paises, onSeleccionar, objetivo = '', enfocar = '', onCursor, ancho: anchoFijo }) {
  const lienzo = useRef(null)
  const botones = useRef(new Map())
  const enfocado = useRef('')
  const [anchoMedido, setAnchoMedido] = useState(null)
  const ancho = anchoFijo ?? anchoMedido

  useEffect(() => {
    if (anchoFijo != null || !lienzo.current || typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(([entrada]) => setAnchoMedido(Math.round(entrada.contentRect.width)))
    observador.observe(lienzo.current)
    return () => observador.disconnect()
  }, [anchoFijo])

  // Al volver de un expediente, el foco regresa al pin (o al punto) de ese país, una sola vez.
  useEffect(() => {
    if (!enfocar || enfocado.current === enfocar) return
    const boton = botones.current.get(enfocar)
    if (!boton) return
    boton.focus({ preventScroll: true })
    enfocado.current = enfocar
  }, [enfocar, ancho])

  const { alto, proyectar, invertir } = datos
  const puntos = paises
    .map(pais => ({ pais, ubicacion: ubicacionDe(pais, datos) }))
    .filter(({ ubicacion }) => ubicacion?.coordenadas)
    .map(({ pais, ubicacion }) => {
      const [x, y] = proyectar(ubicacion.coordenadas)
      return { pais, x, y, idNumerico: ubicacion.idNumerico, fijo: ubicacion.pin ?? null }
    })
  const escala = ancho ? ancho / ANCHO : null
  const automaticos = escala
    ? distribuirPines(puntos.map(({ pais, x, y, fijo }) => ({ id: pais._id, x: x * escala, y: y * escala, fijo })), { ancho, alto: alto * escala })
    : new Map()
  const pines = puntos
    .map(punto => ({ ...punto, desplazamiento: punto.fijo ?? automaticos.get(punto.pais._id) ?? null, left: (punto.x / ANCHO) * 100, top: (punto.y / alto) * 100 }))
    // Orden de tabulación de oeste a este.
    .sort((a, b) => a.x - b.x)
  const claveDestacados = pines.map(pin => pin.idNumerico).filter(Boolean).join(',')
  const pinObjetivo = pines.find(pin => pin.pais._id === objetivo)
  const registrar = id => elemento => { if (elemento) botones.current.set(id, elemento); else botones.current.delete(id) }

  function moverCursor(event) {
    if (!onCursor) return
    const caja = event.currentTarget.getBoundingClientRect()
    onCursor(invertir([((event.clientX - caja.left) / caja.width) * ANCHO, ((event.clientY - caja.top) / caja.height) * alto]))
  }

  // En pantallas chicas el mapa usa todo el ancho; desde sm se ajusta también al alto disponible
  // (100cqh del contenedor de la página) sin deformarse.
  return <div className="relative mx-auto w-full min-w-[min(100%,320px)] sm:w-[min(100cqw,calc(100cqh*var(--proporcion)))]" style={{ '--proporcion': ANCHO / alto }}>
    <div
      ref={lienzo}
      className="relative w-full"
      style={{
        aspectRatio: `${ANCHO} / ${alto}`,
        transformOrigin: pinObjetivo ? `${pinObjetivo.left}% ${pinObjetivo.top}%` : undefined,
        transform: pinObjetivo ? 'scale(3)' : undefined,
        transition: 'transform 1.4s cubic-bezier(.7, 0, .3, 1)',
      }}
    >
      <svg viewBox={`0 0 ${ANCHO} ${alto}`} aria-hidden="true" onPointerMove={moverCursor} onPointerLeave={() => onCursor?.(null)} className="absolute inset-0 block h-full w-full">
        <Formas formas={datos.formas} claveDestacados={claveDestacados} idObjetivo={pinObjetivo?.idNumerico ?? ''} />
      </svg>
      {pines.map(({ pais, left, top, desplazamiento }) => {
        const activo = pais._id === objetivo
        if (!desplazamiento) {
          // Sin lugar para el pin en este ancho: el punto es el botón (también está en la fila del celular).
          return <button
            key={pais._id}
            ref={registrar(pais._id)}
            type="button"
            aria-label={pais.nombre}
            title={pais.nombre}
            data-pin="punto"
            onClick={() => onSeleccionar(pais)}
            className="absolute grid size-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full hover:z-10 focus-visible:z-10"
            style={{ left: `${left}%`, top: `${top}%` }}
          ><span className={`hud-pulso size-1.5 rounded-full ${activo ? 'bg-foreground' : 'bg-primary'}`} /></button>
        }
        const [dx, dy] = desplazamiento
        return <div key={pais._id} className="absolute" style={{ left: `${left}%`, top: `${top}%` }}>
          <span aria-hidden="true" className="absolute left-0 top-0 h-px origin-left bg-primary/60" style={{ width: `${Math.hypot(dx, dy)}px`, transform: `rotate(${Math.atan2(dy, dx)}rad)` }} />
          <span aria-hidden="true" className="hud-pulso absolute -left-[3px] -top-[3px] size-1.5 rounded-full bg-primary" />
          <button
            ref={registrar(pais._id)}
            type="button"
            aria-label={pais.nombre}
            title={pais.nombre}
            data-pin="bandera"
            onClick={() => onSeleccionar(pais)}
            className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-0.5 border backdrop-blur-[2px] transition-transform duration-150 hover:z-10 hover:scale-110 focus-visible:z-10 focus-visible:scale-110 ${activo ? 'border-primary bg-primary/25' : 'border-primary/40 bg-background/85 hover:border-primary'}`}
            style={{ left: `${dx}px`, top: `${dy}px`, width: `${TAMANO_PIN}px`, height: `${TAMANO_PIN}px` }}
          >
            <BanderaPin pais={pais} />
          </button>
        </div>
      })}
    </div>
  </div>
}

export default function WorldMap({ paises, onSeleccionar, objetivo = '', enfocar = '', onCursor }) {
  const [intento, setIntento] = useState(0)
  const [estado, setEstado] = useState({ tipo: 'cargando' })

  useEffect(() => {
    let activo = true
    obtenerGeometria()
      .then(datos => { if (activo) setEstado({ tipo: 'listo', datos }) })
      .catch(() => { if (activo) setEstado({ tipo: 'error' }) })
    return () => { activo = false }
  }, [intento])

  if (estado.tipo === 'cargando') {
    return <p role="status" className="mx-auto grid w-full place-items-center font-mono text-xs uppercase tracking-widest text-muted-foreground" style={{ aspectRatio: `${ANCHO} / ${ALTO_APROXIMADO}` }}>Cargando mapa…</p>
  }

  if (estado.tipo === 'error') {
    return <div role="alert" className="relative z-10 space-y-4 p-6 text-center">
      <p className="text-secondary-foreground">No se pudo cargar el mapa. Puedes elegir un país de la lista.</p>
      <div className="flex flex-wrap justify-center gap-2">
        {paises.filter(pais => ubicacionDe(pais)).map(pais => <button key={pais._id} type="button" onClick={() => onSeleccionar(pais)} className="border border-border px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-muted-foreground hover:text-foreground">{pais.nombre}</button>)}
      </div>
      <button type="button" onClick={() => { setEstado({ tipo: 'cargando' }); setIntento(valor => valor + 1) }} className="font-mono text-xs text-primary underline">Reintentar</button>
    </div>
  }

  return <MapaListo datos={estado.datos} paises={paises} onSeleccionar={onSeleccionar} objetivo={objetivo} enfocar={enfocar} onCursor={onCursor} />
}
