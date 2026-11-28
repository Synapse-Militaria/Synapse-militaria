const URL_API_BREVO = 'https://api.brevo.com/v3/smtp/email';
const NOMBRE_REMITENTE = 'Synapse-Militaria';
const TIEMPO_MAXIMO_MS = 8000;

function construirEnlace(ruta = '') {
  const base = (process.env.URL_PUBLICA || '').trim().replace(/\/+$/, '');
  const rutaLimpia = String(ruta).replace(/^\/+/, '');
  if (!base) return rutaLimpia ? `/${rutaLimpia}` : '';
  return rutaLimpia ? `${base}/${rutaLimpia}` : base;
}

async function enviarCorreo({ para, nombre, asunto, html, texto }) {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const remitente = (process.env.CORREO_REMITENTE || '').trim();
  if (!apiKey || !remitente) return false;

  try {
    const respuesta = await fetch(URL_API_BREVO, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: NOMBRE_REMITENTE, email: remitente },
        to: [{ email: para, name: nombre }],
        subject: asunto,
        htmlContent: html,
        textContent: texto,
      }),
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    });

    if (!respuesta.ok) {
      console.error(`Error al enviar correo mediante el servicio externo (HTTP ${respuesta.status}).`);
      return false;
    }

    return true;
  } catch {
    console.error('Error al conectar con el servicio externo de correo.');
    return false;
  }
}

module.exports = { enviarCorreo, construirEnlace };