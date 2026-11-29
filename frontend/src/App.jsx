import { useCallback, useEffect, useRef, useState } from 'react'
import Nav from './components/Nav'
import Home from './pages/Home'
import Encyclopedia from './pages/Encyclopedia'
import WeaponDetail from './pages/WeaponDetail'
import AdminLogin from './pages/AdminLogin'
import Register from './pages/Register'
import ResetPassword from './pages/ResetPassword'
import Account from './pages/Account'
import Cronologia from './pages/Cronologia'
import { resolvePage, pageUrl } from './utils/recovery'
import AdminDashboard from './pages/AdminDashboard'
import QueryReports from './pages/QueryReports'
import WorldMapPage from './pages/WorldMapPage'
import { weapons, countries, conflicts, normalizeWeapon, normalizeCountry, normalizeConflict } from './data/mockData'
import { loadCatalog, request, toDocument } from './services/api'

const initialCatalog = { weapons, countries, conflicts }
const normalizers = { weapons: normalizeWeapon, countries: normalizeCountry, conflicts: normalizeConflict }
const endpoints = { weapons: 'armas', countries: 'paises', conflicts: 'conflictos' }
const ROLES_ADMIN = ['Administrador General', 'Administrador']

function readPage() {
  return resolvePage(window.location.pathname, window.location.search)
}

function prepareCatalog(data) {
  const countries = data.countries.map(normalizeCountry)
  const conflicts = data.conflicts.map(normalizeConflict)
  const weapons = data.weapons.map(raw => {
    const fallback = initialCatalog.weapons.find(w => w.nombre.toLowerCase() === raw.nombre?.toLowerCase()) || {}
    const merged = { ...fallback, ...raw, especificaciones_tecnicas: { ...fallback.especificaciones_tecnicas, ...raw.especificaciones_tecnicas } }
    const country = countries.find(c => c._id === raw.pais_origen?.id_pais || c.nombre === raw.pais_origen?.nombre)
    if (country) merged.pais_origen = { id_pais: country._id, nombre: country.nombre, tipo_faccion: country.tipo_faccion, codigo_iso: country.codigo_iso }
    merged.eventos = (merged.eventos || []).map(event => {
      const conflict = conflicts.find(c => c._id === event.id_evento || c.nombre_conflicto === event.nombre_conflicto)
      return conflict ? { ...event, id_evento: conflict._id, nombre_conflicto: conflict.nombre_conflicto, fecha_inicio: conflict.fecha_inicio, fecha_fin: conflict.fecha_fin, teatro_operaciones: conflict.teatro_operaciones } : event
    })
    return normalizeWeapon(merged)
  })
  return { weapons, countries, conflicts }
}

function makeId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('')
}

// Se actualizan también las copias extendidas descritas en el informe.
function updateCatalog(catalog, collection, record) {
  // El formulario de países no envía la historia: en modo demostración se conserva la que ya tenía.
  // En modo online la API devuelve el documento completo, que tiene prioridad.
  const previous = collection === 'countries' ? catalog.countries.find(r => r._id === String(record._id)) : null
  const item = normalizers[collection](previous ? { historia: previous.historia, papel_conflictos: previous.papel_conflictos, fuentes: previous.fuentes, ...record } : record)
  const next = { ...catalog, [collection]: [...catalog[collection].filter(r => r._id !== item._id), item] }
  if (collection === 'countries') {
    next.weapons = next.weapons.map(w => w.pais_origen?.id_pais === item._id
      ? normalizeWeapon({ ...w, pais_origen: { id_pais: item._id, nombre: item.nombre, tipo_faccion: item.tipo_faccion, codigo_iso: item.codigo_iso } }) : w)
  }
  if (collection === 'weapons') {
    next.conflicts = next.conflicts.map(c => normalizeConflict({ ...c, armas_involucradas: [
      ...(c.armas_involucradas || []).filter(id => id !== item._id),
      ...(item.eventos?.some(e => e.id_evento === c._id) ? [item._id] : []),
    ] }))
  }
  if (collection === 'conflicts') {
    next.weapons = next.weapons.map(w => {
      const previous = w.eventos?.find(e => e.id_evento === item._id)
      const eventos = (w.eventos ?? []).filter(e => e.id_evento !== item._id)
      if (item.armas_involucradas.includes(w._id)) eventos.push({ ...previous, id_evento: item._id, nombre_conflicto: item.nombre_conflicto, fecha_inicio: item.fecha_inicio, fecha_fin: item.fecha_fin, teatro_operaciones: item.teatro_operaciones, rol: previous?.rol || '', facciones_usuarias: previous?.facciones_usuarias || [] })
      return normalizeWeapon({ ...w, eventos })
    })
  }
  return next
}

export default function App() {
  const [page, setPage] = useState(readPage)
  const [catalog, setCatalog] = useState(initialCatalog)
  const [mode, setMode] = useState('loading')
  const [session, setSession] = useState(null)
  const [sessionMessage, setSessionMessage] = useState('')
  const [localChanges, setLocalChanges] = useState(false)
  const [connectionError, setConnectionError] = useState('')
  const connectionAttempt = useRef(0)
  const reconnecting = useRef(false)
  const currentView = useRef(page.view)

  useEffect(() => { currentView.current = page.view }, [page.view])

  const navigate = useCallback(to => {
    window.history.pushState({}, '', pageUrl(to))
    setPage(to)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  useEffect(() => {
    const onPopState = () => setPage(readPage())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (page.view === 'reset' && window.location.search) {
      window.history.replaceState({}, '', '/restablecer')
    }
  }, [page.view])

  useEffect(() => {
    const attempt = ++connectionAttempt.current
    loadCatalog().then(data => {
      if (attempt !== connectionAttempt.current) return
      setCatalog(prepareCatalog(data))
      setMode('online')
    }).catch(() => { if (attempt === connectionAttempt.current) setMode('demo') })
    return () => { connectionAttempt.current += 1 }
  }, [])

  async function retryConnection() {
    if (mode !== 'demo' || reconnecting.current) return
    if (localChanges && !window.confirm('Tienes cambios locales sin guardar en MongoDB. Al reconectar se reemplazarán por los datos del servidor. ¿Quieres continuar?')) return
    reconnecting.current = true
    const attempt = ++connectionAttempt.current
    setConnectionError('')
    setMode('loading')
    try {
      const data = prepareCatalog(await loadCatalog())
      if (attempt !== connectionAttempt.current) return
      setCatalog(data)
      setLocalChanges(false)
      setSession(null)
      setSessionMessage('Conexión restablecida. Ingresa nuevamente para administrar los datos de MongoDB.')
      setMode('online')
    } catch {
      if (attempt !== connectionAttempt.current) return
      setMode('demo')
      setConnectionError('No se pudo reconectar. Tus datos locales se conservaron.')
    } finally {
      reconnecting.current = false
    }
  }

  useEffect(() => {
    if (!session) return
    let timer
    const resetTimer = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        setSession(null)
        if (currentView.current === 'admin') {
          setSessionMessage('La sesión terminó por inactividad. Vuelve a ingresar.')
          navigate({ view: 'login' })
        }
      }, Math.min(15 * 60 * 1000, session.expiresAt - Date.now()))
    }
    resetTimer()
    const events = ['pointerdown', 'keydown', 'scroll']
    events.forEach(name => window.addEventListener(name, resetTimer))
    return () => { clearTimeout(timer); events.forEach(name => window.removeEventListener(name, resetTimer)) }
  }, [session, navigate])

  async function handleLogin(email, password) {
    setSessionMessage('')
    if (mode === 'loading') throw new Error('Espera un momento mientras se comprueba la conexión.')
    if (mode !== 'online') throw new Error('No hay conexión con el servidor. Usa el modo demostración o reintenta la conexión.')
    const data = await request('/auth/login', { method: 'POST', body: { email, password } })
    setSession({ ...data, nombre: data.nombre, rol: data.rol, expiresAt: Number(new Date(data.expiresAt)) })
    navigate({ view: ROLES_ADMIN.includes(data.rol) ? 'admin' : 'home' })
  }

  async function handleRegister(nombre, email, password) {
    setSessionMessage('')
    if (mode === 'loading') throw new Error('Espera un momento mientras se comprueba la conexión.')
    if (mode !== 'online') throw new Error('No hay conexión con el servidor. Para crear una cuenta se necesita conexión con el servidor.')
    const data = await request('/auth/registro', { method: 'POST', body: { nombre, email, password } })
    setSession({ ...data, nombre: data.nombre, rol: data.rol, expiresAt: Number(new Date(data.expiresAt)) })
    navigate({ view: 'home' })
  }

  function handleDemoLogin() {
    if (mode !== 'demo') return
    setSessionMessage('')
    setSession({ nombre: 'Modo demostración', rol: 'Administrador', token: null, expiresAt: Date.now() + 30 * 60 * 1000 })
    navigate({ view: 'admin' })
  }

  function handleLogout() {
    if (session?.token) request('/auth/logout', { method: 'POST', token: session.token }).catch(() => {})
    setSession(null)
    navigate({ view: 'home' })
  }

  async function saveRecord(collection, raw) {
    if (mode === 'loading' || reconnecting.current) throw new Error('Espera a que termine la comprobación de conexión antes de guardar.')
    if (mode === 'online' && !session?.token) throw new Error('Ingresa nuevamente para guardar en MongoDB.')
    let record = toDocument(raw)
    if (mode === 'online') {
      try {
        record = await request(`/${endpoints[collection]}${record._id ? `/${record._id}` : ''}`, { method: record._id ? 'PUT' : 'POST', body: record, token: session?.token })
      } catch (error) {
        if (error.status === 401) { setSession(null); setSessionMessage('Tu sesión expiró. Vuelve a ingresar.') }
        throw error
      }
    } else {
      record = { ...record, _id: record._id || makeId() }
      setLocalChanges(true)
    }
    setCatalog(current => updateCatalog(current, collection, record))
    return normalizers[collection](record)
  }

  async function deleteRecord(collection, id) {
    if (mode === 'loading' || reconnecting.current) throw new Error('Espera a que termine la comprobación de conexión antes de eliminar.')
    if (mode === 'online' && !session?.token) throw new Error('Ingresa nuevamente para guardar en MongoDB.')
    if (collection !== 'weapons' && catalog.weapons.some(w => collection === 'countries' ? w.pais_origen?.id_pais === id : w.eventos?.some(e => e.id_evento === id))) {
      throw new Error('Este registro está asociado a un arma. Modifica primero la ficha del arma.')
    }
    if (mode === 'online') {
      try { await request(`/${endpoints[collection]}/${id}`, { method: 'DELETE', token: session?.token }) }
      catch (error) {
        if (error.status === 401) { setSession(null); setSessionMessage('Tu sesión expiró. Vuelve a ingresar.') }
        throw error
      }
    } else setLocalChanges(true)
    setCatalog(current => {
      const next = { ...current, [collection]: current[collection].filter(r => r._id !== id) }
      if (collection === 'weapons') next.conflicts = current.conflicts.map(c => normalizeConflict({ ...c, armas_involucradas: (c.armas_involucradas ?? []).filter(weaponId => weaponId !== id) }))
      return next
    })
  }

  const isAdmin = Boolean(session && ROLES_ADMIN.includes(session.rol))
  const publicCatalog = { ...catalog, weapons: catalog.weapons.filter(w => w.activo_en_catalogo !== false) }
  return <div className="min-h-screen bg-background text-foreground">
    <a className="skip-link font-mono text-sm" href="#contenido">Saltar al contenido</a>
    <Nav page={page} navigate={navigate} session={session} isAdmin={isAdmin} onLogout={handleLogout} />
    {mode !== 'online' && <aside role="status" aria-live="polite" className="no-print fixed bottom-4 left-4 sm:left-auto right-4 z-40 sm:max-w-md border border-primary/30 bg-card px-4 py-3 shadow-lg">
      <p className="font-mono text-xs text-secondary-foreground">{mode === 'loading' ? 'Comprobando conexión con la API…' : 'Modo de presentación: los cambios quedan en este navegador hasta recargar.'}</p>
      <button type="button" disabled={mode === 'loading'} onClick={retryConnection} className="mt-2 text-primary font-mono text-xs underline disabled:opacity-50">{mode === 'loading' ? 'Comprobando conexión…' : 'Reintentar conexión con la API'}</button>
      {connectionError && <p className="mt-2 text-xs text-muted-foreground">{connectionError}</p>}
    </aside>}
    <div id="contenido">
      {page.view === 'home' && <Home navigate={navigate} {...publicCatalog} />}
      {page.view === 'encyclopedia' && <Encyclopedia key={pageUrl(page)} navigate={navigate} initialSearch={page.search} initialCategory={page.category} initialConflict={page.conflict} {...publicCatalog} />}
      {page.view === 'queries' && <QueryReports mode={mode} navigate={navigate} {...publicCatalog} />}
      {page.view === 'map' && <WorldMapPage navigate={navigate} codigo={page.codigo} mode={mode} {...publicCatalog} />}
      {page.view === 'weapon' && <WeaponDetail key={page.id} id={page.id} navigate={navigate} mode={mode} {...(isAdmin ? catalog : publicCatalog)} />}
      {(page.view === 'login' || ((page.view === 'admin' || page.view === 'account') && !session)) && <AdminLogin navigate={navigate} onLogin={handleLogin} onDemoLogin={handleDemoLogin} mode={mode} message={sessionMessage} />}
      {page.view === 'register' && <Register navigate={navigate} onRegister={handleRegister} mode={mode} />}
      {page.view === 'reset' && <ResetPassword key={page.token || 'sin-token'} token={page.token || ''} navigate={navigate} mode={mode} />}
      {page.view === 'account' && session && <Account navigate={navigate} session={session} token={session.token} mode={mode} />}
      {page.view === 'timeline' && <Cronologia navigate={navigate} mode={mode} {...publicCatalog} />}
      {page.view === 'admin' && session && !isAdmin && <main className="pt-32 px-6 text-center"><h1 className="font-heading text-3xl uppercase mb-6">Tu cuenta no tiene permisos de administración</h1><button className="text-primary underline" onClick={() => navigate({ view: 'home' })}>Volver al inicio</button></main>}
      {page.view === 'admin' && isAdmin && <AdminDashboard navigate={navigate} onLogout={handleLogout} {...catalog} onSave={saveRecord} onDelete={deleteRecord} mode={mode} token={session.token} rol={session.rol} />}
      {page.view === 'not-found' && <main className="pt-32 px-6 text-center"><h1 className="font-heading text-3xl uppercase mb-6">Página no encontrada</h1><button className="text-primary underline" onClick={() => navigate({ view: 'home' })}>Volver al inicio</button></main>}
    </div>
  </div>
}
