import { memo, useEffect, useRef, useState } from 'react'
import { ubicacionDe, desplazamientoPin, etiquetaPin, urlBandera, TAMANO_PIN } from '../utils/mapa'

const ANCHO = 960
// La Antártida (id 010) no tiene países del catálogo; sin ella el mapa aprovecha mejor el espacio.
const ANTARTIDA = '010'
const ALTO_APROXIMADO = 418

let geometria = null

// d3-geo, topojson-client y la geometría de world-atlas se cargan solo al abrir el mapa, en un
// fragmento aparte, para no agrandar el bundle principal. Se reutiliza si se vuelve a la página.
function obtenerGeometria() {
  geometria ??= Promise.all([import('d3-geo'), import('topojson-client'), import('world-atlas/countries-110m.json')])
    .then(([{ geoNaturalEarth1, geoPath }, { feature }, modulo]) => {
      const atlas = modulo.default ?? modulo
      const paises = feature(atlas, atlas.objects.countries).features.filter(forma => String(forma.id) !== ANTARTIDA)
      const coleccion = { type: 'FeatureCollection', features: paises }
      const proyeccion = geoNaturalEarth1().fitWidth(ANCHO, coleccion)
      const camino = geoPath(proyeccion)
      return {
        alto: Math.ceil(camino.bounds(coleccion)[1][1]),
        proyectar: coordenadas => proyeccion(coordenadas),
        invertir: punto => proyeccion.invert(punto),
        formas: paises.map(forma => ({ id: String(forma.id ?? ''), d: camino(forma) })),
      }
    })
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

export default function WorldMap({ paises, onSeleccionar, objetivo = '', enfocar = '', onCursor }) {
  const [intento, setIntento] = useState(0)
  const [estado, setEstado] = useState({ tipo: 'cargando' })
  const botones = useRef(new Map())

  useEffect(() => {
    let activo = true
    obtenerGeometria()
      .then(datos => { if (activo) setEstado({ tipo: 'listo', datos }) })
      .catch(() => { if (activo) setEstado({ tipo: 'error' }) })
    return () => { activo = false }
  }, [intento])

  // Al volver de un expediente, el foco regresa al pin de ese país.
  useEffect(() => {
    if (estado.tipo === 'listo' && enfocar) botones.current.get(enfocar)?.focus({ preventScroll: true })
  }, [estado.tipo, enfocar])

  const ubicados = paises.filter(pais => ubicacionDe(pais))
  const datos = estado.tipo === 'listo' ? estado.datos : null
  const idsDestacados = ubicados.map(pais => ubicacionDe(pais).idNumerico).filter(Boolean)
  const claveDestacados = idsDestacados.join(',')
  const idObjetivo = ubicacionDe(paises.find(pais => pais._id === objetivo))?.idNumerico ?? ''

  if (estado.tipo === 'cargando') {
    return <p role="status" className="mx-auto grid w-full place-items-center font-mono text-xs uppercase tracking-widest text-muted-foreground" style={{ aspectRatio: `${ANCHO} / ${ALTO_APROXIMADO}` }}>Cargando mapa…</p>
  }

  if (estado.tipo === 'error') {
    return <div role="alert" className="relative z-10 space-y-4 p-6 text-center">
      <p className="text-secondary-foreground">No se pudo cargar el mapa. Puedes elegir un país de la lista.</p>
      <div className="flex flex-wrap justify-center gap-2">
        {ubicados.map(pais => <button key={pais._id} type="button" onClick={() => onSeleccionar(pais)} className="border border-border px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-muted-foreground hover:text-foreground">{pais.nombre}</button>)}
      </div>
      <button type="button" onClick={() => { setEstado({ tipo: 'cargando' }); setIntento(valor => valor + 1) }} className="font-mono text-xs text-primary underline">Reintentar</button>
    </div>
  }

  const { alto, proyectar, invertir } = datos
  const pines = ubicados.map(pais => {
    const [x, y] = proyectar(ubicacionDe(pais).coordenadas)
    const [dx, dy] = desplazamientoPin(pais)
    return { pais, x: (x / ANCHO) * 100, y: (y / alto) * 100, dx, dy }
  })
    // Orden de tabulación de oeste a este.
    .sort((a, b) => a.x - b.x)
  const pinObjetivo = pines.find(pin => pin.pais._id === objetivo)

  function moverCursor(event) {
    if (!onCursor) return
    const caja = event.currentTarget.getBoundingClientRect()
    onCursor(invertir([((event.clientX - caja.left) / caja.width) * ANCHO, ((event.clientY - caja.top) / caja.height) * alto]))
  }

  // En pantallas chicas el mapa usa todo el ancho; desde sm se ajusta también al alto disponible
  // (100cqh del contenedor de la página) sin deformarse.
  return <div className="relative mx-auto w-full min-w-[min(100%,320px)] sm:w-[min(100cqw,calc(100cqh*var(--proporcion)))]" style={{ '--proporcion': ANCHO / alto }}>
    <div
      className="relative w-full"
      style={{
        aspectRatio: `${ANCHO} / ${alto}`,
        transformOrigin: pinObjetivo ? `${pinObjetivo.x}% ${pinObjetivo.y}%` : undefined,
        transform: pinObjetivo ? 'scale(3)' : undefined,
        transition: 'transform 1.4s cubic-bezier(.7, 0, .3, 1)',
      }}
    >
      <svg viewBox={`0 0 ${ANCHO} ${alto}`} aria-hidden="true" onPointerMove={moverCursor} onPointerLeave={() => onCursor?.(null)} className="absolute inset-0 block h-full w-full">
        <Formas formas={datos.formas} claveDestacados={claveDestacados} idObjetivo={idObjetivo} />
      </svg>
      {pines.map(({ pais, x, y, dx, dy }) => {
        const activo = pais._id === objetivo
        return <div key={pais._id} className="absolute" style={{ left: `${x}%`, top: `${y}%` }}>
          <span aria-hidden="true" className="absolute left-0 top-0 h-px origin-left bg-primary/60" style={{ width: `${Math.hypot(dx, dy)}px`, transform: `rotate(${Math.atan2(dy, dx)}rad)` }} />
          <span aria-hidden="true" className="hud-pulso absolute -left-[3px] -top-[3px] size-1.5 rounded-full bg-primary" />
          <button
            ref={elemento => { if (elemento) botones.current.set(pais._id, elemento); else botones.current.delete(pais._id) }}
            type="button"
            aria-label={pais.nombre}
            title={pais.nombre}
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
