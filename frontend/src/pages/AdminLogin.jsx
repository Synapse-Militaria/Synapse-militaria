import { useState } from 'react'
import { Modal } from '../components/Nav'
import { request } from '../services/api'

const inputClass = 'w-full bg-background border border-border text-foreground font-mono text-sm px-3 py-2.5 placeholder:text-muted-foreground focus:outline-none focus:border-primary'

export default function AdminLogin({ navigate, onLogin, onDemoLogin, mode, message }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [recovering, setRecovering] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try { await onLogin(email.trim().toLowerCase(), password) }
    catch (error) { setError(error.message) }
    finally { setLoading(false) }
  }

  return <main className="min-h-screen bg-background bg-grid flex items-center justify-center px-4 pt-24 pb-12">
    <div className="w-full max-w-sm">
      <div className="text-center mb-8">
        <button onClick={() => navigate({ view: 'home' })} className="font-heading text-2xl font-bold uppercase tracking-widest text-primary mb-1">SYNAPSE-MILITARIA</button>
        <h1 className="font-mono text-xs text-muted-foreground tracking-widest uppercase">Iniciar sesión</h1>
      </div>
      {message && <p role="status" className="border border-primary/40 text-primary p-3 mb-4 text-sm">{message}</p>}
      {mode === 'demo' ? <div className="bg-card border border-border p-6 space-y-4">
        <p className="font-mono text-xs text-secondary-foreground leading-relaxed">Modo de presentación sin conexión con el servidor. En este modo los cambios quedan solo en este navegador y se pierden al recargar la página.</p>
        <button type="button" onClick={onDemoLogin} className="w-full bg-primary text-primary-foreground font-mono text-xs font-semibold py-3 uppercase tracking-widest hover:bg-primary/90">Entrar en modo demostración</button>
      </div> : <form onSubmit={handleSubmit} className="bg-card border border-border p-6 space-y-4">
        <label className="block">
          <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase block mb-1.5">Correo electrónico</span>
          <input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" className={inputClass} required maxLength={254} />
        </label>
        <label className="block">
          <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase block mb-1.5">Contraseña</span>
          <input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" className={inputClass} required maxLength={128} />
        </label>
        {error && <p role="alert" className="border border-accent bg-accent/15 text-accent-foreground font-mono text-xs px-3 py-3">{error}</p>}
        <button type="submit" disabled={loading || mode === 'loading'} className="w-full bg-primary text-primary-foreground font-mono text-xs font-semibold py-3 uppercase tracking-widest hover:bg-primary/90">{loading ? 'Verificando…' : mode === 'loading' ? 'Comprobando conexión…' : 'Acceder al sistema'}</button>
        <div className="text-center pt-1"><button type="button" onClick={() => setRecovering(true)} className="font-mono text-xs text-muted-foreground hover:text-primary">¿Olvidó su contraseña?</button></div>
      </form>}
      <div className="text-center mt-5 space-y-3">
        <div><button type="button" onClick={() => navigate({ view: 'register' })} className="font-mono text-xs text-muted-foreground hover:text-primary">¿No tienes cuenta? Crear cuenta</button></div>
        <div><button type="button" onClick={() => navigate({ view: 'home' })} className="font-mono text-xs text-muted-foreground hover:text-primary uppercase tracking-widest">← Volver al inicio</button></div>
      </div>
    </div>
    {recovering && <RecoveryModal mode={mode} initialEmail={email} onClose={() => setRecovering(false)} />}
  </main>
}

function RecoveryModal({ mode, initialEmail, onClose }) {
  const [email, setEmail] = useState(initialEmail)
  const [sent, setSent] = useState(false)
  const [apiMessage, setApiMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const isDemo = mode === 'demo'

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (!isDemo) {
        const data = await request('/auth/recuperar', { method: 'POST', body: { email: email.trim().toLowerCase() } })
        setApiMessage(data?.message || '')
      }
      setSent(true)
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  return <Modal title="Recuperación de contraseña" onClose={onClose}>
    {sent ? (isDemo ? <div role="status" className="space-y-4">
      <p className="border border-green-800 bg-green-950 p-4 text-green-400">Simulación de recuperación completada.</p>
      <p className="text-secondary-foreground">Se mostró el flujo de recuperación para {email}. No se guardó una solicitud ni se generó o envió un enlace. La contraseña no cambió.</p>
      <button onClick={onClose} className="bg-primary text-primary-foreground px-4 py-2 font-mono text-xs uppercase">Volver al ingreso</button>
    </div> : <div role="status" className="space-y-4">
      <p className="border border-green-800 bg-green-950 p-4 text-green-400">{apiMessage}</p>
      <p className="text-secondary-foreground">Revisa también la carpeta de spam. El enlace vence en 30 minutos.</p>
      <button onClick={onClose} className="bg-primary text-primary-foreground px-4 py-2 font-mono text-xs uppercase">Volver al ingreso</button>
    </div>) : <form onSubmit={submit} className="space-y-5">
      <p className="text-secondary-foreground">{isDemo ? 'Ingresa tu correo para ver la simulación de recuperación. Este formulario no envía correos ni modifica contraseñas.' : 'Ingresa el correo de tu cuenta y te enviaremos un enlace para restablecer la contraseña.'}</p>
      <label className="block"><span className="block mb-2 font-mono text-xs text-muted-foreground">Correo de recuperación</span><input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required maxLength={254} className={inputClass} /></label>
      {error && <p role="alert" className="text-accent-foreground">{error}</p>}
      <button disabled={busy || mode === 'loading'} className="bg-primary text-primary-foreground px-4 py-3 font-mono text-xs uppercase disabled:opacity-50">{isDemo ? (busy ? 'Procesando…' : 'Simular recuperación') : (busy ? 'Enviando…' : mode === 'loading' ? 'Comprobando conexión…' : 'Enviar enlace')}</button>
    </form>}
  </Modal>
}
