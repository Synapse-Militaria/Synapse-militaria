import { useState } from 'react'
import { request } from '../services/api'
import { validarNuevaPassword } from '../utils/recovery'

const inputClass = 'w-full bg-background border border-border text-foreground font-mono text-sm px-3 py-2.5 placeholder:text-muted-foreground focus:outline-none focus:border-primary'
const ERROR_ENLACE = 'El enlace no es válido o ya venció. Solicita uno nuevo.'

export default function ResetPassword({ token, navigate, mode }) {
  const [resetToken] = useState(token || '')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const enlaceInvalido = /enlace no es válido|venció/i.test(error)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    const validationError = validarNuevaPassword(password, confirmPassword)
    if (validationError) {
      setError(validationError)
      return
    }
    setLoading(true)
    try {
      const data = await request('/auth/restablecer', {
        method: 'POST',
        body: { token: resetToken, password },
      })
      setSuccessMessage(data?.message || 'Contraseña actualizada. Ya puedes iniciar sesión.')
      setPassword('')
      setConfirmPassword('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return <main className="min-h-screen bg-background bg-grid flex items-center justify-center px-4 pt-24 pb-12">
    <div className="w-full max-w-sm">
      <div className="text-center mb-8">
        <button onClick={() => navigate({ view: 'home' })} className="font-heading text-2xl font-bold uppercase tracking-widest text-primary mb-1">SYNAPSE-MILITARIA</button>
        <h1 className="font-mono text-xs text-muted-foreground tracking-widest uppercase">Restablecer contraseña</h1>
      </div>

      {mode === 'demo' ? <div className="bg-card border border-border p-6 space-y-4">
        <p className="font-mono text-xs text-secondary-foreground leading-relaxed">Para restablecer la contraseña se necesita conexión con la API.</p>
      </div> : !resetToken ? <div className="bg-card border border-border p-6 space-y-4">
        <p role="alert" className="border border-accent bg-accent/15 text-accent-foreground font-mono text-xs px-3 py-3">{ERROR_ENLACE}</p>
        <button type="button" onClick={() => navigate({ view: 'login' })} className="w-full bg-primary text-primary-foreground font-mono text-xs font-semibold py-3 uppercase tracking-widest hover:bg-primary/90">Pedir un enlace nuevo</button>
      </div> : successMessage ? <div role="status" className="bg-card border border-border p-6 space-y-4">
        <p className="border border-green-800 bg-green-950 text-green-400 font-mono text-xs px-3 py-3">{successMessage}</p>
        <button type="button" onClick={() => navigate({ view: 'login' })} className="w-full bg-primary text-primary-foreground font-mono text-xs font-semibold py-3 uppercase tracking-widest hover:bg-primary/90">Ir a iniciar sesión</button>
      </div> : <form onSubmit={handleSubmit} className="bg-card border border-border p-6 space-y-4">
        <label className="block">
          <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase block mb-1.5">Nueva contraseña</span>
          <input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" className={inputClass} maxLength={128} />
          <span className="block mt-1.5 font-mono text-xs text-muted-foreground leading-relaxed">Mínimo 12 caracteres y que no contenga la parte del correo antes de la @.</span>
        </label>
        <label className="block">
          <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase block mb-1.5">Confirmar contraseña</span>
          <input type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} autoComplete="new-password" className={inputClass} maxLength={128} />
        </label>
        {error && <div className="space-y-3">
          <p role="alert" className="border border-accent bg-accent/15 text-accent-foreground font-mono text-xs px-3 py-3">{error}</p>
          {enlaceInvalido && <button type="button" onClick={() => navigate({ view: 'login' })} className="w-full border border-primary/50 text-primary font-mono text-xs font-semibold py-2.5 uppercase tracking-widest hover:bg-primary/10">Pedir un enlace nuevo</button>}
        </div>}
        <button type="submit" disabled={loading || mode === 'loading'} className="w-full bg-primary text-primary-foreground font-mono text-xs font-semibold py-3 uppercase tracking-widest hover:bg-primary/90 disabled:opacity-50">{loading ? 'Actualizando…' : mode === 'loading' ? 'Comprobando conexión…' : 'Restablecer contraseña'}</button>
      </form>}

      <div className="text-center mt-5 space-y-3">
        <div><button type="button" onClick={() => navigate({ view: 'login' })} className="font-mono text-xs text-muted-foreground hover:text-primary">Volver a iniciar sesión</button></div>
        <div><button type="button" onClick={() => navigate({ view: 'home' })} className="font-mono text-xs text-muted-foreground hover:text-primary uppercase tracking-widest">← Volver al inicio</button></div>
      </div>
    </div>
  </main>
}
