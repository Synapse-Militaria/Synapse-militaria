export function readResetToken(search = '') {
  const params = new URLSearchParams(search)
  return (params.get('token') || '').trim()
}

export function resolvePage(pathname, search = '') {
  const params = new URLSearchParams(search)
  if (pathname === '/') return { view: 'home' }
  if (pathname === '/enciclopedia') {
    return {
      view: 'encyclopedia',
      search: params.get('q') || '',
      category: params.get('categoria') || '',
      conflict: params.get('conflicto') || '',
    }
  }
  if (pathname === '/consultas') return { view: 'queries' }
  if (pathname === '/mapa' || pathname === '/mapa/') return { view: 'map' }
  if (pathname.startsWith('/mapa/')) {
    // /mapa/<codigo_iso en minúsculas>: expediente del país. Un solo segmento, sin subrutas.
    const segmento = pathname.slice(6).replace(/\/$/, '')
    if (segmento.includes('/')) return { view: 'not-found' }
    try { return { view: 'map', codigo: decodeURIComponent(segmento).trim().toLowerCase() } }
    catch { return { view: 'not-found' } }
  }
  if (pathname.startsWith('/arma/')) {
    try { return { view: 'weapon', id: decodeURIComponent(pathname.slice(6)) } }
    catch { return { view: 'not-found' } }
  }
  if (pathname === '/ingresar' || pathname === '/admin/login') return { view: 'login' }
  if (pathname === '/registro') return { view: 'register' }
  if (pathname === '/restablecer') return { view: 'reset', token: readResetToken(search) }
  if (pathname === '/cuenta') return { view: 'account' }
  if (pathname === '/cronologia') return { view: 'timeline' }
  if (pathname === '/admin') return { view: 'admin' }
  return { view: 'not-found' }
}

export function pageUrl(page) {
  if (page.view === 'home') return '/'
  if (page.view === 'weapon') return `/arma/${encodeURIComponent(page.id)}`
  if (page.view === 'login') return '/ingresar'
  if (page.view === 'register') return '/registro'
  if (page.view === 'reset') return '/restablecer'
  if (page.view === 'account') return '/cuenta'
  if (page.view === 'timeline') return '/cronologia'
  if (page.view === 'admin') return '/admin'
  if (page.view === 'queries') return '/consultas'
  if (page.view === 'map') return page.codigo ? `/mapa/${encodeURIComponent(String(page.codigo).toLowerCase())}` : '/mapa'
  const params = new URLSearchParams()
  if (page.search) params.set('q', page.search)
  if (page.category) params.set('categoria', page.category)
  if (page.conflict) params.set('conflicto', page.conflict)
  return `/enciclopedia${params.size ? `?${params}` : ''}`
}

export function validarNuevaPassword(password, confirmPassword) {
  if (!password || !confirmPassword) return 'Completa ambos campos de contraseña.'
  if (password !== confirmPassword) return 'Las contraseñas no coinciden.'
  return null
}

export function validarCambioPassword(passwordActual, passwordNueva, confirmarPassword) {
  if (!passwordActual || !passwordNueva || !confirmarPassword) {
    return 'Completa todos los campos de contraseña.'
  }
  return validarNuevaPassword(passwordNueva, confirmarPassword)
}
