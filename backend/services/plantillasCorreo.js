const { construirEnlace } = require('./correo');

const ESCAPES_HTML = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escaparHtml(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, caracter => ESCAPES_HTML[caracter]);
}

function normalizarNombre(nombre) {
  return String(nombre || 'Usuario').trim() || 'Usuario';
}

function formatearFechaChile(fecha) {
  const instante = fecha instanceof Date && !Number.isNaN(fecha.getTime()) ? fecha : new Date(fecha || Date.now());
  const fechaValida = Number.isNaN(instante.getTime()) ? new Date() : instante;
  return new Intl.DateTimeFormat('es-CL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'America/Santiago',
  }).format(fechaValida);
}

function envolverHtml({ titulo, cuerpoHtml }) {
  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:24px;background-color:#0f1419;color:#e2e8f0;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#182026;border:1px solid #2d3748;border-radius:6px;">
    <tr>
      <td style="padding:20px 24px;border-bottom:1px solid #2d3748;">
        <strong style="font-size:16px;letter-spacing:0.5px;color:#f8fafc;">Synapse-Militaria</strong>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;font-size:14px;line-height:1.6;color:#cbd5e1;">
        <h1 style="margin:0 0 16px;font-size:18px;color:#f8fafc;">${escaparHtml(titulo)}</h1>
        ${cuerpoHtml}
      </td>
    </tr>
    <tr>
      <td style="padding:16px 24px;border-top:1px solid #2d3748;font-size:12px;color:#94a3b8;">
        Mensaje automático de Synapse-Militaria. No respondas a este correo.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function recuperacion({ nombre, enlace }) {
  const nombreTexto = normalizarNombre(nombre);
  const nombreSeguro = escaparHtml(nombreTexto);
  const enlaceSeguro = escaparHtml(enlace);

  const asunto = 'Restablece tu contraseña en Synapse-Militaria';

  const cuerpoHtml = `<p style="margin:0 0 14px;">Hola ${nombreSeguro},</p>
<p style="margin:0 0 14px;">Recibimos una solicitud para restablecer la contraseña de tu cuenta en Synapse-Militaria.</p>
<p style="margin:20px 0;">
  <a href="${enlaceSeguro}" style="display:inline-block;padding:12px 20px;background-color:#4b5563;color:#f8fafc;text-decoration:none;border-radius:4px;font-weight:bold;">Restablecer contraseña</a>
</p>
<p style="margin:0 0 14px;font-size:13px;color:#94a3b8;">Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
<a href="${enlaceSeguro}" style="color:#93c5fd;word-break:break-all;">${enlaceSeguro}</a></p>
<p style="margin:0 0 10px;">Este enlace vence en <strong>30 minutos</strong> y solo puede utilizarse una vez.</p>
<p style="margin:0;font-size:13px;color:#94a3b8;">Si no solicitaste este cambio, puedes ignorar este correo de forma segura.</p>`;

  const html = envolverHtml({ titulo: 'Restablecimiento de contraseña', cuerpoHtml });

  const texto = [
    `Hola ${nombreTexto},`,
    '',
    'Recibimos una solicitud para restablecer la contraseña de tu cuenta en Synapse-Militaria.',
    '',
    'Abre el siguiente enlace para crear una nueva contraseña:',
    enlace,
    '',
    'Este enlace vence en 30 minutos y solo puede utilizarse una vez.',
    'Si no solicitaste este cambio, puedes ignorar este correo de forma segura.',
  ].join('\n');

  return { asunto, html, texto };
}

function bienvenida({ nombre }) {
  const nombreTexto = normalizarNombre(nombre);
  const nombreSeguro = escaparHtml(nombreTexto);
  const enlace = construirEnlace('');
  const enlaceSeguro = escaparHtml(enlace);

  const asunto = 'Bienvenido a Synapse-Militaria';

  const cuerpoHtml = `<p style="margin:0 0 14px;">Hola ${nombreSeguro},</p>
<p style="margin:0 0 14px;">Te damos la bienvenida a Synapse-Militaria. Tu cuenta fue creada con el rango <strong>Soldado (Usuario)</strong> y ya puedes consultar la enciclopedia histórica de armamento, conflictos y países.</p>
<p style="margin:20px 0;">
  <a href="${enlaceSeguro}" style="display:inline-block;padding:12px 20px;background-color:#4b5563;color:#f8fafc;text-decoration:none;border-radius:4px;font-weight:bold;">Ir a Synapse-Militaria</a>
</p>
<p style="margin:0;font-size:13px;color:#94a3b8;">Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
<a href="${enlaceSeguro}" style="color:#93c5fd;word-break:break-all;">${enlaceSeguro}</a></p>`;

  const html = envolverHtml({ titulo: 'Bienvenido a Synapse-Militaria', cuerpoHtml });

  const texto = [
    `Hola ${nombreTexto},`,
    '',
    'Te damos la bienvenida a Synapse-Militaria.',
    'Tu cuenta fue creada con el rango Soldado (Usuario) y ya puedes consultar la enciclopedia.',
    '',
    'Accede desde el siguiente enlace:',
    enlace,
  ].join('\n');

  return { asunto, html, texto };
}

function passwordCambiada({ nombre, fecha }) {
  const nombreTexto = normalizarNombre(nombre);
  const nombreSeguro = escaparHtml(nombreTexto);
  const fechaTexto = formatearFechaChile(fecha);
  const fechaSegura = escaparHtml(fechaTexto);
  const enlaceIngresar = construirEnlace('/ingresar');
  const enlaceSeguro = escaparHtml(enlaceIngresar);

  const asunto = 'Tu contraseña de Synapse-Militaria fue cambiada';

  const cuerpoHtml = `<p style="margin:0 0 14px;">Hola ${nombreSeguro},</p>
<p style="margin:0 0 14px;">Te avisamos que la contraseña de tu cuenta en Synapse-Militaria fue cambiada el <strong>${fechaSegura}</strong> (hora de Chile).</p>
<p style="margin:0 0 14px;">Si no fuiste tú, usa la opción <strong>«¿Olvidó su contraseña?»</strong> para recuperarla de inmediato:</p>
<p style="margin:20px 0;">
  <a href="${enlaceSeguro}" style="display:inline-block;padding:12px 20px;background-color:#4b5563;color:#f8fafc;text-decoration:none;border-radius:4px;font-weight:bold;">Ir a iniciar sesión</a>
</p>
<p style="margin:0;font-size:13px;color:#94a3b8;">Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
<a href="${enlaceSeguro}" style="color:#93c5fd;word-break:break-all;">${enlaceSeguro}</a></p>`;

  const html = envolverHtml({ titulo: 'Contraseña actualizada', cuerpoHtml });

  const texto = [
    `Hola ${nombreTexto},`,
    '',
    `Te avisamos que la contraseña de tu cuenta en Synapse-Militaria fue cambiada el ${fechaTexto} (hora de Chile).`,
    '',
    'Si no fuiste tú, usa "¿Olvidó su contraseña?" para recuperarla en:',
    enlaceIngresar,
  ].join('\n');

  return { asunto, html, texto };
}

module.exports = { escaparHtml, recuperacion, bienvenida, passwordCambiada };
