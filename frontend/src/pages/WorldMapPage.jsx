import { useState } from 'react'
import WorldMap from '../components/WorldMap'
import { ubicacionDe, armasDePais, conflictosDePais, aniosConflicto, urlBandera } from '../utils/mapa'

// Muestra la bandera de flagcdn.com; si no hay una actual o la imagen no carga, usa el valor de
// `bandera` del catálogo (emoji o texto) o el código ISO, como el resto del sitio.
function Bandera({ pais }) {
  const [fallo, setFallo] = useState(false)
  const url = urlBandera(pais)
  if (url && !fallo) return <img src={url} alt={`Bandera de ${pais.nombre}`} width={80} onError={() => setFallo(true)} className="h-auto w-20 border border-border" />
  return <span role="img" aria-label={`Bandera de ${pais.nombre}`} className="grid h-14 w-20 place-items-center border border-border bg-muted font-mono text-2xl text-primary">{pais.bandera || pais.codigo_iso || '◈'}</span>
}

// Nombres cortos para la fila de botones del celular; si un código no está, se usa el nombre completo.
const NOMBRES_CORTOS = { US: 'EE. UU.', SU: 'URSS', GB: 'R. Unido' }
const nombreCorto = pais => NOMBRES_CORTOS[String(pais.codigo_iso ?? '').toUpperCase()] ?? pais.nombre

function Dato({ etiqueta, children }) {
  return <div className="border-b border-border py-2">
    <dt className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{etiqueta}</dt>
    <dd className="mt-0.5 text-sm text-foreground">{children}</dd>
  </div>
}

function Subtitulo({ children }) {
  return <h3 className="mb-3 mt-6 border-b border-border pb-2 font-heading text-base font-semibold uppercase tracking-wide">{children}</h3>
}

function PanelPais({ pais, weapons, conflicts, navigate }) {
  const armas = armasDePais(pais, weapons)
  const usados = conflictosDePais(pais, weapons, conflicts)
  return <>
    <div className="flex items-center gap-4">
      <Bandera key={pais._id} pais={pais} />
      <h2 className="min-w-0 font-heading text-2xl font-semibold uppercase tracking-wide">{pais.nombre}</h2>
    </div>
    <dl className="mt-4">
      <Dato etiqueta="Tipo de facción">{pais.tipo_faccion || 'Sin registro'}</Dato>
      <Dato etiqueta="Región">{pais.region || 'Sin registro'}</Dato>
      <Dato etiqueta="Año de fundación">{pais.anio_fundacion ?? 'Sin registro'}</Dato>
      <Dato etiqueta="Existe actualmente">{pais.existe_actualmente === false ? 'No' : 'Sí'}</Dato>
    </dl>
    {!armas.length ? <p className="mt-6 border border-border bg-muted px-4 py-3 text-sm text-secondary-foreground">Este país todavía no tiene armas registradas en el catálogo.</p> : <>
      <Subtitulo>Armas de origen ({armas.length})</Subtitulo>
      <ul className="space-y-1">
        {armas.map(arma => <li key={arma._id}>
          <button type="button" onClick={() => navigate({ view: 'weapon', id: arma.id })} className="flex w-full items-baseline justify-between gap-3 px-2 py-1.5 text-left hover:bg-muted hover:text-primary">
            <span className="min-w-0 text-sm">{arma.nombre}</span>
            <span className="shrink-0 font-mono text-xs text-muted-foreground">{arma.anio_creacion ?? 's. f.'}</span>
          </button>
        </li>)}
      </ul>
      <Subtitulo>Conflictos donde se usaron ({usados.length})</Subtitulo>
      {!usados.length ? <p className="text-sm text-muted-foreground">Sus armas no tienen conflictos registrados.</p> : <ul className="space-y-1">
        {usados.map(({ conflicto, cantidadArmas }) => <li key={conflicto._id}>
          <button type="button" onClick={() => navigate({ view: 'encyclopedia', conflict: conflicto._id })} className="block w-full px-2 py-1.5 text-left hover:bg-muted hover:text-primary">
            <span className="block text-sm">{conflicto.nombre_conflicto}</span>
            <span className="block font-mono text-xs text-muted-foreground">{aniosConflicto(conflicto)} · {cantidadArmas} {cantidadArmas === 1 ? 'arma' : 'armas'} de {pais.nombre}</span>
          </button>
        </li>)}
      </ul>}
    </>}
  </>
}

export default function WorldMapPage({ navigate, weapons, countries, conflicts, initialCountry = '' }) {
  const [seleccionado, setSeleccionado] = useState(initialCountry)
  const pais = countries.find(item => item._id === seleccionado)
  const sinUbicacion = countries.filter(item => !ubicacionDe(item))
  const enElMapa = countries.filter(item => ubicacionDe(item))
  const seleccionar = item => setSeleccionado(item._id)

  return <main className="min-h-screen bg-background pt-14 overflow-x-clip">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <p className="font-mono text-xs uppercase tracking-widest text-primary mb-3">Origen del catálogo</p>
      <h1 className="font-heading text-3xl sm:text-4xl uppercase mb-4">Mapa de armamento</h1>
      <p className="text-secondary-foreground max-w-3xl mb-8">Muestra el país de origen del armamento del catálogo. Pulsa un país resaltado o su marcador para ver sus armas y los conflictos en los que se usaron.</p>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem] gap-6 items-start">
        <div className="min-w-0">
          <div className="border border-border bg-card">
            <WorldMap paises={countries} seleccionado={seleccionado} onSeleccionar={seleccionar} />
          </div>
          {/* En pantallas chicas los marcadores de Europa quedan a pocos píxeles: estos botones permiten elegir cada país. */}
          {enElMapa.length > 0 && <div role="group" aria-label="Elegir un país del mapa" className="mt-3 flex flex-wrap gap-2 sm:hidden">
            {enElMapa.map(item => <button key={item._id} type="button" title={item.nombre} aria-pressed={item._id === seleccionado} onClick={() => seleccionar(item)} className={`border px-3 py-2 font-mono text-xs uppercase tracking-wider ${item._id === seleccionado ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}>{nombreCorto(item)}</button>)}
          </div>}
          {sinUbicacion.length > 0 && <div className="mt-4">
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground mb-2">Países del catálogo sin ubicación en el mapa</p>
            <div className="flex flex-wrap gap-2">
              {sinUbicacion.map(item => <button key={item._id} type="button" aria-pressed={item._id === seleccionado} onClick={() => seleccionar(item)} className={`border px-3 py-1.5 font-mono text-xs uppercase tracking-wider ${item._id === seleccionado ? 'border-primary text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}>{item.bandera} {item.nombre}</button>)}
            </div>
          </div>}
        </div>

        <section aria-label="País seleccionado" className="min-w-0 border border-border bg-card p-5">
          <p role="status" className="sr-only">{pais ? `País seleccionado: ${pais.nombre}` : ''}</p>
          {pais ? <PanelPais pais={pais} weapons={weapons} conflicts={conflicts} navigate={navigate} />
            : <p className="text-sm text-secondary-foreground">Pulsa un país en el mapa para ver su bandera, sus datos, las armas que se originaron en él y los conflictos en los que se usaron.</p>}
        </section>
      </div>
    </div>
  </main>
}
