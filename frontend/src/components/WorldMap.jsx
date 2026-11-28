import { useEffect, useState } from 'react'
import { ubicacionDe } from '../utils/mapa'

const ANCHO = 960
// La Antártida (id 010) no tiene países del catálogo; sin ella el mapa aprovecha mejor el ancho.
const ANTARTIDA = '010'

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
        formas: paises.map(forma => ({ id: String(forma.id ?? ''), d: camino(forma) })),
      }
    })
    .catch(error => {
      geometria = null
      throw error
    })
  return geometria
}

function alPulsar(pais, onSeleccionar) {
  return event => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onSeleccionar(pais)
  }
}

export default function WorldMap({ paises, seleccionado, onSeleccionar }) {
  const [intento, setIntento] = useState(0)
  const [estado, setEstado] = useState({ tipo: 'cargando' })

  useEffect(() => {
    let activo = true
    obtenerGeometria()
      .then(datos => { if (activo) setEstado({ tipo: 'listo', datos }) })
      .catch(() => { if (activo) setEstado({ tipo: 'error' }) })
    return () => { activo = false }
  }, [intento])

  const ubicados = paises.filter(pais => ubicacionDe(pais))

  if (estado.tipo === 'cargando') {
    return <p role="status" className="grid aspect-[2/1] place-items-center font-mono text-xs uppercase tracking-widest text-muted-foreground">Cargando mapa…</p>
  }

  if (estado.tipo === 'error') {
    return <div role="alert" className="space-y-4 p-6 text-center">
      <p className="text-secondary-foreground">No se pudo cargar el mapa. Puedes elegir un país de la lista.</p>
      <div className="flex flex-wrap justify-center gap-2">
        {ubicados.map(pais => <button key={pais._id} type="button" aria-pressed={pais._id === seleccionado} onClick={() => onSeleccionar(pais)} className={`border px-3 py-1.5 font-mono text-xs uppercase tracking-wider ${pais._id === seleccionado ? 'border-primary text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}>{pais.nombre}</button>)}
      </div>
      <button type="button" onClick={() => { setEstado({ tipo: 'cargando' }); setIntento(valor => valor + 1) }} className="font-mono text-xs text-primary underline">Reintentar</button>
    </div>
  }

  const { alto, proyectar, formas } = estado.datos
  const formaPorId = new Map(formas.map(forma => [forma.id, forma]))
  const destacados = ubicados.map(pais => {
    const { coordenadas, idNumerico } = ubicacionDe(pais)
    return { pais, forma: idNumerico ? formaPorId.get(idNumerico) : null, punto: proyectar(coordenadas) }
  })
    // El país seleccionado se dibuja al final para que quede por encima de los demás.
    .sort((a, b) => Number(a.pais._id === seleccionado) - Number(b.pais._id === seleccionado))
  const idsDestacados = new Set(destacados.map(({ forma }) => forma?.id).filter(Boolean))

  return <svg viewBox={`0 0 ${ANCHO} ${alto}`} role="group" aria-label="Mapa del mundo con los países del catálogo" className="block h-auto w-full">
    <g aria-hidden="true">
      {formas.filter(forma => !idsDestacados.has(forma.id)).map((forma, indice) => <path key={indice} d={forma.d} className="fill-secondary stroke-background" strokeWidth={0.5} />)}
    </g>
    {destacados.map(({ pais, forma, punto }) => {
      const activo = pais._id === seleccionado
      return <g key={pais._id} role="button" tabIndex={0} aria-label={pais.nombre} aria-pressed={activo} onClick={() => onSeleccionar(pais)} onKeyDown={alPulsar(pais, onSeleccionar)} className="group cursor-pointer outline-none">
        <title>{pais.nombre}</title>
        {forma && <path d={forma.d} strokeWidth={activo ? 1.5 : 0.5} className={`${activo ? 'fill-primary stroke-foreground' : 'fill-primary/45 stroke-background group-hover:fill-primary/70'} group-focus-visible:stroke-foreground`} />}
        {punto && <>
          {/* Radio pequeño: en Europa, Londres, París, Bruselas y Berlín quedan a menos de 12 unidades. */}
          <circle cx={punto[0]} cy={punto[1]} r={9} fill="none" strokeWidth={1.5} className="stroke-foreground opacity-0 group-focus-visible:opacity-100" />
          <circle cx={punto[0]} cy={punto[1]} r={activo ? 6 : 3.5} strokeWidth={1.5} className={activo ? 'fill-foreground stroke-primary' : 'fill-primary stroke-background group-hover:fill-foreground'} />
        </>}
      </g>
    })}
  </svg>
}
