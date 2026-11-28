import { useState } from 'react'
import { request } from '../services/api'
import { rangoDe } from '../services/soldados'
import { validarCambioPassword } from '../utils/recovery'

const inputClass = 'w-full bg-background border border-border text-foreground font-mono text-sm px-3 py-2.5 placeholder:text-muted-foreground focus:outline-none focus:border-primary'

export default function Account({ navigate, session, token, mode }) {
  const [passwordActual, setPasswordActual] = useState('')
  const [passwordNueva, setPasswordNueva] = useState('')
  const [confirmarPassword, setConfirmarPassword] = useState('')
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSuccessMessage('')
    const validationError = validarCambioPassword(passwordActual, passwordNueva, confirmarPassword)
    if (validationError) {
      setError(validationError)
      return
    }
    setLoading(true)
    try {
      const data = await request('/auth/cambiar-password', {
        method: 'POST',
        body: { password_actual: passwordActual, password_nueva: passwordNueva },
        token,
      })
      setSuccessMessage(data?.message || 'Contraseña actualizada.')
      setPasswordActual('')
      setPasswordNueva('')
      setConfirmarPassword('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return <main className="min-h-screen bg-background bg-grid flex items-center justify-center px-4 pt-24 pb-12">
    <div className="w-full max-w-sm space-y-6">
      <div className="text-center">
        <button onClick={() => navigate({ view: 'home' })} className="font-heading text-2xl font-bold uppercase tracking-widest text-primary mb-1">SYNAPSE-MILITARIA</button>
        <h1 className="font-mono text-xs text-muted-foreground tracking-widest uppercase">Mi cuenta</h1>
      </div>

      <section className="bg-card border border-border p-6 space-y-3">
        <div>
          <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase block">Nombre</span>
          <p className="font-mono text-sm text-foreground">{session?.nombre || '—'}</p>
        </div>
        <div>
          <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase block">Correo electrónico</span>
          <p className="font-mono text-sm text-foreground break-all">{session?.email || '—'}</p>
        </div>
        <div>
          <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase block">Rango</span>
          <p className="font-mono text-sm text-primary">{rangoDe(session?.rol)}</p>
        </div>
      </section>

      {!token ? <div className="bg-card border border-border p-6 space-y-4">
        <p className="font-mono text-xs text-secondary-foreground leading-relaxed">Para cambiar la contraseña se necesita conexión con la API.</p>
      </div> : <form onSubmit={handleSubmit} className="bg-card border border-border p-6 space-y-4">
        <h2 className="font-mono text-xs text-primary tracking-widest uppercase">Cambiar contraseña</h2>
        <label className="block">
          <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase block mb-1.5">Contraseña actual</span>
          <input type="password" value={passwordActual} onChange={event => setPasswordActual(event.target.value)} autoComplete="current-password" className={inputClass} maxLength={128} />
        </label>
        <label className="block">
          <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase block mb-1.5">Nueva contraseña</span>
          <input type="password" value={passwordNueva} onChange={event => setPasswordNueva(event.target.value)} autoComplete="new-password" className={inputClass} maxLength={128} />
          <span className="block mt-1.5 font-mono text-xs text-muted-foreground leading-relaxed">Mínimo 12 caracteres y que no contenga la parte del correo antes de la @.</span>
        </label>
        <label className="block">
          <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase block mb-1.5">Confirmar nueva contraseña</span>
          <input type="password" value={confirmarPassword} onChange={event => setConfirmarPassword(event.target.value)} autoComplete="new-password" className={inputClass} maxLength={128} />
        </label>
        {error && <p role="alert" className="border border-accent bg-accent/15 text-accent-foreground font-mono text-xs px-3 py-3">{error}</p>}
        {successMessage && <p role="status" className="border border-green-800 bg-green-950 text-green-400 font-mono text-xs px-3 py-3">{successMessage}</p>}
        <button type="submit" disabled={loading || mode === 'loading'} className="w-full bg-primary text-primary-foreground font-mono text-xs font-semibold py-3 uppercase tracking-widest hover:bg-primary/90 disabled:opacity-50">{loading ? 'Actualizando…' : mode === 'loading' ? 'Comprobando conexión…' : 'Cambiar contraseña'}</button>
      </form>}

      <div className="text-center">
        <button type="button" onClick={() => navigate({ view: 'home' })} className="font-mono text-xs text-muted-foreground hover:text-primary uppercase tracking-widest">← Volver al inicio</button>
      </div>
    </div>
  </main>
}
