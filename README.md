# Synapse-Militaria

Enciclopedia de armamento histórico con React, Vite y Tailwind CSS. El frontend utiliza una API de Express con MongoDB para el catálogo y PostgreSQL (Neon) para las cuentas, o los datos locales de presentación.

## Funcionalidades del frontend

| Pantalla | Funciones implementadas |
| --- | --- |
| Inicio | Buscador, armas destacadas, contadores y accesos al catálogo por categoría o conflicto. |
| Enciclopedia | Búsqueda por nombre, designación, descripción, país, calibre y otros datos de la ficha. Filtros combinables por categoría, país, conflicto y rango de años. Ordenamiento por nombre, año o cantidad de conflictos. |
| Consultas | Reporte de armas por país con filtros de año, tipo y mínimo de armas; agregación real de MongoDB con JOIN y agrupación. |
| Mapa | Mapa del mundo a pantalla completa con estilo de sala de mando (cuadrícula, líneas de escaneo, barrido de radar, reloj UTC y coordenadas del cursor) y los países del catálogo resaltados. Sobre cada capital hay un pin con la bandera del país (la URSS, sin bandera moderna, muestra «URSS»); los pines de Europa se abren en dos filas para que todos se puedan pulsar, y se usan con el mouse o con el teclado (Tab y Enter o Espacio). En pantallas chicas, debajo del mapa hay además un botón por país. Un país creado o editado desde el panel (**Países / Facciones**) aparece en el mapa según su código ISO 3166-1 de dos letras (tabla en `frontend/src/utils/codigosIso.js`): se resalta su territorio y su pin va en el centroide de su polígono más grande, con un desplazamiento elegido para no tapar a otros pines; si en un ancho no queda lugar, el punto sigue siendo un botón y el país está en la fila del celular. Los códigos históricos (SU, YU, CS y DD) se marcan en su capital sin pintar territorio. Un código que no está en la tabla o cuyo país no tiene forma en el mapa a escala 1:110m (micro-Estados como Mónaco) deja el país en la lista «Países del catálogo sin ubicación en el mapa». El formulario avisa en vivo qué pasará con el código y no deja guardar un código que ya usa otro país, porque `/mapa/<código>` abriría el país equivocado. Al elegir un país se muestra una animación de carga de 1,5 s (se salta con clic, Enter o Escape y no aparece con `prefers-reduced-motion`) y se abre su expediente en `/mapa/<código>` (por ejemplo `/mapa/us` o `/mapa/su`). Bajo la bandera y el nombre hay tres pestañas, que se recorren con las flechas, Inicio y Fin: **País** (tipo de facción, región, año de fundación, si existe actualmente, historia, papel del país en cada conflicto donde se usaron sus armas, con enlace a la Enciclopedia filtrada, y fuentes), **Armas del país** (las armas que se originaron en él, cada una con su ficha, y los conflictos donde se usaron, con cuántas armas del país participaron) e **Información** (datos calculados a partir del catálogo: primera y última guerra registradas, totales, arma más antigua y más reciente, armas por tipo, arma usada en más conflictos y período cubierto). Ver [Historia de los países](#historia-de-los-países-paises_facciones). **← Volver al mapa** devuelve el foco al pin del país. Un código desconocido muestra «País no encontrado». Funciona con los datos de la API o con los locales. |
| Cronología | Línea de tiempo de conflictos (`/cronologia`) con fechas en UTC. Arriba, el total, el período y la superposición, con el año de más guerras activas. Una barra de control pegada al gráfico (Reproducir/Pausar, año en grande, guerras activas, selector de año y velocidad 1x/2x) mueve un cursor dorado sobre todo el gráfico. Debajo, un gráfico escalonado de guerras activas por año y un Gantt con una fila por conflicto: nombre completo y años a la izquierda, barra en la escala común con su duración, pastilla de ancho mínimo para las guerras de menos de 60 días, color por región según el teatro de operaciones (con leyenda) y bandas de época (Primera Guerra Mundial, Entreguerras, Segunda Guerra Mundial y Guerra Fría). Al pasar el mouse o enfocar una fila se resaltan la guerra y las que se superpusieron con ella, con un tooltip de fechas, duración, región y armas. El detalle muestra los conflictos simultáneos en una mini línea de tiempo con los días en común, y la secuencia de inicios (●) y fines (◆) se agrupa por década. En el celular, cada conflicto es una tarjeta con su barra en la escala común. Funciona con teclado y respeta `prefers-reduced-motion`. |
| Ficha del arma | Descripción histórica, especificaciones, galería ampliable, fuentes enlazadas y línea de tiempo de conflictos. |
| Ingreso administrativo | Formulario de correo y contraseña, mensajes de error, acceso al panel y modal «¿Olvidó su contraseña?» (en modo online solicita el enlace de recuperación por correo vía Brevo; en modo demostración mantiene la simulación). |
| Crear cuenta | Formulario de registro (nombre, correo y contraseña) que crea una cuenta con rol Usuario e inicia la sesión. |
| Restablecer contraseña | Accesible desde el enlace recibido por correo (`/restablecer?token=...`). Quita el token de la barra de direcciones apenas lo lee, valida y guarda la nueva contraseña y no inicia sesión automáticamente. |
| Mi cuenta | Accesible desde el menú con sesión iniciada (`/cuenta`). Muestra nombre, correo y rango de la cuenta, y permite cambiar la contraseña con conexión a la API. |
| Panel administrativo | Creación, edición y eliminación de armas, conflictos, países/facciones y referencias. En el formulario de armas, subida de imágenes a Cloudinary con la API conectada (ver [Subir imágenes a Cloudinary](#subir-imágenes-a-cloudinary)). Pestaña **Soldados**, solo para el Administrador General, para ascender cuentas de Usuario a Administrador (ver [Cuentas y roles](#cuentas-y-roles)). Confirmación de guardado y ventana de confirmación al eliminar. |

En Consultas, el botón **Descargar CSV** exporta el reporte de armas por país que está en pantalla como listado cruzado (una fila por arma con el país, su total, año promedio y tipos), en modo online o local, con un nombre de archivo según los filtros aplicados.

La búsqueda ignora mayúsculas y tildes. Cuando no hay coincidencias, muestra un estado vacío con un botón para restablecer todos los filtros.

La navegación utiliza las rutas `/`, `/enciclopedia`, `/consultas`, `/cronologia`, `/mapa`, `/mapa/:codigo`, `/arma/:id`, `/ingresar` (o `/admin/login`), `/registro`, `/restablecer`, `/cuenta` y `/admin`, sin recargar la página. Se pueden usar los botones Atrás y Adelante del navegador.

El menú principal adapta sus opciones según el rol de la sesión: sin sesión muestra **Iniciar sesión**; con sesión muestra el nombre y rol (`nombre · rol`) junto a **Cerrar sesión**, y habilita **Panel Admin** únicamente para cuentas con rol `Administrador` o `Administrador General`.

La pestaña Referencias edita las fuentes embebidas en las armas o los conflictos. La marca de fuente revisada se selecciona manualmente; no existe una verificación automática de su contenido.

## Arquitectura en la nube

La página y la API se publican juntas en Vercel. La API guarda el catálogo en MongoDB Atlas y las cuentas en Neon (PostgreSQL), envía correos con Brevo y firma las subidas de imágenes a Cloudinary. Los scripts de mantenimiento se ejecutan a mano desde el equipo del desarrollador.

```mermaid
flowchart LR
  navegador["Navegador<br/>React + Vite"]

  subgraph vercel["Vercel"]
    estatico["Frontend estático<br/>frontend/dist"]
    funcion["Función serverless /api<br/>api/index.js + Express"]
  end

  atlas[("MongoDB Atlas<br/>catálogo")]
  neon[("Neon PostgreSQL<br/>cuentas, roles y tokens<br/>de recuperación")]
  brevo["Brevo<br/>correos"]
  cloudinary["Cloudinary<br/>imágenes del catálogo"]
  flagcdn["flagcdn.com<br/>banderas"]
  equipo["Equipo del desarrollador<br/>seed, respaldo y migraciones"]

  navegador -->|"páginas, JS y CSS"| estatico
  navegador -->|"fetch /api con JWT"| funcion
  funcion -->|"Mongoose"| atlas
  funcion -->|"pg con SSL"| neon
  funcion -->|"API HTTP de correos"| brevo
  funcion -.->|"firma la subida en el servidor"| cloudinary
  navegador -->|"sube la imagen con la firma"| cloudinary
  navegador -->|"pide las banderas"| flagcdn
  equipo -->|"MONGO_URI"| atlas
  equipo -->|"NEON_URI"| neon
```

La flecha punteada indica que la API no se conecta a Cloudinary: calcula la firma con `CLOUDINARY_API_SECRET` y el navegador envía el archivo directamente a Cloudinary (ver [Subir imágenes a Cloudinary](#subir-imágenes-a-cloudinary)). Las 18 fotografías de la ampliación se cargan desde Wikimedia Commons (ver [Datos, sesión y simulaciones](#datos-sesión-y-simulaciones)).

| Servicio | Para qué se usa | Qué guarda o hace | Variables de entorno |
| --- | --- | --- | --- |
| Vercel | Publicar la página y la API | Publica `frontend/dist` (build de Vite) y ejecuta `api/index.js` como función serverless: conecta MongoDB una vez por instancia y entrega cada petición a Express (`backend/app.js`). `vercel.json` envía `/api/*` a la función, el resto a `index.html` y agrega cabeceras de seguridad. | `JWT_SECRET`, `FRONTEND_ORIGINS` (opcional); en el build, `VITE_API_URL` y `VITE_API_TIMEOUT_MS` (opcionales). Las variables de los otros servicios también se configuran en Vercel ([Desplegar en Vercel](#desplegar-en-vercel)). |
| MongoDB Atlas | Catálogo documental | Colecciones `Armas`, `Paises_Facciones`, `Eventos_Conflictos` y `Migraciones_Catalogo` (registro de las migraciones del seed y de `migrar:historia`). Las colecciones antiguas `Administradores` y `Sesiones` se eliminaron el 29-11-2026; las cuentas están solo en Neon. | `MONGO_URI` |
| Neon (PostgreSQL) | Cuentas y autenticación | Tablas `roles`, `usuarios`, `recuperaciones_password` y `favoritos` (preparada; todavía no la usa ninguna ruta). Ver [Cuentas y roles](#cuentas-y-roles). | `NEON_URI` |
| Cloudinary | Imágenes subidas desde el panel | Guarda los archivos y los entrega desde `res.cloudinary.com`. La API solo firma la subida (`POST /api/multimedia/firma`); `migrar:imagenes` sube las fotos que ya estaban en las fichas. | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| Brevo | Correos transaccionales | Envía, por su API HTTP, el enlace de recuperación, la bienvenida al registrarse y el aviso de contraseña cambiada. Ver [Correos con Brevo](#correos-con-brevo). | `BREVO_API_KEY`, `CORREO_REMITENTE`, `URL_PUBLICA` |
| flagcdn.com | Banderas del mapa | El navegador carga las banderas de los pines y de los expedientes; si una no carga, se muestra el código del país. | Ninguna |

### Por qué dos bases de datos

El catálogo es documental: cada ficha de `Armas` incluye sus eventos, su multimedia y sus referencias, y cada país de `Paises_Facciones` guarda su historia y su papel en los conflictos con referencias a `Eventos_Conflictos` (ver [Historia de los países](#historia-de-los-países-paises_facciones)). MongoDB lee una ficha completa en una sola consulta y admite fichas con campos distintos. Las cuentas, en cambio, necesitan relaciones y reglas estrictas: `usuarios` referencia a `roles`, el correo es `UNIQUE`, `recuperaciones_password` y `favoritos` se borran con `ON DELETE CASCADE` cuando se elimina una cuenta, y los cambios de contraseña o de rol se hacen en transacciones. PostgreSQL garantiza esas restricciones en la propia base.

### Recorrido de una petición

**a) Un administrador edita un arma**

1. El panel envía `PUT /api/armas/:id` con `Authorization: Bearer <token>`.
2. En Vercel, `api/index.js` asegura la conexión a MongoDB y pasa la petición a Express.
3. `auth.autenticar` verifica la firma y la vigencia del JWT y consulta en Neon que la cuenta siga activa, junto con su rol (`usuarios` unida a `roles`).
4. `requerirRol('Administrador General', 'Administrador')` responde `403` si el rol no corresponde, y `validarId` revisa el identificador.
5. `updateArma` abre una transacción de MongoDB. Dentro de ella actualiza y valida la ficha, copia los datos del país y de cada conflicto, y actualiza `armas_involucradas` en `Eventos_Conflictos`.
6. La API responde con la ficha guardada. Si algo falla, la transacción no deja cambios a medias.

**b) Una persona pide recuperar su contraseña**

1. El modal «¿Olvidó su contraseña?» envía `POST /api/auth/recuperar` con el correo; esta ruta tiene su propio límite de intentos.
2. Si la cuenta existe y está activa, la API invalida los tokens pendientes y genera uno nuevo. En `recuperaciones_password` de Neon guarda solo su hash SHA-256, con vencimiento a 30 minutos.
3. Brevo envía el enlace `URL_PUBLICA/restablecer?token=…`. La respuesta es la misma exista o no el correo.
4. La página `/restablecer` quita el token de la barra de direcciones y envía `POST /api/auth/restablecer` con la nueva contraseña.
5. En una transacción de Neon se actualiza `password_hash` y se marcan como usados ese token y los demás pendientes.
6. Brevo envía el aviso de contraseña cambiada, y la persona inicia sesión con la contraseña nueva.

### Estructura del proyecto

```text
api/                  Entrada serverless de Vercel (index.js): conecta MongoDB y entrega la petición a Express.
backend/
  app.js              Rutas de la API, CORS y manejo de errores.
  neon.js             Pool de PostgreSQL (Neon) con SSL.
  seed.js             Carga inicial del catálogo y de la primera cuenta.
  config/             Conexión a MongoDB (database.js) y firma y verificación de JWT (jwt.js).
  controllers/        Lógica de cada ruta: catálogo y autenticación, cuentas, registro, recuperación y firma de Cloudinary.
  middleware/         Límite de intentos (loginLimiter.js) y control de roles (requerirRol.js).
  models/             Esquemas de Mongoose de Armas, Paises_Facciones y Eventos_Conflictos (armaModel.js).
  services/           Envío de correos por la API de Brevo y sus plantillas.
  utils/              Validación de cuentas, contraseñas con scrypt y firma de Cloudinary.
  scripts/            Tareas manuales: respaldo y migraciones.
  tests/              Pruebas del backend con node:test y bases simuladas.
database/             schema.sql de PostgreSQL, que se aplica a mano en Neon.
frontend/
  src/pages/          Una página por vista: Inicio, Enciclopedia, Consultas, Mapa, Cronología, Panel, cuenta…
  src/components/     Piezas compartidas: menú, ventana modal y mapa.
  src/services/       Llamadas a la API, CSV, reportes, Cloudinary y cuentas.
  src/utils/          Rutas (recovery.js) y cálculos del mapa y la cronología.
  src/data/           Catálogo local del modo demostración y del seed (mockData.js, historiaPaises.js).
  tests/              Pruebas del frontend.
vercel.json           Build, reescrituras de /api y de la SPA, y cabeceras de seguridad.
```

Para agregar una función:
- **API:** la ruta va en `backend/app.js`, con `auth.autenticar` y `requerirRol` si es protegida. La lógica va en `backend/controllers/` y sus pruebas en `backend/tests/`.
- **Página:** la página va en `frontend/src/pages/`. Su ruta se agrega en `resolvePage` y `pageUrl` de `frontend/src/utils/recovery.js`, y la página se muestra desde `frontend/src/App.jsx`.

### Comandos

Los de la raíz se ejecutan desde la carpeta principal y los de `frontend/` desde esa carpeta. En PowerShell se usa `npm.cmd` en lugar de `npm`.

| Comando | Dónde | Qué hace | Bases de datos |
| --- | --- | --- | --- |
| `npm start` | Raíz | Inicia la API local en `PORT` (3000 por defecto). | Lee y escribe según las peticiones: MongoDB de `MONGO_URI` (sin ella, el MongoDB local) y Neon. |
| `npm test` | Raíz | Pruebas del backend con modelos y bases simulados. | No se conecta a ninguna base. |
| `npm run seed` | Raíz | Carga el catálogo inicial sin pisar los datos existentes y crea la primera cuenta si se definen `ADMIN_EMAIL` y `ADMIN_PASSWORD`. | Escribe en MongoDB y en Neon. |
| `npm run seed -- --check` | Raíz | Valida los datos iniciales y sus relaciones. | No escribe ni se conecta a MongoDB. Al cargarse, `neon.js` solo comprueba la conexión a Neon con `SELECT 1` si hay `NEON_URI`. |
| `npm run respaldo` | Raíz | Copia todas las colecciones y tablas en `backups/` ([Respaldos](#respaldos)). | Solo lee MongoDB y Neon. |
| `npm run migrar:admin` | Raíz | Copia las cuentas de la colección antigua `Administradores` a la tabla `usuarios`. Solo sirve para una base antigua que todavía tenga esa colección; en la base actual ya no queda nada que copiar. No tiene modo de prueba. | Lee MongoDB y escribe en Neon (las cuentas con el mismo correo no se tocan). |
| `npm run migrar:imagenes` | Raíz | Sube a Cloudinary las fotos de las fichas ([Migrar las imágenes](#migrar-las-imágenes-de-las-fichas-existentes)). | Sin `--aplicar`, solo lee MongoDB. Con `--aplicar`, respalda, sube a Cloudinary y escribe las URLs nuevas en MongoDB. |
| `npm run migrar:historia` | Raíz | Agrega la historia, el papel en los conflictos y las fuentes a los países ([Historia de los países](#historia-de-los-países-paises_facciones)). | Sin `--aplicar`, solo lee MongoDB. Con `--aplicar`, respalda y escribe en `Paises_Facciones` y `Migraciones_Catalogo`. |
| `npm run dev` | `frontend/` | Servidor de desarrollo de Vite en `http://localhost:5173`. | Ninguna directa: usa la API de `VITE_API_URL` o `http://localhost:3000/api`. |
| `npm run build` | `frontend/` | Genera `frontend/dist`, lo mismo que publica Vercel. | Ninguna. |
| `npm run lint` | `frontend/` | Revisa el código con ESLint. | Ninguna. |
| `npm test` | `frontend/` | Pruebas del frontend con los datos locales. | Ninguna. |

## Exportación

**CSV:** descarga un archivo con los metadatos, especificaciones, eventos, multimedia y referencias de la ficha.

**PDF:** abre la impresión del navegador con los estilos de la ficha. El usuario selecciona **Guardar como PDF**. No es una descarga directa de un PDF generado por el servidor.

## Datos, sesión y simulaciones

Al iniciar, la página muestra 27 fichas locales, 12 conflictos y 8 países, y consulta la API. El catálogo abarca ocho categorías, desde armas blancas y artillería hasta vehículos blindados, con fotografías de archivo y fuentes enlazadas. El inicio presenta ocho armas destacadas y todos los conflictos en orden cronológico. Si responden los catálogos de armas, países y conflictos, utiliza esos datos, incluso cuando el catálogo está vacío. En ese modo, las operaciones del panel se envían a la API autenticada y se guardan en MongoDB.

Si la API no responde, se mantiene el modo de presentación. En ese modo el ingreso se realiza con el botón **Entrar en modo demostración** y los cambios del panel quedan en memoria: se pierden al recargar la página. El aviso permite reintentar la conexión; pide confirmación antes de reemplazar cambios locales y los conserva si la reconexión falla. Al reconectar, se requiere ingresar nuevamente para administrar MongoDB. En producción, la API se busca en `/api` del mismo dominio si no se define `VITE_API_URL`. El timeout predeterminado es de 15000 ms y puede configurarse con `VITE_API_TIMEOUT_MS` en `frontend/.env.local`.

La sesión del frontend está en memoria. Termina al recargar, al cerrar sesión, tras 15 minutos de inactividad o al vencer su duración máxima de 30 minutos.

La API ofrece consultas individuales en `GET /api/paises/:id` y `GET /api/conflictos/:id`. Su búsqueda de armas consulta nombre, designación, descripción, etiquetas, calibre, país y conflicto con expresiones regulares escapadas que toleran tildes. Las operaciones compuestas del catálogo usan transacciones y requieren el replica set configurado en Compose; la actualización de armas asociadas a un conflicto se escribe en un solo lote.

Las tipografías y las fotografías originales se sirven localmente desde `frontend/public/`. Las 18 fotografías de la ampliación se cargan desde Wikimedia Commons y requieren conexión a internet; no se descargaron porque la autorización de red no se completó. Los créditos de todas las fotos están en `frontend/public/images/CREDITOS.md` y las licencias de tipografías en `frontend/public/fonts/LICENCIAS.txt`. Las fuentes históricas se consultan desde los enlaces de cada ficha.

La geometría del mapa viene del paquete `world-atlas` (`countries-110m.json`, licencia ISC, con datos de Natural Earth, de dominio público) y se dibuja con `d3-geo` y `topojson-client`; se carga aparte, solo al abrir `/mapa`. Las banderas de los pines y de los expedientes se cargan desde flagcdn.com y requieren conexión a internet; si una no carga, se muestra el código del país. La Unión Soviética no existe en los mapas actuales: se marca en Moscú sin pintar ningún territorio actual y se muestra sin bandera moderna.

### Historia de los países (Paises_Facciones)

Cada documento de `Paises_Facciones` puede tener tres campos opcionales, que el expediente muestra en la pestaña **País**. Los países creados desde el panel no los tienen y siguen validando; el formulario de países no los envía, así que editar un país desde el panel (`PUT /api/paises/:id`) no los borra. `GET /api/paises` y `GET /api/paises/:id` los devuelven con el resto del documento.

| Campo | Tipo | Reglas |
| --- | --- | --- |
| `historia` | Texto | Máximo 2000 caracteres. |
| `papel_conflictos` | Lista de `{ id_evento, papel }` | `id_evento` (ObjectId de `Eventos_Conflictos`) y `papel` (máximo 500 caracteres) son obligatorios; cada conflicto puede aparecer una sola vez. |
| `fuentes` | Lista de `{ titulo, url }` | `titulo` es obligatorio; `url` debe empezar con `http://`, `https://` o `/`. |

Ejemplo acortado (la URSS, como lo devuelve la API):

```json
{
  "_id": "6713f1a0c9d8e20015a4b002",
  "nombre": "Unión Soviética",
  "codigo_iso": "SU",
  "historia": "La Unión Soviética se fundó en 1922, tras la Revolución rusa y la guerra civil, y se disolvió en 1991. …",
  "papel_conflictos": [
    { "id_evento": "6713f1a0c9d8e20015a4b206", "papel": "No envió un ejército regular, pero fue la principal fuente extranjera de armamento de la República …" },
    { "id_evento": "6713f1a0c9d8e20015a4b204", "papel": "Intervino militarmente en diciembre de 1979 en apoyo del gobierno comunista afgano …" }
  ],
  "fuentes": [
    { "titulo": "Wikipedia: Unión Soviética", "url": "https://es.wikipedia.org/wiki/Uni%C3%B3n_Sovi%C3%A9tica" },
    { "titulo": "Wikipedia: Guerra civil española", "url": "https://es.wikipedia.org/wiki/Guerra_civil_espa%C3%B1ola" }
  ]
}
```

Los textos de los 8 países del mapa están en `frontend/src/data/historiaPaises.js` y se incorporan a `countries` de `mockData.js` por `codigo_iso`, así que los usan el modo demostración y el seed (`npm run seed -- --check` comprueba que cada `id_evento` exista en los conflictos). El seed no modifica los países que ya existen en Atlas; para agregarles estos campos se usa la migración:

| Comando | Resultado |
| --- | --- |
| `npm run migrar:historia` | Modo de prueba: lee Atlas sin escribir y muestra por país (solo el nombre) si se agregaría la historia y cuántos papeles y fuentes. |
| `npm run migrar:historia -- --aplicar` | Ejecuta el respaldo obligatorio y agrega con `$set` solo los campos que el documento no tiene, sin pisar textos editados. Solo incluye papeles cuyo conflicto existe en `Eventos_Conflictos` y registra la migración en `Migraciones_Catalogo`. Volver a ejecutarla no cambia nada. |
| `npm run migrar:historia -- --revertir backups/migracion-historia-AAAA-MM-DD_HH-mm-ss.json` | Muestra qué campos se quitarían. Añade `--aplicar` para quitarlos con `$unset` después de un nuevo respaldo; un campo editado después de la migración se conserva. |

La prueba requiere `MONGO_URI`; para aplicar o revertir también se requiere `NEON_URI`, porque el respaldo previo lee Atlas y Neon. Antes de escribir, la migración guarda en `backups/migracion-historia-AAAA-MM-DD_HH-mm-ss.json` los `_id` y los campos que agrega.

### Subir imágenes a Cloudinary

1. Copiar el **Cloud name**, la **API Key** y el **API Secret** de Cloudinary al `.env` de la raíz como `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` y `CLOUDINARY_API_SECRET`. En Vercel, agregar las mismas variables al entorno donde se usará la subida y volver a desplegar. El secreto se usa solo en el backend.
2. Con la API conectada, iniciar sesión como Administrador General o Administrador. En **Panel → Armamentos**, crear o editar una ficha y elegir un archivo con **Subir imagen a Cloudinary**. El formulario admite JPG, PNG y WebP de hasta 10 MB.
3. Tras la subida, el enlace se agrega a la lista de imágenes. Moverlo a la primera línea para usarlo como portada. Pulsar **Guardar armamento** para que MongoDB guarde el enlace y aparezca en la ficha. Los enlaces externos y las rutas `/images/` también se pueden usar en la lista.

`POST /api/multimedia/firma` verifica la sesión y el rol. El navegador usa la firma para enviar el archivo directamente a Cloudinary. Si se cancela la edición o se quita un enlace, el archivo subido sigue disponible en la biblioteca de Cloudinary.

#### Migrar las imágenes de las fichas existentes

Ejecuta los comandos desde la raíz. La prueba requiere `MONGO_URI` y las tres variables `CLOUDINARY_*`. Para aplicar una migración o una reversión también se requiere `NEON_URI`, porque el respaldo previo lee Atlas y Neon.

| Comando | Resultado |
| --- | --- |
| `npm run migrar:imagenes` | Consulta Atlas en modo de solo lectura. Enumera las fotos locales, de Wikimedia, de Cloudinary y de otros orígenes por ficha. |
| `npm run migrar:imagenes -- --aplicar` | Ejecuta el respaldo obligatorio, sube las fotos locales y de Wikimedia y actualiza las URLs de cada ficha si todas sus subidas se verificaron y las URLs originales siguen vigentes. |
| `npm run migrar:imagenes -- --revertir backups/migracion-imagenes-AAAA-MM-DD_HH-mm-ss.json` | Muestra qué URLs se restaurarían. Añade `--aplicar` para restaurarlas después de un nuevo respaldo, siempre que sigan apuntando a la URL registrada. |

El archivo `backups/migracion-imagenes-AAAA-MM-DD_HH-mm-ss.json` registra cada URL original, su reemplazo y la imagen a la que corresponde. Se guarda antes de actualizar cada ficha para poder recuperar una migración interrumpida. El script conserva la portada, el orden y la descripción. La reversión deja los archivos en la biblioteca de Cloudinary.

El modo demostración sigue usando las fotos locales y las URLs originales. La autoría y las licencias de Wikimedia permanecen vigentes y están en `frontend/public/images/CREDITOS.md`.

### Inicio de sesión con JWT

El inicio de sesión (`POST /api/auth/login`) busca la cuenta activa (`cuenta_activa = true`) en la tabla `usuarios` de PostgreSQL (Neon) mediante un `JOIN` con `roles`, compara la clave con `scrypt` (`timingSafeEqual`), actualiza `ultimo_acceso` y entrega un JWT. El frontend lo guarda solo en memoria y lo envía en cada solicitud protegida como `Authorization: Bearer <token>`. En cada ruta protegida, la API verifica la firma y vigencia del token y vuelve a consultar en PostgreSQL que la cuenta siga activa; `auth.autenticar` no revisa el rol. En las rutas que exigen un rol, `requerirRol` lo comprueba a continuación y responde 403 si la cuenta no lo tiene.

| Ruta | Autenticación | Rol requerido | Descripción |
| --- | --- | --- | --- |
| `POST /api/auth/login` | Sin token (con límite de intentos) | Ninguno | Valida credenciales en PostgreSQL, actualiza `ultimo_acceso` y emite el JWT. |
| `POST /api/auth/registro` | Sin token (con límite de intentos propio) | Ninguno | Crea una cuenta activa con el rol Usuario, guarda la clave con `scrypt` y emite el JWT. |
| `POST /api/auth/logout` | Requiere `Bearer <token>` | Cualquiera (cuenta activa) | Confirma el cierre de sesión para que el frontend descarte el token en memoria. |
| `POST /api/auth/recuperar` | Sin token (con límite de intentos propio) | Ninguno | Genera un token de recuperación (guardado como hash SHA-256 con vigencia de 30 minutos) y envía el enlace por correo vía Brevo si la cuenta activa existe; responde siempre el mismo mensaje. |
| `POST /api/auth/restablecer` | Sin token (comparte límite con recuperar) | Ninguno | Valida el token de recuperación y las reglas de contraseña, actualiza `password_hash` en una transacción e invalida los tokens pendientes de la cuenta. No inicia sesión automáticamente. |
| `POST /api/auth/cambiar-password` | Requiere `Bearer <token>` (con límite de intentos propio) | Cualquiera (cuenta activa) | Verifica la contraseña actual, valida la nueva contra las reglas, actualiza `password_hash` en una transacción e invalida los tokens de recuperación pendientes de la cuenta. |
| `POST /api/armas`, `PUT /api/armas/:id`, `DELETE /api/armas/:id` | Requiere `Bearer <token>` | Administrador General o Administrador | Creación, edición y eliminación de armas. |
| `POST /api/paises`, `PUT /api/paises/:id`, `DELETE /api/paises/:id` | Requiere `Bearer <token>` | Administrador General o Administrador | Creación, edición y eliminación de países o facciones. |
| `POST /api/conflictos`, `PUT /api/conflictos/:id`, `DELETE /api/conflictos/:id` | Requiere `Bearer <token>` | Administrador General o Administrador | Creación, edición y eliminación de conflictos. |
| `POST /api/multimedia/firma` | Requiere `Bearer <token>` | Administrador General o Administrador | Devuelve `cloudName` y los campos firmados (`api_key`, `timestamp`, `public_id` dentro de `synapse-militaria/catalogo/`, `allowed_formats` `jpg,png,webp`, `overwrite` `false` y `signature` SHA-256) para que el navegador suba la imagen directamente a Cloudinary. Responde con `Cache-Control: no-store`; `CLOUDINARY_API_SECRET` solo se usa para calcular la firma y nunca sale del servidor. |
| `GET /api/usuarios` | Requiere `Bearer <token>` | Administrador General | Lista las cuentas (`id`, `nombre`, `email`, `rol`, `cuenta_activa`, `ultimo_acceso`, `creado_en`) sin `password_hash`. |
| `POST /api/usuarios` | Requiere `Bearer <token>` | Administrador General | Crea una cuenta de administrador (rol Administrador General o Administrador). |
| `PATCH /api/usuarios/:id` | Requiere `Bearer <token>` | Administrador General | Activa o desactiva la cuenta (`cuenta_activa`) o cambia su rol. Uso de emergencia solo por la API; el panel solo lo usa para ascender a Administrador. |
| `DELETE /api/usuarios/:id` | Requiere `Bearer <token>` | Administrador General | Elimina una cuenta. Uso de emergencia solo por la API. |

Ejemplo de inicio de sesión en PowerShell:

```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/auth/login" `
  -ContentType "application/json" `
  -Body '{"email":"admin@ejemplo.cl","password":"clave-ficticia-de-prueba"}'
```

Ejemplo de respuesta (`{ success, data: { token, email, nombre, rol, expiresAt } }`):

```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOi...",
    "email": "admin@ejemplo.cl",
    "nombre": "Administrador",
    "rol": "Administrador General",
    "expiresAt": 1763331600000
  }
}
```

**Contenido del token y roles:**
- El payload del JWT contiene `sub` (id del usuario), `email`, `rol` y `exp` (además de `iat`), firmado con `HS256` y una duración de 30 minutos. Nunca lleva la contraseña ni el hash (`password_hash`), y `expiresAt` se entrega en milisegundos.
- Solo los roles `'Administrador General'` y `'Administrador'` pueden modificar el catálogo y pedir la firma de Cloudinary. Cualquier otro rol recibe `403`.

| Código | Caso | Mensaje exacto del código |
| --- | --- | --- |
| `400` | Datos inválidos en el login (correo o contraseña ausentes, no texto o fuera de largo) | `Ingresa un correo y una contraseña válidos.` |
| `400` | Correo inválido en recuperación de contraseña | `Ingresa un correo electrónico válido.` |
| `400` | Token mal formado, inexistente, vencido o ya usado en restablecer contraseña | `El enlace no es válido o ya venció. Solicita uno nuevo.` |
| `400` | Contraseña actual o nueva ausente, vacía o que no es texto en cambiar contraseña | `Ingresa tu contraseña actual y la nueva.` |
| `400` | Contraseña actual incorrecta en cambiar contraseña | `La contraseña actual no es correcta.` |
| `400` | Contraseña nueva igual a la actual en cambiar contraseña | `La nueva contraseña debe ser distinta de la actual.` |
| `400` | Contraseña nueva que no cumple las [reglas](#reglas-de-contraseña) en restablecer o cambiar contraseña | `La contraseña debe tener entre 12 y 128 caracteres.`, `La contraseña no puede ser admin123.` o `La contraseña no puede contener la parte del correo antes de la @.` |
| `401` | Credenciales inválidas o cuenta inactiva en el login | `Credenciales inválidas. Acceso denegado.` |
| `401` | Sesión vencida, token inválido o cuenta desactivada en rutas protegidas (incluida la firma de Cloudinary) | `La sesión venció. Inicia sesión nuevamente.` |
| `403` | Rol sin permiso para modificar el catálogo o pedir la firma de Cloudinary | `No tienes permiso para esta acción.` |
| `429` | Demasiados intentos en login, registro, recuperación/restablecimiento o cambio de contraseña (incluye `Retry-After`) | `Demasiados intentos de ingreso. Inténtalo de nuevo en 15 minutos.` |
| `503` | PostgreSQL no disponible en login, rutas protegidas, recuperación, restablecimiento o cambio de contraseña | `Servicio de autenticación no disponible temporalmente.` |
| `503` | Firma de Cloudinary sin `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` o `CLOUDINARY_API_SECRET`, o con un cloud name que tiene caracteres distintos de letras, números, `_` o `-` | `La subida de imágenes a Cloudinary no está configurada.` |

**Configuración de `JWT_SECRET`:**
- En producción (`NODE_ENV=production` o Vercel) es obligatoria y debe tener 32 caracteres o más; si falta o tiene menos de 32 caracteres, el login falla.
- En local es opcional: sin ella se usa una clave temporal en memoria, se muestra una advertencia en consola y los tokens dejan de servir al reiniciar el backend.

**Limitaciones:**
- El logout no invalida el token en el servidor: sigue siendo válido hasta que vence (30 minutos) y el frontend lo descarta de la memoria al cerrar sesión.
- El límite de 5 intentos por IP cada 15 minutos cuenta todos los intentos, vive en memoria, se reinicia al reiniciar el backend (se desactiva con `NODE_ENV=test`) y en Vercel no se comparte entre instancias.
- Al cambiar la contraseña, los JWT ya emitidos siguen valiendo hasta que vencen (30 minutos), porque el logout no invalida tokens en el servidor.

### Correos con Brevo

El backend envía correos transaccionales usando la API HTTP de Brevo (`POST https://api.brevo.com/v3/smtp/email`) sin librerías externas, mediante `fetch` nativo de Node.js y un tiempo máximo de 8 segundos:

- **Correo de recuperación:** al solicitar `POST /api/auth/recuperar` desde el modal «¿Olvidó su contraseña?» para una cuenta activa, se genera un token aleatorio de 32 bytes (64 caracteres hexadecimales) y se envía un enlace a `URL_PUBLICA/restablecer?token=<token>`. Al abrirlo, la página `/restablecer` lee el token, lo quita de la barra de direcciones (`history.replaceState`) y permite definir una nueva contraseña sin iniciar sesión automáticamente.
- **Correo de bienvenida:** al crear una cuenta en `POST /api/auth/registro`, se envía un correo de bienvenida indicando el rango Soldado (Usuario) y el enlace a `URL_PUBLICA`. Si el envío a Brevo falla, el registro igual termina bien (`201`).
- **Aviso de contraseña cambiada:** después del `COMMIT` en `POST /api/auth/cambiar-password` y en `POST /api/auth/restablecer`, se envía un aviso con la fecha y hora en formato `es-CL` (zona `America/Santiago`) y el enlace a `URL_PUBLICA/ingresar` por si la persona necesita usar «¿Olvidó su contraseña?». Si el envío a Brevo falla, la operación igual termina bien (`200`).
- **Seguridad del token:** en PostgreSQL solo se guarda el hash SHA-256 (`token_hash`), nunca el token en texto plano. Cada token vence en **30 minutos**, es de **un solo uso** e invalida los tokens anteriores sin usar de esa cuenta.
- **Privacidad de la respuesta:** `POST /api/auth/recuperar` siempre responde `200` con el mismo mensaje genérico, exista o no el correo.
- **Límites y entregabilidad:** el plan gratuito de Brevo permite hasta **300 correos al día** y, según el proveedor de destino, los mensajes pueden llegar a la carpeta de **spam**.

## Cuentas y roles

Las cuentas están en las tablas `usuarios` y `roles` de PostgreSQL (Neon). Cualquier cuenta activa puede iniciar sesión; los permisos dependen de su rol:

| Rol | Qué puede hacer |
| --- | --- |
| Usuario | Iniciar y cerrar sesión. Consulta el catálogo como cualquier visitante; recibe 403 al intentar modificar el catálogo o gestionar cuentas. |
| Administrador | Lo mismo que un Usuario, más crear, editar y eliminar armas, conflictos y países/facciones. |
| Administrador General | Lo mismo que un Administrador, más gestionar cuentas en `/api/usuarios`: listarlas, crear administradores, activarlas o desactivarlas, cambiar su rol y eliminarlas. No puede modificar su propia cuenta y siempre debe quedar al menos un Administrador General activo. |

El registro público (`POST /api/auth/registro`, con `nombre`, `email` y `password`) siempre crea una cuenta activa con el rol **Usuario** e inicia la sesión con la misma respuesta que el login. Ignora cualquier `rol`, `rol_id` o `cuenta_activa` enviado en el body, aplica las mismas reglas de contraseña que el seed y tiene su propio límite de 5 intentos por IP cada 15 minutos, separado del login.

Solo el Administrador General puede ascender una cuenta a Administrador, con `PATCH /api/usuarios/:id` y el body `{"rol":"Administrador"}`. Con `{"rol":"Usuario"}` se le quita ese rol.

En el panel, la pestaña **Soldados** (visible solo para el Administrador General y con conexión a la API) lista las cuentas con nombres de rango: Soldado (Usuario), Oficial del Consejo (Administrador) y General (Administrador General). Permite buscar por nombre o correo y ascender a un Usuario activo a Administrador, previa confirmación. La API aplica el nuevo rol de inmediato; la persona ascendida verá el panel la próxima vez que inicie sesión. Desactivar, bajar de rol y eliminar cuentas existen solo en la API (`PATCH` y `DELETE /api/usuarios/:id`) como medida de emergencia y no se muestran en la página.

### Tablas en PostgreSQL

Las tablas se crean con `database/schema.sql` (ver [Usar Neon (PostgreSQL)](#usar-neon-postgresql)).

**`roles`** (el schema inserta `Administrador General`, `Administrador` y `Usuario`):

| Columna | Tipo | Para qué sirve |
| --- | --- | --- |
| `id` | `SERIAL PRIMARY KEY` | Identificador del rol. |
| `nombre` | `TEXT UNIQUE NOT NULL` | Nombre del rol que revisa `requerirRol`. |

**`usuarios`:**

| Columna | Tipo | Para qué sirve |
| --- | --- | --- |
| `id` | `SERIAL PRIMARY KEY` | Identificador de la cuenta; es el `sub` del JWT y el `:id` de `/api/usuarios/:id`. |
| `nombre` | `TEXT NOT NULL DEFAULT 'Administrador'` | Nombre que se muestra en la página. |
| `email` | `TEXT UNIQUE NOT NULL` | Correo para iniciar sesión; la API lo guarda sin espacios y en minúsculas. Un correo repetido responde `409`. |
| `password_hash` | `TEXT NOT NULL` | Hash `scrypt` de la contraseña (ver [Reglas de contraseña](#reglas-de-contraseña)). |
| `rol_id` | `INT NOT NULL REFERENCES roles(id)` | Rol de la cuenta. |
| `cuenta_activa` | `BOOLEAN NOT NULL DEFAULT true` | Solo las cuentas activas pueden iniciar sesión y usar rutas protegidas. |
| `ultimo_acceso` | `TIMESTAMPTZ` | Se actualiza en cada login y al registrarse. |
| `creado_en` | `TIMESTAMPTZ DEFAULT now()` | Fecha de creación; la pestaña Soldados la muestra como «Alistado». |

La tabla `favoritos` referencia `usuarios(id)` con `ON DELETE CASCADE`: al eliminar una cuenta, sus favoritos se borran automáticamente.

**`recuperaciones_password`** (índice `idx_recuperaciones_password_usuario` sobre `usuario_id`; referencia `usuarios(id)` con `ON DELETE CASCADE`):

| Columna | Tipo | Para qué sirve |
| --- | --- | --- |
| `id` | `SERIAL PRIMARY KEY` | Identificador de la solicitud de recuperación. |
| `usuario_id` | `INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE` | Cuenta que solicitó restablecer su contraseña. |
| `token_hash` | `TEXT UNIQUE NOT NULL` | Hash SHA-256 en hexadecimal del token enviado por correo (nunca se guarda el token en texto plano). |
| `vence_en` | `TIMESTAMPTZ NOT NULL` | Fecha y hora de expiración del token (30 minutos desde su creación). |
| `usado_en` | `TIMESTAMPTZ` | Fecha y hora en que el token fue utilizado o invalidado; `NULL` mientras sigue vigente. |
| `creado_en` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | Fecha y hora de creación del registro. |

### Reglas de contraseña

Las mismas reglas se aplican en el seed, en el registro público, al crear una cuenta en `POST /api/usuarios`, al restablecer la contraseña en `POST /api/auth/restablecer` y al cambiar la contraseña en `POST /api/auth/cambiar-password`:
- Debe tener entre **12 y 128 caracteres**.
- No puede ser `admin123`, sin importar mayúsculas.
- No puede contener la parte del correo antes de la @, sin importar mayúsculas.
- El correo debe tener un formato válido y como máximo 254 caracteres.

La contraseña nunca se guarda en texto plano: se guarda con `scrypt` en el formato `scrypt:<salt>:<hash>` (salt de 16 bytes y hash de 64 bytes, ambos en hexadecimal). Ni la contraseña ni el hash salen del servidor: no aparecen en las respuestas de la API, en el JWT ni en los mensajes del seed.

### Recorrido de una cuenta

1. El seed crea el primer Administrador General con `ADMIN_EMAIL` y `ADMIN_PASSWORD` (ver [Instalar y ejecutar desde otra copia](#instalar-y-ejecutar-desde-otra-copia) y [Ejecución del seed en producción](#ejecución-del-seed-en-producción)).
2. Una persona se registra en la página (`POST /api/auth/registro`) y queda como Usuario (Soldado).
3. El Administrador General la asciende desde la pestaña **Soldados** del panel.
4. En su próximo inicio de sesión ve el panel y puede administrar el catálogo como Administrador (Oficial del Consejo).
5. Desactivar, bajar de rol o eliminar una cuenta solo se hace por la API (`PATCH` y `DELETE /api/usuarios/:id`), como medida de emergencia.

### Errores de /api/usuarios

| Código | Caso | Mensaje exacto del código |
| --- | --- | --- |
| `400` | Nombre ausente o de menos de 2 o más de 100 caracteres (`POST`) | `El nombre debe tener entre 2 y 100 caracteres.` |
| `400` | Correo o contraseña que no cumplen las [reglas](#reglas-de-contraseña) (`POST`) | `El correo no tiene un formato válido.`, `La contraseña debe tener entre 12 y 128 caracteres.`, `La contraseña no puede ser admin123.` o `La contraseña no puede contener la parte del correo antes de la @.` |
| `400` | Rol distinto de Administrador General o Administrador (`POST`) | `El rol debe ser Administrador General o Administrador.` |
| `400` | `:id` que no es un entero positivo (`PATCH` y `DELETE`) | `El identificador de la cuenta debe ser un entero positivo.` |
| `400` | Body sin `cuenta_activa` ni `rol` (`PATCH`) | `Debes indicar cuenta_activa o rol para actualizar la cuenta.` |
| `400` | `cuenta_activa` que no es booleano (`PATCH`) | `El campo cuenta_activa debe ser booleano.` |
| `400` | Rol distinto de Administrador General, Administrador o Usuario (`PATCH`) | `El rol debe ser Administrador General, Administrador o Usuario.` |
| `400` | Intento de modificar o eliminar la propia cuenta (`PATCH` y `DELETE`) | `No puedes desactivar, cambiar el rol ni eliminar tu propia cuenta.` |
| `403` | Cuenta sin el rol Administrador General | `No tienes permiso para esta acción.` |
| `404` | La cuenta no existe (`PATCH` y `DELETE`) | `Cuenta no encontrada.` |
| `409` | Correo ya registrado (`POST`) | `Ya existe una cuenta con ese correo.` |
| `409` | El cambio dejaría sin ningún Administrador General activo (`PATCH` y `DELETE`) | `Debe quedar al menos un Administrador General activo.` |
| `503` | PostgreSQL falla durante la operación de cuentas, o falta el rol pedido en la tabla `roles` | `Servicio de cuentas no disponible temporalmente.` |
| `503` | PostgreSQL no disponible o sin configurar (`NEON_URI`) al verificar la sesión, antes de llegar a la operación | `Servicio de autenticación no disponible temporalmente.` |

Sin token, con un token vencido o con una cuenta desactivada, estas rutas responden `401` como el resto de las rutas protegidas (ver [Inicio de sesión con JWT](#inicio-de-sesión-con-jwt)).

## Instalar y ejecutar desde otra copia

Requiere Node.js 22.12 o superior y Docker Desktop iniciado, o una instalación de MongoDB accesible. Los comandos siguientes son para PowerShell en Windows; en Linux o macOS se usa `npm` en lugar de `npm.cmd`.

Desde la raíz del repositorio, instalar las versiones de los archivos de bloqueo y crear la configuración local:

```powershell
npm.cmd ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Definir `JWT_SECRET` en `.env` (mínimo 32 caracteres; opcional en local y obligatoria en producción, ver [Inicio de sesión con JWT](#inicio-de-sesión-con-jwt)) generando una clave con el comando de `.env.example`:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Para crear MongoDB con la configuración incluida:

```powershell
docker compose up -d mongodb
docker compose ps
```

Esperar a que el servicio aparezca como `healthy`. MongoDB 8.0 queda disponible solo en `127.0.0.1:27017`, con el volumen persistente `synapse_militaria_mongo`. Compose inicia automáticamente el replica set de un nodo `rs0` y espera a que sea primario para permitir las transacciones de la API. Si este equipo tiene el contenedor anterior `synapse-militaria-mongo`, detenerlo con `docker stop synapse-militaria-mongo` antes de iniciar Compose; ambos usan el mismo puerto y volumen, y el arranque anterior no habilita el replica set. También se puede usar una instalación propia con soporte de transacciones y configurar su dirección en `MONGO_URI` de `.env`. Si `.env` ya existía, revisar su URI contra `.env.example`; este archivo no se reemplaza automáticamente.

Cargar el catálogo inicial e iniciar la API:

```powershell
npm.cmd run seed
npm.cmd start
```

El seed carga en MongoDB las 27 armas, 8 países y 12 conflictos; conserva los documentos que ya existían. También añade las nuevas relaciones y referencias sin duplicarlas ni reemplazar las fichas editadas. Para ampliar una base existente, volver a ejecutar `npm.cmd run seed` y recargar la página. La cuenta de administrador se crea en PostgreSQL (Neon) solo si se definen `ADMIN_EMAIL` y `ADMIN_PASSWORD` (12 caracteres o más) en `.env`; no existe una contraseña por defecto, y el seed no cambia la contraseña de una cuenta que ya existe. Como todos usan la misma base de Neon, una cuenta creada en local también existe en la página publicada. La contraseña se almacena con scrypt y las credenciales no aparecen en el formulario de ingreso.

En una segunda terminal, desde la raíz:

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Abrir http://localhost:5173. La API queda en http://localhost:3000; `GET /` debe indicar `Online`. Si Vite elige otro puerto, configurar ese origen en `FRONTEND_ORIGINS` del backend. Para una API en otra dirección, crear `frontend/.env.local` con `VITE_API_URL=http://servidor:3000/api` y reiniciar Vite. Después de cargar MongoDB o iniciar la API, recargar el frontend antes de editar y comprobar que el panel indique conexión con MongoDB.

Para ver únicamente el modo de presentación, basta con ejecutar los tres comandos del frontend. Sus cambios no persisten y no sirven como prueba de la base de datos.

En las siguientes sesiones, iniciar MongoDB con el mismo método elegido, ejecutar `npm.cmd start` desde la raíz y `npm.cmd run dev` desde `frontend/`. Para detener el servicio creado con Compose conservando sus datos, usar `docker compose stop mongodb`.

### Usar MongoDB Atlas

Con Atlas no se necesita Docker; se omiten los comandos de `docker compose`.

1. Copiar `.env.example` a `.env` si aún no existe.
2. Reemplazar `MONGO_URI` por la URI de conexión de Atlas, con el formato del comentario de `.env.example`. La URI debe incluir `/synapse-militaria` antes del `?`; si se omite, los datos quedan en otra base. Si la clave contiene caracteres como `@`, `:`, `/`, `?` o `#`, escribirlos codificados (por ejemplo, `@` como `%40`).
3. Definir `ADMIN_PASSWORD` con una clave propia de 12 caracteres o más antes de cargar los datos. Para crear la cuenta también hace falta `NEON_URI` (ver [Usar Neon (PostgreSQL)](#usar-neon-postgresql)).
4. Ejecutar `npm.cmd run seed` una sola vez para crear el catálogo en MongoDB y la cuenta administrativa en PostgreSQL (Neon).
5. Iniciar la API con `npm.cmd start` y el frontend como se indicó arriba.

Si aparece el error `querySrv ECONNREFUSED`, ocurre cuando la red local no resuelve las consultas DNS de tipo SRV que usa la cadena `mongodb+srv://`. Se soluciona usando en `MONGO_URI` la cadena estándar (Atlas → Connect → Drivers → interruptor "Legacy URI String"), que empieza con `mongodb://` y trae las direcciones de los servidores escritas.

El archivo `.env` contiene la URI con la clave y está en `.gitignore`: nunca se sube al repositorio.

### Usar Neon (PostgreSQL)

El proyecto reparte la información entre dos motores:
- **PostgreSQL (Neon):** guarda las cuentas (usuarios y roles), los tokens de recuperación de contraseña (`recuperaciones_password`) y la tabla `favoritos`, que está preparada.
- **MongoDB:** guarda el catálogo (armas, países y conflictos).

1. Crear el proyecto en [Neon](https://neon.tech) y colocar su cadena de conexión en `NEON_URI` del `.env`:
   ```text
   NEON_URI=postgresql://USUARIO:CLAVE@HOST/neondb?sslmode=require
   ```
   Si la clave contiene caracteres especiales (como `@`, `:`, `/`, `?` o `#`), deben escribirse codificados (por ejemplo, `@` como `%40`).

2. Aplicar `database/schema.sql` en el editor SQL de Neon. Se puede repetir sin riesgo (`IF NOT EXISTS` en tablas, columnas e índices, y `ON CONFLICT DO NOTHING` en los roles iniciales) y hay que repetirlo cada vez que el schema cambie.

3. Solo para bases creadas antes de que el seed creara la cuenta directamente en PostgreSQL: migrar la cuenta de administrador con:
   ```powershell
   npm.cmd run migrar:admin
   ```
   En una instalación nueva no hace falta, porque ahora `npm.cmd run seed` crea la cuenta directamente en PostgreSQL. Solo sirve para una base antigua que todavía tenga la colección `Administradores`: en la base actual esa colección se eliminó el 29-11-2026 y ya no queda nada que copiar. Este comando copia las cuentas de administrador de MongoDB (colección `Administradores`) a la tabla `usuarios` de PostgreSQL (Neon), asignándoles su rol correspondiente (`Administrador General` o `Administrador`). Necesita `MONGO_URI` y `NEON_URI` en el `.env` (o en las variables de entorno). Las cuentas que ya existen (mismo email) no se tocan. Al terminar, muestra un resumen con las cuentas leídas en MongoDB, insertadas en PostgreSQL, ya existentes y omitidas (por email o hash inválido), y advierte si no hay ningún Administrador General activo.

4. Comprobar en `/api/estado` (en local en `http://localhost:3000/api/estado` y en el link de Vercel en `https://tu-proyecto.vercel.app/api/estado`) que las dos bases digan "conectada":
   ```json
   { "success": true, "bases": { "mongodb": "conectada", "postgresql": "conectada" } }
   ```

**Seguridad:**
- La conexión verifica el certificado SSL (`ssl: { rejectUnauthorized: true }`); la app ignora el `sslmode` de la URI.
- `NEON_URI` nunca se sube al repositorio (está en `.env`, excluido en `.gitignore`).
- Si la clave se expone, hay que cambiarla en Neon y actualizarla en cada `.env` y en Vercel.

## Respaldos

`npm run respaldo` copia todas las colecciones de la base de MongoDB de `MONGO_URI` (Atlas) y todas las tablas del esquema `public` de Neon. Solo lee las bases: PostgreSQL se lee dentro de una transacción `READ ONLY` y no se escribe nada en Atlas ni en Neon. Necesita `MONGO_URI` y `NEON_URI` en el `.env` (o en las variables de entorno); si falta alguna, no hace el respaldo y avisa cuál falta.

```powershell
npm.cmd run respaldo
```

En Linux o macOS: `npm run respaldo`.

Cada respaldo queda en `backups/AAAA-MM-DD_HH-mm-ss` (hora local del equipo):

| Contenido | Qué guarda |
| --- | --- |
| `mongodb/` | Un JSON por colección, en Extended JSON canónico (conserva `ObjectId`, fechas y tipos numéricos). Se omiten las vistas y las colecciones `system.*`. |
| `postgres/` | Un JSON por tabla con todas sus filas, ordenadas por la clave primaria. |
| `schema.sql` | Copia de `database/schema.sql`. |
| `resumen.json` | Fecha del respaldo, nombre de la base de MongoDB y cantidad de documentos y filas por colección y tabla. |

- Cada ejecución crea un respaldo nuevo y nunca sobrescribe uno anterior: si ya existe una carpeta con el mismo nombre, agrega `-2`, `-3`, etc.
- Primero escribe en una carpeta temporal `backups/.tmp-AAAA-MM-DD_HH-mm-ss` y solo la renombra al terminar sin errores. Si algo falla, borra la carpeta temporal y no deja un respaldo a medias.
- Conserva los `RESPALDOS_MAXIMOS` respaldos más recientes (por defecto 10, mínimo 1; ver `.env.example`) y borra los más antiguos. Nunca borra el respaldo recién creado ni archivos o carpetas con otros nombres.

> **Advertencia:** los respaldos contienen los correos y los hashes de contraseñas de las cuentas. `backups/` está en `.gitignore`, no se sube a Git y su contenido no se debe compartir.

Se recomienda correrlo antes de merges grandes, de scripts que modifican datos (como `npm.cmd run seed` o `npm.cmd run migrar:admin`) y de pruebas en la base real.

La restauración automática no está implementada. Se puede hacer a mano desde los JSON: los de `mongodb/` se importan como Extended JSON y los de `postgres/` son arreglos de filas que se insertan después de aplicar `schema.sql`.

El servicio `respaldos` de `compose.yaml` (`docker compose up -d respaldos`) solo sirve para un MongoDB local levantado con Docker: no respalda Atlas ni Neon. Sus archivos `synapse-militaria-*.archive.gz` también quedan en `backups/` y `npm run respaldo` no los borra.

## Comprobaciones realizadas

Desde `frontend/`: `npm.cmd test`, `npm.cmd run lint` y `npm.cmd run build`.

Las pruebas del frontend comprueban los datos, relaciones, fotografías locales, CSV, pantallas, reportes, filtros por años, categoría y conflicto, y los datos y el panel del mapa. Las del backend comprueban modelos, autenticación, sincronización, ampliación del seed y el contrato HTTP del reporte con modelos simulados. También cubren los respaldos (con bases simuladas y carpetas temporales), la recuperación de contraseña con Brevo simulado y la firma de Cloudinary, sin llamar a servicios reales.

También hay pruebas de las cuentas (registro, `/api/usuarios`, cambio de contraseña y la página de cuenta), de los correos de bienvenida y de contraseña cambiada, del mapa y sus expedientes, de la historia de los países (modelo, API y `migrar:historia`) y de la cronología.

Desde la raíz: `npm.cmd test` comprueba la lógica del backend con modelos simulados y `npm.cmd run seed -- --check` valida los datos iniciales sin conectarse a MongoDB.

## Desplegar en Vercel

El proyecto está configurado para desplegarse en Vercel: `vercel.json` construye el frontend con Vite y publica la API como función serverless en `/api`.

### Requisitos

- Cuenta en [Vercel](https://vercel.com)
- Base de datos en [MongoDB Atlas](https://www.mongodb.com/atlas) (para el catálogo)
- Base de datos en [Neon](https://neon.tech) (PostgreSQL para cuentas y autenticación)

### Configuración en Vercel

1. Importar el repositorio en Vercel desde el dashboard.
2. En los ajustes del proyecto:
   - **Root Directory:** dejar la carpeta principal (la raíz del repositorio, no `frontend`), porque `vercel.json` construye el frontend con Vite (`cd frontend && npm ci && npm run build` hacia `frontend/dist`) y publica la API como función en `/api`.
   - **Framework Preset:** seleccionar **Other** (o `None`), permitiendo que `vercel.json` gestione la compilación y las rutas.
3. Configurar las **Environment Variables** en Vercel (Settings → Environment Variables), marcándolas para los entornos **Production** y **Preview**:

   | Variable | Valor |
   | --- | --- |
   | `MONGO_URI` | Cadena de conexión a MongoDB Atlas (sirve la cadena `mongodb+srv://...` o la estándar `mongodb://...`). |
   | `NEON_URI` | Cadena de conexión a Neon PostgreSQL (`postgresql://USUARIO:CLAVE@HOST/neondb?sslmode=require`). |
   | `JWT_SECRET` | Clave aleatoria para firmar los JWT (mínimo 32 caracteres). Para generarla en PowerShell:<br>`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
   | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Credenciales del entorno de Cloudinary para habilitar la subida de imágenes en el panel. El cloud name va solo (sin URL). |
   | `BREVO_API_KEY` | Clave de API generada en Brevo (`SMTP & API` → `API Keys`). |
   | `CORREO_REMITENTE` | Correo remitente verificado en Brevo (`Senders, Domains & Dedicated IPs`). |
   | `URL_PUBLICA` | URL pública del sitio en Vercel sin barra final (por ejemplo, `https://synapse-militaria.vercel.app`), usada para construir los enlaces de los correos. |
   | `FRONTEND_ORIGINS` | *(Opcional)* No hace falta cuando el frontend y la API están en el mismo dominio (en Vercel las peticiones van a `/api` de forma relativa). Solo es necesaria si el frontend y la API se alojaran en dominios distintos. |

   *(Nota: `ADMIN_EMAIL` y `ADMIN_PASSWORD` no van en esta tabla, porque en producción el código no las usa; solo las utiliza el seed).*

4. Hacer el despliegue (Deploy).

### Flujo de despliegues y ramas

- Cada push a `main` actualiza la página oficial.
- Las otras ramas crean una versión de prueba (**Preview**) con otro link para validar cambios.
- Las ramas de trabajo se juntan primero en `intermedia` para probarlas en su Preview antes de pasar a `main`.
- Las variables de entorno deben marcarse para **Production** y **Preview**; si solo están en Production, el Preview no las tiene.
- Si la protección de Vercel (**Deployment Protection**) está activa, los links de Preview piden iniciar sesión en Vercel.
- Si se cambia o agrega una variable de entorno, hay que hacer **Redeploy**.
- Mantener el repositorio **público**, porque en el plan Hobby de Vercel los commits de otros integrantes se bloquean si el repositorio es privado.

### Seguridad

- Las variables de entorno se configuran **solo en el dashboard de Vercel**, nunca en el código ni en el repositorio.
- Los headers de seguridad (HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy) se aplican automáticamente mediante `vercel.json`.
- Los errores 500 en producción no exponen detalles internos ni stack traces.
- El archivo `.env` está en `.gitignore` y nunca se sube al repositorio.
- Las variables `VITE_*` del frontend se inyectan en build time y son públicas: no poner secretos en ellas.

### Ejecución del seed en producción

El seed no se ejecuta automáticamente en Vercel. Para cargar los datos iniciales en Atlas, ejecutar localmente apuntando a la URI de Atlas:

```powershell
$env:MONGO_URI="mongodb+srv://USUARIO:CLAVE@CLUSTER.mongodb.net/synapse-militaria?retryWrites=true&w=majority"
$env:NEON_URI="postgresql://USUARIO:CLAVE@HOST/neondb?sslmode=require"
$env:ADMIN_EMAIL="admin@tu-dominio.cl"
$env:ADMIN_PASSWORD="contraseña-segura-de-produccion"
npm.cmd run seed
```

> **Advertencia:** El seed ya no crea cuentas con contraseña por defecto. Si faltan `ADMIN_EMAIL`, `ADMIN_PASSWORD` o `NEON_URI`, o si la clave tiene menos de 12 caracteres, es `admin123` o contiene la parte del correo antes de la @, carga el catálogo pero no crea la cuenta y explica el motivo. Como la base de Neon es la misma en local y en producción, la cuenta que se cree queda activa en la página publicada.

Solo para bases creadas antes de que el seed creara la cuenta directamente en PostgreSQL: ejecutar la migración para copiar la cuenta de administrador de MongoDB a PostgreSQL en Neon (en una instalación nueva no hace falta):

```powershell
$env:NEON_URI="postgresql://USUARIO:CLAVE@HOST/neondb?sslmode=require"
npm.cmd run migrar:admin
```

Se conservan evidencias previas de 26 comprobaciones con MongoDB real y 34 en navegador, incluyendo formularios, persistencia tras reiniciar Express, modos online y presentación, sesión, exportaciones y vistas a 320 y 375 px. La creación, edición y eliminación se comprobaron entonces contra una base real; los registros temporales se retiraron al terminar. Estas evidencias no acreditan la ejecución real del nuevo reporte agregado, que todavía debe probarse con MongoDB conectado.

En esta prueba local, las 306 lecturas HTTP de la API quedaron bajo un segundo, con un máximo de 13,883 ms. En veinte cargas del build, el mayor tiempo hasta interfaz lista fue 486,2 ms. Son resultados de este equipo con nueve armas y un cliente; no garantizan el mismo rendimiento con otras redes, equipos o volúmenes de datos.

Las once capturas completas y móviles, los resultados detallados y ejemplos de CSV/PDF están en [evidencias/README.md](evidencias/README.md). La herramienta temporal de navegador se usó fuera de las dependencias del proyecto y se retiró al terminar.
