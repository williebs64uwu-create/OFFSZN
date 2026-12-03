# Traspaso a otro Claude — Polar (tarjeta internacional) en el checkout de STAR CHAIN

Sesión en la nube del **23 nov → 3 dic 2026**. Complementa a `docs/TRASPASO-A-OTRO-CLAUDE.md` y `docs/CONTEXTO-SESION.md` (reglas de Willie, finanzas, STAR CHAIN, PayPal). **Lee este archivo completo antes de tocar nada.** Las capturas del diseño final están en `docs/polar-traspaso/`.

## 0. Mensaje listo para pegar al otro Claude
> Lee `docs/POLAR-TRASPASO.md` y mira las capturas de `docs/polar-traspaso/`. Trabaja en la rama `ccr-1a4662bb-fng3hs`. El diseño y la lógica por país ya están hechos y probados en render; falta el **webhook de Polar** (entrega de licencia), rotar el token y probar en un preview real. No hagas push a `main` ni deploy sin que Willie lo pida.

## 1. Resumen en 6 líneas
1. Willie tiene cuenta de **Polar** (organización "Willie Inspired") y quiere cobrar **tarjeta internacional** (Visa/MC/Amex, Google Pay, Apple Pay) en el checkout de **STAR CHAIN** (`/plugins/checkout`), al lado de PayPal, Yape, Mercado Pago y Binance.
2. Todo lo nuevo está **oculto detrás de `?polar=1`**: sin esa bandera la página es idéntica a la de producción hoy.
3. El pago de Polar se abre como **ventana embebida encima de la página** (Willie no quiere que lo saque a otro link). Si el embebido falla, cae a la página de Polar.
4. Los métodos locales se muestran **por país**: Perú → Yape, Argentina → Mercado Pago, Venezuela → Binance. Tarjeta y PayPal siempre. Si no se detecta el país, se muestran todos.
5. **Falta el webhook**: hoy un pago real con Polar **cobra pero no entrega licencia ni correo**. No activar para clientes hasta tenerlo.
6. El token de Polar se pegó en el chat: **hay que revocarlo y crear otro** (no está escrito en ningún archivo del repo).

## 2. Dónde está el código
- Repo: `williebs64uwu-create/OFFSZN`, rama **`ccr-1a4662bb-fng3hs`** (sale de `main` en `b401103`). Ya está subida; no hay PR.
- Traerla en tu PC: `git fetch origin ccr-1a4662bb-fng3hs && git checkout ccr-1a4662bb-fng3hs`

| Archivo | Qué cambia |
|---|---|
| `plugins/checkout.html` | Bloque `#polarCard` (buscar `2b. PRUEBA`) y su script (buscar `PRUEBA: tarjeta internacional`): pestañas, tap-para-pagar, PayPal debajo de "o paga con", lista corta "Tu compra incluye", reglas por país, enlace "Ver todos". `syncLocalMethods()` llama a `applyGeoMethods()`. |
| `script/plugin-checkout.js` | Con `?polar=1`: el SDK de PayPal carga con `&disable-funding=paylater,card,credit` y un solo botón blanco (`color:'white'`, `label:'paypal'`, `height:52`). Sin bandera, igual que antes. |
| `server/src/infrastructure/http/routes/polar-test.routes.js` | `GET /api/geo`, `GET /api/polar-test/config`, `POST /api/polar-test/checkout`. |
| `server/src/shared/store/polarCatalog.js` | Catálogo `slug → { productId, name, priceUsd, successPath }`. Los IDs no son secretos. |
| `server/src/app.js` | Monta `polarTestRoutes` bajo `/api`. |
| `polar-test.html` | Página aparte (`/polar-test`) de prueba con selector de producto. No toca el carrito. |

Commits: `36b3645`, `a481fe6`, `0931076`, `e59e28e`, `9532053`, `15a4184`.

## 3. El diseño final (lo que Willie aprobó)
Capturas: `docs/polar-traspaso/` — `01` a `07` son el diseño final; `10` es la página actual sin bandera; `08` y `09` son referencias de Polar.

| # | Captura | Qué muestra |
|---|---|---|
| 01 | `01-desktop-peru.png` | PC, visitante de Perú: Tarjeta, PayPal, **Yape** |
| 02 | `02-desktop-argentina.png` | PC, Argentina: Tarjeta, PayPal, **Mercado Pago** |
| 03 | `03-desktop-venezuela.png` | PC, Venezuela: Tarjeta, PayPal, **Binance** |
| 04 | `04-desktop-otro-pais.png` | PC, otro país: solo Tarjeta y PayPal (+ enlace "Ver todos") |
| 05 | `05-mobile-peru.png` | Celular |
| 06 | `06-mobile-pestana-google-apple-pay.png` | Celular, pestaña Google / Apple Pay |
| 07 | `07-exito-tras-pagar.png` | Estado al volver con `?polar=success` |
| 08 | `08-ventana-real-de-polar-movil.png` | Lo que abre Polar (es SU diseño, no se puede cambiar) |
| 09 | `09-metodos-reales-de-polar-por-pais-y-moneda.png` | Métodos que Polar mostró por país/moneda |
| 10 | `10-actual-sin-bandera.png` | La página como está hoy en producción |

### Orden y contenido (columna izquierda)
1. Correo (el existente, `#buyerEmail`).
2. **Bloque Tarjeta (Polar)**, solo pago único (no aparece con `tier=cuotas`):
   - Dos pestañas: **Tarjeta** (azul `#3b82f6`, borde/halo `#bfdbfe`, radio 10) y **Google / Apple Pay** (gris `#9ca3af`).
   - Pestaña Tarjeta: "Número de tarjeta" (placeholder `1234 1234 1234 1234` con insignias VISA / MC / AMEX), `MM / AA`, `CVC`, y botón negro redondeado (radio 100) **"Pagar $49.00 USD"**. Nota debajo: "Pago seguro procesado por Polar · cifrado".
   - Pestaña Google / Apple Pay: dos botones negros "G Pay" y " Pay".
   - Contenedor: borde `var(--border-color)`, radio 14, fondo blanco.
3. Divisor **"O PAGA CON"** (ya existía).
4. **PayPal**: un solo botón blanco con el logo (SDK oficial; no se puede convertir en fila con ícono propio).
5. Filas locales (según país): Yape `S/ 185`, Mercado Pago Argentina `$49 USD`, Binance (USDT) `49 USDT`.
6. "¿Otro método de pago? Escríbele a Willie" + enlace discreto "Ver todos los métodos de pago" (solo aparece si se ocultó algo).

### Columna derecha
- Con `?polar=1`, "TU COMPRA INCLUYE" pasa de 6 a **3 líneas**: Licencia oficial para 2 computadoras (Windows y macOS) · Actualizaciones y nuevos artistas incluidos · Serial Key y descarga al instante en tu correo. (En celular esa lista ya estaba oculta por CSS.) Si a Willie le gusta, se puede aplicar para todos.

### Decisiones importantes (y por qué)
- **Los campos de tarjeta son un "acceso", no inputs reales.** Tocar el número, MM/AA, CVC, el botón o los botones de wallet abre la ventana segura de Polar. Los datos de tarjeta **nunca** pasan por la página de Willie (evita PCI). Los campos reales viven en el iframe de Polar. Puede sorprender que no salga el teclado al tocar el campo; **probar en celular real**.
- Willie prefirió este diseño (con pestañas y campos) sobre una fila simple tipo Yape. Antes se probó una fila simple y un bloque azul grande; se descartaron.
- PayPal: se quitaron **Pay Later** y **Debit or Credit Card** (Willie los vio "raros"). La tarjeta ya la cubre el bloque de Polar.
- Willie dijo que **la VPN no importa**: si alguien se esconde detrás de una, es problema suyo. Aun así quedó el enlace "Ver todos" como seguro barato (se puede quitar con confianza si Willie lo pide).
- Las **3 cuotas** siguen solo con PayPal (en Polar serían una suscripción aparte). Los **cupones** de la página no se aplican al pago de Polar.

## 4. Cómo funciona (flujo técnico)
1. Clic en Pagar → `window.payWithPolar()` valida el correo con `window.PLUGIN_BEFORE_PAY()` (el mismo validador de PayPal/Yape).
2. `POST /api/polar-test/checkout` con `{ product: 'star-chain', email }`. El **servidor** busca el producto en `polarCatalog.js` (el navegador solo manda el slug; nunca el precio).
3. El servidor llama a `POST https://api.polar.sh/v1/checkouts/` con: `products`, `success_url` (`<origen>/plugins/checkout?polar=success&status=success&checkout_id={CHECKOUT_ID}`), `embed_origin` (solo dominios permitidos), `customer_ip_address` (la IP del cliente, para que Polar elija bien la moneda; sin esto vería la IP de Vercel), `customer_email` y `metadata`.
   - Polar valida que el dominio del correo exista; si lo rechaza, el servidor **reintenta sin correo** para que el cliente lo escriba en el pago.
4. La página carga `@polar-sh/checkout@0.6.0/dist/embed.global.js` (jsdelivr) y llama `window.Polar.EmbedCheckout.create(url, { theme: 'light' })`. Si falla (por ejemplo el dominio aún no está listado en Polar) → `location.href = url`.
5. Tras pagar, Polar redirige a `success_url`; la página muestra "✅ Pago recibido con tarjeta" (solo un aviso visual, **no** entrega nada).
6. **País**: `GET /api/geo` devuelve `{ country }` usando `countryOf(req)` (`server/src/shared/utils/emailValidation.js`, lee `x-vercel-ip-country` / `cf-ipcountry`). El dominio `offszn.lat` lo atiende **Vercel**. Reglas en `applyGeoMethods()`: `PE→btnYapeNow`, `AR→btnActionMp`, `VE→btnActionCrypto`; si el país es `null` se muestran los tres. Para probar: `&country=PE|AR|VE|US` en la URL (el parámetro manda sobre la detección).
7. Rate limit del endpoint: 20 solicitudes / 10 min por IP.

Variables de entorno (en **Vercel**, nunca en el repo ni en el chat):
- `POLAR_ACCESS_TOKEN` — obligatoria.
- `POLAR_SERVER=sandbox` — opcional, usa `sandbox-api.polar.sh`.
- `POLAR_EMBED_ORIGINS` — opcional, dominios extra (por ejemplo previews de Vercel), separados por coma.
- `SITE_URL` — opcional, origen para `success_url`.

## 5. Datos de Polar (nada secreto)
- Organización: **Willie Inspired**. Cuenta de **producción** (el token que se usó era de producción; el sandbox no lo aceptaba).
- Producto **STAR CHAIN**, $49 USD, pago único: `adf412a8-fbf6-4a33-8c0e-dede0297f575` (creado en esta sesión; ya en `polarCatalog.js`).
- Producto de prueba **OFFSZN 10**, $10: `3ee2b5e9-5939-4692-9f0c-c5e04833ad7c` (ya existía; slug `offszn-10`, sirve para `/polar-test`).
- Producto **TEST multi-moneda (borrar)**: `5b27891a-4938-4848-945d-c1a2630b7e0b` — **archivado**; se creó solo para probar PEN/ARS/EUR/INR/KRW/MXN. Willie puede borrarlo del panel.
- Se generaron varios checkouts de prueba (links sin pagar, caducan solos). No se cobró nada.

## 6. Lo que se aprendió de Polar (documentación oficial, nov 2026)
- **Métodos de pago:** no se activan por organización; Polar los muestra solos según país del cliente, moneda del checkout y dispositivo.
  - Tarjetas: todo el mundo. Apple Pay (Safari/Apple), Google Pay (Chrome), Link (Stripe).
  - Amazon Pay: EE. UU. y Alemania, USD. Cash App Pay: EE. UU., USD. WeChat Pay: China/HK/Macao, USD o CNY.
  - Locales: iDEAL/Wero (Países Bajos, EUR), Bancontact (Bélgica, EUR), EPS (Austria, EUR), UPI (India, INR), Kakao Pay / Naver Pay / Samsung Pay (Corea, KRW).
  - **PayPal: Polar no lo tiene** (sin fecha). Yape, Mercado Pago y Binance **no existen en Polar**: por eso son filas propias de la página.
- **Moneda:** Polar acepta más de 130 monedas. **PEN y ARS sí se aceptaron** al crear un producto (verificado), pero en Perú/Argentina/México solo salió **tarjeta**: cambiar la moneda no agrega métodos. Con EUR/INR/KRW sí salieron iDEAL, Bancontact, UPI, Kakao/Naver/Samsung (captura `09`). La moneda la elige Polar por la IP del cliente (por eso se envía `customer_ip_address`) y cae a USD si la moneda no está en el producto.
- **Países:** Polar cobra a clientes de casi todo el mundo, excepto países sancionados por EE. UU. (Cuba, Rusia, Irán, Corea del Norte, Siria). Polar es el **Merchant of Record** (se encarga de impuestos). Perú está soportado para recibir pagos.
- **Personalización de la página de Polar:** casi nula (logo/color de la organización y `?theme=dark|light`). No se pueden poner elementos propios dentro de `polar.sh` (por eso el globo de WhatsApp no cabe ahí; en la página de Willie ya existe).
- **Embebido:** es un iframe de Polar en ventana. Requiere listar el dominio en **Settings → Embedding**; para **Apple Pay / Google Pay dentro del embebido hay que validar el dominio con soporte de Polar** (en la página de Polar sin embeber funcionan sin configurar).
- **Comisiones:** NO se verificaron. Revisar `polar.sh/resources/pricing` antes de fijar precios.

## 7. Lo que falta (en orden de prioridad)
1. **Webhook de Polar** (lo más importante). Hoy el pago cobra pero no entrega licencia/correo.
   - Endpoint, por ejemplo `POST /api/polar/webhook`, escuchando `order.paid`; **verificar la firma** (secreto en `POLAR_WEBHOOK_SECRET`, variable de Vercel).
   - Entregar la licencia y el correo **reutilizando lo que ya hace PayPal** (`server/src/shared/config/starDelivery.js`, `PayPalController`, flujo de órdenes de STAR CHAIN con id de producto `5003`). Revisar cómo registra la compra, las ventas y las finanzas (`finance.js`, `salesReport.js`).
   - **Idempotencia:** Polar puede reenviar un evento; no entregar dos veces.
   - Correo del comprador: viene en el evento; el `metadata` ya lleva `source: 'polar-test'` y `product: 'star-chain'`.
   - Probar primero en **sandbox de Polar** (cuenta y token aparte). El CLI de Polar ayuda: `polar webhook listen <url>` (reenvía eventos reales a local), `polar webhook trigger` (eventos de prueba), `polar webhooks create_webhook_endpoint --url ... --events order.paid --format raw`. **Ojo:** `server/.env` apunta a la Supabase REAL; correr el webhook en local puede crear licencias y mandar correos de verdad → usar un correo de prueba.
2. **Revocar el token de Polar** que se pegó en el chat y crear otro (o usar `polar login` en el CLI, que no necesita pegar tokens). Guardarlo solo como variable de Vercel.
3. **Listar el dominio** (`offszn.lat`, y los previews si se prueba ahí) en Polar → Settings → Embedding. Sin eso el embebido no abre y cae a la página de Polar.
4. Pedir a soporte de Polar la **validación del dominio** para Apple Pay / Google Pay en el embebido.
5. **Probar en un preview real de Vercel**: país real (Vercel pone la cabecera), embebido real, celular real (comportamiento al tocar los campos), PayPal con un solo botón.
6. Decidir con Willie: quitar la bandera `?polar=1` (activar para todos), promover la lista corta de "Tu compra incluye", y si el enlace "Ver todos" se queda.
7. Eventos de **Meta Pixel** para la compra con Polar (no se revisó cómo marcan las compras PayPal/Yape en `script/meta-pixel.js`).
8. Limpieza: borrar `polar-test.html` y/o el endpoint de prueba cuando ya no se usen (el nombre `polar-test` es provisional; `/api/geo` y el catálogo sí son reutilizables).

## 8. Qué se probó y qué NO (honestidad)
**Probado**
- API de Polar con el token real: listar productos, crear productos (STAR CHAIN, multi-moneda), crear checkouts con `embed_origin`, `customer_ip_address`, `success_url` (todo aceptado; `amount: 4900, currency: usd`).
- Qué métodos muestra Polar en 8 países con su moneda (capturas reales de la página de Polar en Chromium; sin cuenta de Google/Apple no se vieron los botones de wallet).
- Diseño: se renderizó `plugins/checkout.html` real con Playwright, con sus imágenes/CSS y el SDK de PayPal cargado, en PC y celular, con y sin bandera. Reglas por país con respuestas de `/api/geo` simuladas: PE, AR, VE, US y `null`. Sin bandera: los 3 locales visibles y PayPal con sus 3 botones (igual que hoy).
- Sintaxis: `node --check` de los archivos de servidor y del script de la página.

**NO probado**
- El servidor completo (no estaban instaladas las dependencias en el entorno): ni `/api/geo` ni `/api/polar-test/checkout` se ejecutaron de punta a punta.
- La ventana embebida real (la captura que se mostró a Willie era un pantallazo de Polar puesto encima como simulación; en ella aparece "$10" porque venía del producto de prueba).
- Un **pago real** de punta a punta y la detección de país real de Vercel.
- El comportamiento en un celular real al tocar los campos.

## 9. Cómo probar y correr
- Local: `npm install && npm run dev` → `http://localhost:3000/plugins/checkout?tier=lifetime&polar=1&country=PE` (cambia `PE` por `AR`, `VE`, `US`). Ahí `/api/geo` devolverá `null` porque Vercel no está; usa `&country=`. Necesitas `POLAR_ACCESS_TOKEN` en `server/.env` para que el botón cree el checkout (nunca lo subas al repo).
- Producción/preview: `https://offszn.lat/plugins/checkout?tier=lifetime&polar=1`. Si ves la versión vieja, fuerza el refresco.
- Página aparte de prueba: `/polar-test` (usa el catálogo, incluye `offszn-10` de $10).
- Referencia de las tablas de Polar por país/moneda: captura `09`.

## 10. Cómo trabaja Willie (resumen de esta sesión)
- Escribe en español informal ("bro"). Pide **ver capturas** de cada cambio y dice qué le gusta o no. Prioriza **no dañar visualmente** lo que ya funciona.
- Pidió explícitamente: nada de redirigir a otro link; PayPal debajo de "o paga con"; mantener el diseño con pestañas y campos; simplificar "Tu compra incluye"; mostrar Yape/Mercado Pago/Binance según el país del comprador (PE/AR/VE); tarjeta y PayPal siempre.
- Dijo que todo es **una prueba** por ahora: no activar para clientes hasta cerrar el webhook.
- Reglas del repo (ver `docs/TRASPASO-A-OTRO-CLAUDE.md`): push/deploy a `main` solo si Willie lo pide; nunca claves en código; no inventar datos; decir con honestidad lo que no se probó.
