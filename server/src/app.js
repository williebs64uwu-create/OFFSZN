import express from 'express'
import cors from 'cors'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import helmet from 'helmet';
import { PORT } from '../src/shared/config/config.js'
import { checkConnection } from './infrastructure/database/connection.js'

// Importación de rutas
import authRoutes from './infrastructure/http/routes/auth.routes.js';
import publicRoutes from './infrastructure/http/routes/public.routes.js';
import productRoutes from './infrastructure/http/routes/product.routes.js';
import cartRoutes from './infrastructure/http/routes/cart.routes.js';
import orderRoutes from './infrastructure/http/routes/order.routes.js';
import userRoutes from './infrastructure/http/routes/user.routes.js';
import adminRoutes from './infrastructure/http/routes/admin.routes.js';
import studioRoutes from './infrastructure/http/routes/studio.routes.js';
import imagekitRoutes from './infrastructure/http/routes/imagekit.routes.js';
// import chatbotRouter from './routes/chatbot.js';
import profileRoutes from './infrastructure/http/routes/profile.routes.js';
// import reelsRoutes from './infrastructure/http/routes/reels.routes.js';
import { handleMercadoPagoWebhook } from './infrastructure/http/controllers/OrderController.js';
import chatRoutes from './infrastructure/http/routes/chat.routes.js';
import paypalRoutes from './infrastructure/http/routes/paypal.routes.js';
import r2Routes from './infrastructure/http/routes/r2.routes.js';
import subscriptionRoutes from './infrastructure/http/routes/subscription.routes.js';
import subscriptionV2Routes from './infrastructure/http/routes/subscription-v2.routes.js';
import requestRoutes from './infrastructure/http/routes/request.routes.js';
import youtubeRoutes from './infrastructure/http/routes/youtube.routes.js';
import youtubeSyncRoutes from './infrastructure/http/routes/youtube-sync.routes.js';
import analyzerRoutes from './infrastructure/http/routes/analyzer.routes.js';
import pluginLicensingRoutes from './infrastructure/http/routes/plugin-licensing.routes.js';
import deviceAuthRoutes from './infrastructure/http/routes/device-auth.routes.js';
import beatpostRoutes from './infrastructure/http/routes/beatpost.routes.js';
import { polarWebhookHandler } from './infrastructure/http/routes/polar-webhook.routes.js';
import polarTestRoutes from './infrastructure/http/routes/polar-test.routes.js';
import cokeCheckoutRoutes from './infrastructure/http/routes/coke-checkout.routes.js';
import promo2x1CheckoutRoutes from './infrastructure/http/routes/promo2x1-checkout.routes.js';
import calendarRoutes from './infrastructure/http/routes/calendar.routes.js';
import walletRoutes from './infrastructure/http/routes/wallet.routes.js';
import yapeRoutes from './infrastructure/http/routes/yape.routes.js';
import willieRoutes from './infrastructure/http/routes/willie.routes.js';
import licensePanelRoutes from './infrastructure/http/routes/license-panel.routes.js';
import kanbanRoutes from './infrastructure/http/routes/kanban.routes.js';
import cambiosRoutes from './infrastructure/http/routes/cambios.routes.js';
import waitlistRoutes from './infrastructure/http/routes/waitlist.routes.js';
import giftRoutes from './infrastructure/http/routes/gift.routes.js'; // Regalo de Navidad: EASY PITCH gratis
import storeRoutes from './infrastructure/http/routes/store.routes.js';
import { storePageFor } from './shared/store/pages.js';
import { getProductBySlug as getStoreProductBySlug } from './shared/store/catalog.js';
import bookingRoutes from './infrastructure/http/routes/booking.routes.js';
import creatorApplicationRoutes from './infrastructure/http/routes/creator-application.routes.js';
import { checkAndSendRemindersInternal } from './infrastructure/http/controllers/CalendarController.js';
import { runSubscriptionScavenger } from './infrastructure/services/subscription-scavenger.js';

import { submitNegotiation, respondNegotiation, generatePurchaseToken, validatePurchaseToken, reportIssue } from './infrastructure/http/controllers/NegotiationController.js';
import { authenticateTokenMiddleware } from './infrastructure/middlewares/authenticateTokenMiddleware.js';
import { globalLimiter, authLimiter } from './infrastructure/middlewares/rateLimiter.middleware.js';





const app = express();
app.disable('x-powered-by'); // Deshabilita el header que delata el uso de Express
app.set('trust proxy', 1); // Confiar en el proxy de Render para express-rate-limit

// --- 0. ANTI PATH-TRAVERSAL & DIRECTORY PROBING DEFENSE ---
app.use((req, res, next) => {
    const rawUrl = req.url || '';
    const origUrl = req.originalUrl || '';

    // Reject any path traversal attempt with '..' or URL-encoded '%2e%2e'
    if (
        rawUrl.includes('..') ||
        origUrl.includes('..') ||
        rawUrl.toLowerCase().includes('%2e%2e') ||
        origUrl.toLowerCase().includes('%2e%2e')
    ) {
        return res.status(403).json({
            error: 'Acceso denegado: Secuencia de ruta no permitida (403 Forbidden).'
        });
    }
    next();
});

// --- AGENT HUB OBFUSCATION KEY ---
const AGENT_ACCESS_KEY = process.env.AGENT_ACCESS_KEY;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// On Vercel, ESM→CJS compilation can break import.meta.url path resolution.
// process.cwd() always returns /var/task/ (the project root) in Vercel Lambda.
let rootPath = process.env.VERCEL ? process.cwd() : path.join(__dirname, '../../');
if (!fs.existsSync(path.join(rootPath, 'index.html')) && fs.existsSync(path.join(rootPath, '../index.html'))) {
    rootPath = path.resolve(rootPath, '../');
}

// --- 0. SECURITY HEADERS (MANDATORY FOR FFMPEG WASM) ---
app.use((req, res, next) => {
    const ffmpegPaths = [
        '/legal/offszn-debug',
        '/ffmpeg_clean',
        '/offszn-debug'
    ];

    if (ffmpegPaths.some(p => req.path.startsWith(p))) {
        res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    }

    next();
});

// --- 0.1 SUBDOMAIN DETECTION MIDDLEWARE ---
app.use((req, res, next) => {
    const host = req.headers.host;
    if (host && (host.endsWith('.offszn.lat') || host.endsWith('.localhost:3000'))) {
        const parts = host.split('.');
        const subdomain = parts[0];

        // Exclude reserved subdomains
        const reserved = ['www', 'api', 'admin', 'offszn', 'studio', 'cuenta', 'explorar'];
        if (!reserved.includes(subdomain) && parts.length >= (host.includes('localhost') ? 2 : 3)) {
            req.isSubdomain = true;
            req.subdomainUser = subdomain;
        }
    }
    next();
});

// --- 1. CONFIGURACIÓN CORS ROBUSTA ---
const allowedOrigins = [
    'https://offszn.lat',
    'https://www.offszn.lat',
    'http://localhost:3000'
];

const corsOptions = {
    origin: function (origin, callback) {
        if (!origin) return callback(null, true);

        // Permite el dominio principal, localhost y cualquier subdominio de offszn.lat
        const isMainDomain = allowedOrigins.indexOf(origin) !== -1;
        const isSubdomain = origin.endsWith('.offszn.lat') || origin.endsWith('.localhost:3000');

        if (isMainDomain || isSubdomain || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1') || origin.endsWith('.vercel.app')) {
            callback(null, true);
        } else if (origin === 'null') {
            callback(null, true);
        } else {
            if (process.env.NODE_ENV === 'production' && !process.env.VERCEL_ENV) {
                console.warn("🚫 CORS Blocked untrusted origin:", origin);
                callback(new Error('Bloqueado por política CORS'));
            } else {
                console.log("⚠️ CORS Warning (dev):", origin);
                callback(null, true);
            }
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'apikey', 'X-Client-Info', 'X-Supabase-Auth', 'Range', 'If-Match', 'If-None-Match'],
    exposedHeaders: ['Content-Length', 'Content-Range', 'Accept-Ranges', 'Content-Type', 'ETag'],
    optionsSuccessStatus: 200
};

// --- 2. MIDDLEWARES GLOBALES ---
// A. Security Headers with Helmet
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "blob:",
                "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com", "https://unpkg.com",
                "https://cdn.tailwindcss.com", "https://apis.google.com", "https://accounts.google.com",
                "https://*.gstatic.com", "https://*.googleapis.com", "https://*.google.com", "https://*.googleusercontent.com",
                // PayPal
                "https://www.paypal.com", "https://www.sandbox.paypal.com", "https://*.paypal.com", "https://*.paypalobjects.com",
                // Mercado Pago & Mercado Libre (Yape / Fraud SDK)
                "https://sdk.mercadopago.com", "https://*.mercadopago.com", "https://*.mercadopago.com.pe", "https://http2.mlstatic.com", "https://*.mlstatic.com",
                "https://*.mercadolibre.com", "https://*.mercadolibre.com.pe", "https://www.mercadolibre.com",
                "https://*.mercadolivre.com", "https://www.mercadolivre.com",
                // EmailOctopus
                "https://eomail5.com", "https://*.eomail5.com",
                // Meta Pixel
                "https://connect.facebook.net"
            ],
            scriptSrcAttr: ["'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com", "https://cdn.tailwindcss.com", "https://eomail5.com", "https://*.eomail5.com", "https://gallery.eo.page"],
            fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdn.jsdelivr.net", "data:", "https://cdnjs.cloudflare.com", "https://gallery.eo.page"],
            imgSrc: ["'self'", "data:", "blob:",
                "https://images.unsplash.com", "https://*.supabase.co",
                "https://*.r2.dev", "https://*.cloudflarestorage.com", "https://*.r2.cloudflarestorage.com",
                "https://res.cloudinary.com", "https://ik.imagekit.io", "https://*.imagekit.io", "https://via.placeholder.com",
                "https://placehold.co", "https://*.gstatic.com", "https://upload.wikimedia.org", "https://raw.githubusercontent.com", "https://render.com", "https://www.yape.com.pe", "https://cdn.jsdelivr.net",
                "https://grainy-gradients.vercel.app",
                "https://*.ytimg.com", "https://*.ggpht.com", "https://*.googleusercontent.com",
                "https://ui-avatars.com",
                // Mercado Pago & Mercado Libre (fraud/session images)
                "https://*.mercadopago.com", "https://*.mercadopago.com.pe", "https://*.mlstatic.com", "https://http2.mlstatic.com",
                "https://*.mercadolibre.com", "https://*.mercadolibre.com.pe", "https://www.mercadolibre.com",
                "https://*.mercadolivre.com", "https://www.mercadolivre.com",
                // PayPal
                "https://www.paypalobjects.com", "https://*.paypal.com",
                "https://offszn.lat", "https://*.offszn.lat", "http://localhost:*",
                // Meta Pixel Beacon
                "https://www.facebook.com"
            ],
            mediaSrc: ["'self'", "data:", "blob:", "https://*.supabase.co", "https://*.r2.dev", "https://*.cloudflarestorage.com", "https://*.r2.cloudflarestorage.com", "https://res.cloudinary.com", "https://offszn.lat", "https://*.offszn.lat", "http://localhost:*"],
            connectSrc: ["'self'", "blob:",
                "https://*.supabase.co", "wss://*.supabase.co",
                "https://*.cloudflarestorage.com", "https://*.r2.cloudflarestorage.com", "https://*.r2.dev",
                "https://api.emailjs.com",
                "https://eomail5.com", "https://*.eomail5.com",
                // Mercado Pago & Mercado Libre Perú
                "https://api.mercadopago.com", "https://*.mercadopago.com", "https://*.mercadopago.com.pe", "https://events.mercadopago.com",
                "https://api.mercadolibre.com", "https://*.mercadolibre.com", "https://*.mercadolibre.com.pe", "https://www.mercadolibre.com",
                "https://*.mercadolivre.com", "https://www.mercadolivre.com",
                // PayPal
                "https://api.paypal.com", "https://www.paypal.com", "https://www.sandbox.paypal.com",
                "https://api-m.paypal.com", "https://api-m.sandbox.paypal.com",
                "https://cdn.jsdelivr.net", "https://unpkg.com", "https://cdnjs.cloudflare.com", "https://offszn.lat", "https://*.offszn.lat",
                "http://localhost:*",
                "https://*.googleapis.com", "https://accounts.google.com", "https://apis.google.com",
                "https://*.ytimg.com", "https://*.ggpht.com", "https://*.googleusercontent.com",
                "https://get.geojs.io", "https://*.geojs.io", "https://ipapi.co",
                "https://api.ipify.org", "https://ipinfo.io",
                // Meta Pixel / Graph API / Edge Gateways
                "https://connect.facebook.net", "https://www.facebook.com", "https://graph.facebook.com", "https://*.on.aws", "https://*.amazonaws.com"
            ],
            frameSrc: ["'self'",
                // Polar (ventana de pago con tarjeta embebida)
                "https://polar.sh", "https://*.polar.sh", "https://sandbox.polar.sh",
                "https://www.youtube.com", "https://www.youtube-nocookie.com",
                "https://open.spotify.com",
                // Mercado Pago & Mercado Libre (Fraud iframes / Armor)
                "https://*.mercadopago.com", "https://*.mercadopago.com.pe",
                "https://*.mercadolibre.com", "https://*.mercadolibre.com.pe", "https://www.mercadolibre.com",
                "https://*.mercadolivre.com", "https://www.mercadolivre.com",
                // PayPal
                "https://www.paypal.com", "https://www.sandbox.paypal.com", "https://*.paypal.com",
                "https://accounts.google.com", "https://*.googleapis.com", "https://apis.google.com",
                // EmailOctopus (for hidden iframe form response)
                "https://eomail5.com", "https://*.eomail5.com",
                // Meta
                "https://www.facebook.com"
            ],
            workerSrc: ["'self'", "blob:"],
            childSrc: ["'self'", "blob:"],
            formAction: ["'self'", "https://eomail5.com", "https://*.eomail5.com", "https://*.paypal.com", "https://www.paypal.com", "https://*.facebook.com"],
            objectSrc: ["'none'"],
            upgradeInsecureRequests: null,
        },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false, // 🔥 REQUIRED: Without this, Google OAuth popup can't send token back to opener
    crossOriginResourcePolicy: { policy: "cross-origin" }, // 🔥 REQUIRED: Allows local testing to load production images via <img> without being blocked by CORP.
    hsts: {
        maxAge: 31536000, // 1 año en segundos
        includeSubDomains: true,
        preload: true
    }
}));

// Aplicar CORS a todo
app.use(cors(corsOptions));

// DEBUG LOGGER desactivado en producción (ver seguridad.md)\n// app.use((req, res, next) => { console.log(`📡 Request: ${req.method} ${req.originalUrl}`); next(); });

// --- 2.1 PARSEO DE JSON & COOKIES ---
import cookieParser from 'cookie-parser'
import jwt from 'jsonwebtoken'
import { JWT_SECRET, SUPABASE_URL, SUPABASE_ANON_KEY, EMAILJS_PUBLIC_KEY, EMAILOCTOPUS_API_KEY, EMAILOCTOPUS_LIST_ID, META_PIXEL_ID } from '../src/shared/config/config.js'
import { isAdminKey } from '../src/shared/config/adminKey.js'

// --- PUBLIC ENVIRONMENT VARIABLES ---
app.get('/env.js', (req, res) => {
    res.type('.js');
    res.send(`
        window.SUPABASE_URL = "${SUPABASE_URL || 'https://qtjpvztpgfymjhhpouuq.supabase.co'}";
        window.SUPABASE_ANON_KEY = "${SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF0anB2enRwZ2Z5bWpoaHBvb3VxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjA3ODA5MTUsImV4cCI6MjA3NjM1NjkxNX0.YsItTFk3hSQaVuy707-z7Z-j34mXa03O0wWGAlAzjrw'}";
        window.EMAILJS_PUBLIC_KEY = "${EMAILJS_PUBLIC_KEY || 'If_WAVcuXiGSPp2SB'}";
        window.PAYPAL_CLIENT_ID = "${process.env.PAYPAL_CLIENT_ID || ''}";
        window.IMAGEKIT_URL_ENDPOINT = "${process.env.IMAGEKIT_URL_ENDPOINT || 'https://ik.imagekit.io/offszn/'}";
        window.META_PIXEL_ID = "${META_PIXEL_ID || '1608823860672348'}";
    `);
});

// Webhook de Polar: necesita el cuerpo CRUDO para verificar la firma, por eso va antes de express.json().
app.post('/api/polar/webhook', express.raw({ type: '*/*', limit: '1mb' }), polarWebhookHandler);

app.use(express.json({ limit: '50mb' }));
app.use(cookieParser());

// --- 2.2.1 AGENT HUB STEALTH GATE (High Priority) ---
app.get('/system/v2/config/dump', (req, res, next) => {
    const accessKey = req.headers['x-offszn-agent-access'] || req.cookies['offszn_agent_access'];
    if (!AGENT_ACCESS_KEY || accessKey !== AGENT_ACCESS_KEY) return res.status(404).send('Not found');

    const agentHubPath = path.join(__dirname, '../public/system-logs.html');
    if (fs.existsSync(agentHubPath)) return res.sendFile(agentHubPath);
    res.status(200).json({ status: 'diagnostic_mode', message: 'System logs placeholder' });
});

app.get('/api/health', (req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- 2.3 GLOBAL RATE LIMITING ---
// Protege toda la aplicación contra ataques de fuerza bruta básicos o Ddos
app.use('/api', r2Routes);
// Panel interno Willie+Gian: antes del limiter global porque la pagina consulta cada pocos segundos (protegido por clave admin)
app.use('/api/cambios', cambiosRoutes);
// Lista de espera STAR CHAIN BETA (publica con limiter propio + admin por clave)
app.use('/api/waitlist', waitlistRoutes);
app.use('/api/regalo', giftRoutes);
// Tienda Willie Inspired (catálogo, quote, leads, eventos A/B, ofertas, cron) con limiters propios
app.use('/api/store', storeRoutes);
app.use('/api', globalLimiter);

// --- RESTO DE RUTAS API (Omitidas para evitar borrado accidental) ---
// (Líneas 139-173 del archivo original que fueron movidas o borradas se restauran a continuación)
// app.use('/api/reels', reelsRoutes);
app.post('/api/orders/mercadopago-webhook', handleMercadoPagoWebhook);
app.post('/api/negotiate', submitNegotiation);
app.post('/api/negotiate/respond', authenticateTokenMiddleware, respondNegotiation);
app.post('/api/negotiate/purchase-token', authenticateTokenMiddleware, generatePurchaseToken);
app.get('/api/negotiate/validate-token', validatePurchaseToken);
app.post('/api/negotiate/report', authenticateTokenMiddleware, reportIssue);



// --- 2.4 NEWSLETTER (EMAIL OCTOPUS) ---
app.post('/api/newsletter/subscribe', async (req, res) => {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Se requiere un correo electrónico.' });

    try {
        const response = await fetch(`https://emailoctopus.com/api/1.1/lists/${EMAILOCTOPUS_LIST_ID}/contacts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                api_key: EMAILOCTOPUS_API_KEY,
                email_address: email,
                status: 'SUBSCRIBED'
            })
        });

        const data = await response.json();

        if (!response.ok) {
            console.error('EmailOctopus Error:', data);

            // Handle common errors (e.g. already subscribed)
            if (data.error && data.error.code === 'MEMBER_EXISTS_WITH_EMAIL_ADDRESS') {
                return res.status(200).json({ success: true, message: '¡Ya estás suscrito! 🎉' });
            }

            return res.status(response.status).json({
                error: 'No pudimos procesar tu suscripción. Intenta de nuevo.'
            });
        }

        res.status(200).json({ success: true, message: '¡Gracias por suscribirte! 🎉' });

    } catch (error) {
        console.error('Newsletter Backend Error:', error);
        res.status(500).json({ error: 'Error interno al procesar la suscripción.' });
    }
});

// --- 2.5 API ROUTING (MOUNTED ORDER MATTERS) ---
// Groups routers by their authentication strategy to avoid intercepting public paths.

// A. PUBLIC & HYBRID ROUTERS (Handle their own auth internally or are fully public)
app.use('/api/wallet', walletRoutes);
app.use('/api', publicRoutes);
app.use('/api', productRoutes);
app.use('/api', orderRoutes);
app.use('/api', requestRoutes);
app.use('/api/analyzer', analyzerRoutes);
app.use('/api/studio', studioRoutes);
app.use('/api/imagekit', imagekitRoutes);
app.use('/api', subscriptionRoutes);
app.use('/api', subscriptionV2Routes);
app.use('/api/plugin', pluginLicensingRoutes);
app.use('/api/auth/device', deviceAuthRoutes);
app.use('/api/beatpost', beatpostRoutes);
app.use('/api', r2Routes);
app.use('/api/imagekit', imagekitRoutes);
app.use('/api', paypalRoutes);
app.use('/api/orders/yape', yapeRoutes);
app.use('/api', willieRoutes); // Willie Inspired dedicated checkout
app.use('/api', polarTestRoutes); // Prueba aislada Polar (STAR CHAIN)
app.use('/api', cokeCheckoutRoutes);  // Isolated Coca-Cola checkout (no multi-payee)
app.use('/api', promo2x1CheckoutRoutes); // Isolated Promo 2x1 checkout (guaranteed 2 licenses)
app.use('/api', youtubeRoutes);
app.use('/api', youtubeSyncRoutes);
app.use('/api', calendarRoutes);
app.use('/api/pan/lic', licensePanelRoutes);
app.use('/api', kanbanRoutes);
app.use('/api/booking', bookingRoutes);
app.use('/api/creators', creatorApplicationRoutes);

// B. PROTECTED ROUTERS (Use global router.use(authenticateTokenMiddleware) internally)
// These MUST come after public/hybrid ones if mounted on the same prefix (/api)
app.use('/api', cartRoutes);
app.use('/api', userRoutes);
app.use('/api', chatRoutes);

// C. SPECIFIC PREFIX ROUTERS
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/admin', adminRoutes);
// app.use('/api/reels', reelsRoutes);

// --- 3. CLEAN URLS & STATIC FILES (MIDDLEWARE) ---

// A. Security Block (Prevent access to backend source, internal tools & data leaks)
app.use((req, res, next) => {
    const sensitiveStart = [
        '/server',
        '/.env',
        '/.git',
        '/render.yaml',
        '/node_modules',
        '/backend',
        '/.vscode',
        '/.agents',
        '/.gemini',
        '/owner',
        '/database'
    ];

    const sensitiveExtensions = ['.csv', '.sql', '.yaml', '.yml', '.env', '.log', '.sh', '.bat', '.ps1'];
    const pathLower = req.path.toLowerCase();

    // 1. Check blocked directory prefixes
    if (sensitiveStart.some(s => pathLower.startsWith(s))) {
        // Exception: Allow owner dashboards, license dispatch, calendar, and public tools
        if (
            pathLower === '/owner/licencias.html' ||
            pathLower === '/owner/licencias' ||
            pathLower === '/owner/offszn.html' ||
            pathLower === '/owner/offszn' ||
            pathLower === '/owner/pagos-manuales.html' ||
            pathLower === '/owner/pagos-manuales' ||
            pathLower === '/owner/content-calendar.html' ||
            pathLower === '/owner/content-calendar' ||
            pathLower === '/owner/cambios-notas' ||
            pathLower === '/owner/cambios-notas.html' ||
            pathLower === '/owner/correos-lista-de-espera' ||
            pathLower === '/owner/correos-lista-de-espera.html' ||
            pathLower === '/owner/clientes-tienda' ||
            pathLower === '/owner/clientes-tienda.html' ||
            pathLower === '/owner/star-conversaciones' ||
            pathLower === '/owner/star-conversaciones.html' ||
            pathLower === '/owner/audience-data.js' ||
            pathLower === '/owner/payhip-sales-data.js' ||
            pathLower === '/server/public/recovery_dashboard.html' ||
            pathLower === '/server/public/system-logs.html'
        ) {
            return next();
        }
        return res.status(403).send('Forbidden');
    }

    // 2. Block sensitive file extensions
    if (sensitiveExtensions.some(ext => pathLower.endsWith(ext))) {
        return res.status(403).send('Forbidden');
    }

    // 3. Block specific sensitive root scripts/files
    if (
        pathLower.includes('package.json') ||
        pathLower.includes('package-lock.json') ||
        pathLower.includes('schema.json') ||
        pathLower.startsWith('/n8n_') ||
        pathLower.endsWith('.config.js')
    ) {
        return res.status(403).send('Forbidden');
    }

    next();
});

// --- 301 LEGACY REDIRECTS (from _redirects - Vercel ignores that file) ---
// Fix Google Search Console 404s for old /product.html URLs
app.get('/product.html', (req, res) => {
    const qs = req.url.includes('?') ? '?' + req.url.split('?')[1] : '';
    res.redirect(301, `/producto.html${qs}`);
});
app.get('/product', (req, res) => {
    const qs = req.url.includes('?') ? '?' + req.url.split('?')[1] : '';
    res.redirect(301, `/producto.html${qs}`);
});
app.get('/recursos/x-flow-analyzer', (req, res) => {
    res.redirect(301, '/plugins/x-flow-analyzer.html');
});

// Helper to serve HTML landings with high-performance edge caching (eliminates Vercel Fast Origin Transfer)
const sendEdgeCachedHtml = (res, filePath, sMaxAge = 86400) => {
    res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${sMaxAge}, stale-while-revalidate=86400`);
    res.setHeader('Vercel-CDN-Cache-Control', `public, max-age=${sMaxAge}, stale-while-revalidate=86400`);
    return res.sendFile(filePath);
};

// --- 3.0 PLUGIN DIRECT LANDINGS ---
app.get(['/plugin/easy-mix', '/plugin/easy-mix.html'], (req, res) => {
    const pluginLandingPath = path.join(rootPath, 'plugin/easy-mix.html');
    if (fs.existsSync(pluginLandingPath)) {
        return sendEdgeCachedHtml(res, pluginLandingPath);
    }
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/easy-mix.html'));
});

app.get(['/plugins/easy-mix', '/plugins/easy-mix.html'], (req, res) => {
    const pluginsLandingPath = path.join(rootPath, 'plugins/easy-mix.html');
    if (fs.existsSync(pluginsLandingPath)) {
        return sendEdgeCachedHtml(res, pluginsLandingPath);
    }
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugin/easy-mix.html'));
});

// Rutas directas para Easy Pitch: /plugin/ = landing para anuncios (ancla al precio), /plugins/ = showcase orgánico
app.get(['/plugin/easy-pitch', '/plugin/easy-pitch.html'], (req, res) => {
    const p = path.join(rootPath, 'plugin/easy-pitch.html');
    if (fs.existsSync(p)) return sendEdgeCachedHtml(res, p);
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/easy-pitch.html'));
});
app.get(['/plugins/easy-pitch', '/plugins/easy-pitch.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/easy-pitch.html'));
});

// Rutas directas para Omni: /plugin/ y /plugins/
app.get(['/plugin/omni', '/plugin/omni.html', '/plugins/omni', '/plugins/omni.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/omni.html'));
});

// 2x1 (Easy Mix + Easy Master): página y checkout promocional
app.get(['/plugin/promo-2x1', '/plugin/promo-2x1.html', '/plugins/promo-2x1', '/plugins/promo-2x1.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/promo-2x1.html'));
});
app.get(['/plugin/checkout-promo', '/plugin/checkout-promo.html', '/plugins/checkout-promo', '/plugins/checkout-promo.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/checkout-promo.html'));
});

// Rutas directas para EASY FLIP
app.get(['/plugin/easy-flip', '/plugin/easy-flip.html', '/plugins/easy-flip', '/plugins/easy-flip.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/easy-flip.html'));
});

// Rutas directas para EASY DRAW
app.get(['/plugin/easy-draw', '/plugin/easy-draw.html', '/plugins/easy-draw', '/plugins/easy-draw.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/easy-draw.html'));
});
app.get('/plugins/easy-draw/mejoras', (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/easy-draw/mejoras.html'));
});
app.get('/plugins/easy-draw/mejoras-en', (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/easy-draw/mejoras-en.html'));
});
app.get(['/plugin/easy-draw-en', '/plugin/easy-draw-en.html', '/plugins/easy-draw-en', '/plugins/easy-draw-en.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/easy-draw-en.html'));
});

// Rutas directas para EASY EQ
app.get(['/plugin/easy-eq', '/plugin/easy-eq.html', '/plugins/easy-eq', '/plugins/easy-eq.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/easy-eq.html'));
});

// Rutas directas para STAR CHAIN (by godmixing & OFFSZN)
app.get(['/plugin/star-chain', '/plugin/star-chain.html', '/plugins/star-chain', '/plugins/star-chain.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/star-chain.html'));
});

// Beat Post (agente de escritorio): /beat-post lleva a su página de compra (conserva ?email= y ?modo=)
app.get(['/beat-post', '/beat-post/comprar'], (req, res) => {
    const q = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    return res.redirect(302, '/plugins/beat-post-comprar' + q);
});

// Rutas directas para Checkout de Plugins
app.get(['/plugin/checkout', '/plugin/checkout.html', '/plugins/checkout', '/plugins/checkout.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/checkout.html'));
});

// Demo interactiva VST3 de Omni (carga limpia sin colisión de carpetas)
app.get(['/plugins/omni-demo', '/plugins/omni-demo.html'], (req, res) => {
    return sendEdgeCachedHtml(res, path.join(rootPath, 'plugins/omni-demo.html'));
});

// Rutas directas para Vocal Preset
app.get(['/plugin/vocal-preset', '/plugin/vocal-preset.html', '/plugins/vocal-preset', '/plugins/vocal-preset.html'], (req, res) => {
    const pluginsLandingPath = path.join(rootPath, 'plugins/vocal-preset.html');
    if (fs.existsSync(pluginsLandingPath)) {
        return sendEdgeCachedHtml(res, pluginsLandingPath);
    }
    const pluginLandingPath = path.join(rootPath, 'plugin/vocal-preset.html');
    if (fs.existsSync(pluginLandingPath)) {
        return sendEdgeCachedHtml(res, pluginLandingPath);
    }
    return sendEdgeCachedHtml(res, path.join(rootPath, 'vocal-preset.html'));
});

// Rutas directas para afiliados de Easy Mix (abi, allan, patrick, ximo, etc.)
app.get(['/plugins/easy-mix-:affiliate', '/plugin/easy-mix-:affiliate'], (req, res, next) => {
    const affiliate = req.params.affiliate.replace(/\.html$/, '').toLowerCase();
    const affiliateLanding = path.join(rootPath, 'plugins', `easy-mix-${affiliate}.html`);
    if (fs.existsSync(affiliateLanding)) {
        return sendEdgeCachedHtml(res, affiliateLanding);
    }
    next();
});

// --- 3.0.1 WILLIE INSPIRED DEDICATED DIRECT ROUTES (Clean URLs without redirects) ---
app.get(['/willieinspired', '/@willieinspired'], (req, res) => {
    const willieLandingPath = path.join(rootPath, 'willieinspired/index.html');
    if (fs.existsSync(willieLandingPath)) {
        return res.sendFile(willieLandingPath);
    }
    return res.redirect(301, '/perfilpro.html?user=willieinspired');
});

// Presets de artistas: /willieinspired/presets/<artista> es la página nueva. Lo que no sea un artista sigue por las páginas de la tienda.
const STORE_RESERVED = new Set(['artistas', 'bundle', 'expansiones']);
app.get(['/willieinspired/presets/:slug', '/@willieinspired/presets/:slug'], (req, res, next) => {
    const slug = String(req.params.slug || '').toLowerCase().replace(/\.html$/, '');
    if (STORE_RESERVED.has(slug) || !getStoreProductBySlug('presets', slug, 'artistas')) return next();
    req.params.slug = slug;
    return serveProductPage(req, res, next);
});
// Direcciones anteriores de la página de un artista: se redirigen a la oficial
app.get(['/willieinspired/presets/artistas/:slug', '/@willieinspired/presets/artistas/:slug'], (req, res, next) => {
    const slug = String(req.params.slug || '').toLowerCase();
    if (!getStoreProductBySlug('presets', slug, 'artistas')) return next();
    return res.redirect(301, `/willieinspired/presets/${encodeURIComponent(slug)}`);
});
app.get('/presets/:slug', (req, res) => {
    const slug = String(req.params.slug || '').toLowerCase().replace(/^preset-de-/, '');
    const q = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    return res.redirect(302, `/willieinspired/presets/${encodeURIComponent(slug)}${q}`);
});

// Páginas de la tienda (presets, plantillas, plugins, servicios, oferta, bienvenida, gracias, perfil, comunidad...)
app.get(/^\/@?willieinspired\/(.+?)\/?$/, (req, res, next) => {
    const template = storePageFor(req.params[0]);
    if (!template) return next();
    return res.sendFile(path.join(rootPath, 'willieinspired', template));
});

app.get(['/willieinspired/:slug', '/@willieinspired/:slug'], (req, res, next) => {
    const { slug } = req.params;
    const cleanSlug = slug.replace(/\.html$/, '');
    // Security check: Whitelist safe characters to prevent path traversal or parameter injection
    if (!/^[a-zA-Z0-9_-]+$/.test(cleanSlug)) {
        return next();
    }
    const customProductPath = path.join(rootPath, 'willieinspired', `${cleanSlug}.html`);
    if (fs.existsSync(customProductPath)) {
        return res.sendFile(customProductPath);
    }
    next();
});

// --- 3.0.1b CRM DE LA TIENDA (pantalla de acceso por clave; los datos los protege la API con x-admin-key) ---
app.get(['/crm', '/crm/'], (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.sendFile(path.join(rootPath, 'crm/index.html'));
});
app.use('/crm', express.static(path.join(rootPath, 'crm'), { index: false, maxAge: '10m' }));

// --- 3.0.2 OFFSZN LICENSE PANEL DIRECT ROUTE ---
app.get(['/pan/lic', '/pan/lic/', '/pan/lic/index.html'], (req, res) => {
    const panelPath = path.join(rootPath, 'pan/lic/index.html');
    if (fs.existsSync(panelPath)) {
        return res.sendFile(panelPath);
    }
    return res.status(404).send('License panel not found');
});

// --- 3.0.3 OFFSZN DISPATCH & LICENCIAS DIRECT ROUTE ---
app.get(['/owner/licencias', '/owner/licencias.html', '/licencias-dispatch'], (req, res) => {
    const licPath = path.join(rootPath, 'owner/licencias.html');
    if (fs.existsSync(licPath)) {
        return res.sendFile(licPath);
    }
    return res.status(404).send('Licencias panel not found');
});

// --- 3.0.4 OWNER OS MAESTRO DIRECT ROUTE ---
app.get(['/owner/offszn', '/owner/offszn.html'], (req, res) => {
    const p = path.join(rootPath, 'owner/offszn.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Owner OS not found');
});

// --- 3.0.4b PAGOS MANUALES (panel admin, protegido por clave en la propia pagina/API) ---
app.get(['/owner/pagos-manuales', '/owner/pagos-manuales.html'], (req, res) => {
    const p = path.join(rootPath, 'owner/pagos-manuales.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Panel de pagos manuales not found');
});

// --- 3.0.5 CONTENT CALENDAR DIRECT ROUTE ---
app.get(['/owner/content-calendar', '/owner/content-calendar.html'], (req, res) => {
    const p = path.join(rootPath, 'owner/content-calendar.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Content calendar not found');
});

// --- 3.0.5.0 CAMBIOS / NOTAS (panel interno Willie + Gian) ---
app.get(['/cambios', '/cambios/notas', '/owner/cambios-notas', '/owner/cambios-notas.html'], (req, res) => {
    const p = path.join(rootPath, 'owner/cambios-notas.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Cambios/notas not found');
});

// --- 3.0.5.0b CORREOS LISTA DE ESPERA (panel owner, protegido por clave en la API) ---
app.get(['/owner/correos-lista-de-espera', '/owner/correos-lista-de-espera.html'], (req, res) => {
    const p = path.join(rootPath, 'owner/correos-lista-de-espera.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Panel de lista de espera not found');
});

// --- 3.0.5.0d CLIENTES DE LA TIENDA WILLIE (tags, A/B; protegido por clave en la API) ---
app.get(['/owner/clientes-tienda', '/owner/clientes-tienda.html'], (req, res) => res.redirect(301, '/crm'));

// --- 3.0.5.0c LANDING LISTA DE ESPERA STAR CHAIN BETA ---
app.get(['/list/lista-de-espera', '/list/lista-de-espera.html'], (req, res) => {
    const p = path.join(rootPath, 'list/lista-de-espera.html');
    if (fs.existsSync(p)) return sendEdgeCachedHtml(res, p);
    return res.status(404).send('Lista de espera not found');
});

// --- 3.0.5.1 KANBAN STUDIO DIRECT ROUTES ---
app.get(['/kanban', '/kanban.html'], (req, res) => {
    const p = path.join(rootPath, 'metodo/etapa-inicial/metodo-kanban/kanban.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Kanban hub not found');
});
app.get(['/kanban-offszn', '/kanban-offszn.html'], (req, res) => {
    const p = path.join(rootPath, 'metodo/etapa-inicial/metodo-kanban/kanban-offszn.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Kanban OFFSZN not found');
});
app.get(['/kanban-upc', '/kanban-upc.html'], (req, res) => {
    const p = path.join(rootPath, 'metodo/etapa-inicial/metodo-kanban/kanban-upc.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Kanban UPC not found');
});
app.get(['/kanban-pendientes', '/kanban-pendientes.html'], (req, res) => {
    const p = path.join(rootPath, 'metodo/etapa-inicial/metodo-kanban/kanban-pendientes.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Kanban Pendientes not found');
});

// --- 3.0.6 AUDIENCE & SALES DATA ASSET ROUTES ---
app.get('/owner/audience-data.js', (req, res) => {
    const p = path.join(rootPath, 'owner/audience-data.js');
    if (fs.existsSync(p)) {
        res.type('application/javascript');
        return res.sendFile(p);
    }
    return res.status(404).send('Audience data not found');
});

app.get(['/owner/payhip-sales-data.js', '/payhip-sales-data.js'], (req, res) => {
    const p = path.join(rootPath, 'owner/payhip-sales-data.js');
    if (fs.existsSync(p)) {
        res.type('application/javascript');
        return res.sendFile(p);
    }
    return res.status(404).send('Payhip sales data not found');
});

app.get(['/owner/leads_organizados_offszn.csv', '/leads_organizados_offszn.csv'], (req, res) => {
    const p = path.join(rootPath, 'owner/leads_organizados_offszn.csv');
    if (fs.existsSync(p)) {
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="leads_organizados_offszn.csv"');
        return res.sendFile(p);
    }
    return res.status(404).send('Leads CSV not found');
});

// --- 3.0.7 RECOVERY DASHBOARD DIRECT ROUTE ---
app.get(['/recovery-dashboard', '/recovery-dashboard.html', '/recovery_dashboard.html', '/server/public/recovery_dashboard.html'], (req, res) => {
    const p = path.join(rootPath, 'server/public/recovery_dashboard.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Recovery dashboard not found');
});

// --- 3.0.8 SYSTEM LOGS DIRECT ROUTE (PROTECTED) ---
app.get(['/system-logs', '/system-logs.html', '/server/public/system-logs.html'], (req, res) => {
    const key = req.query.admin_key || req.query.pin || req.headers['x-admin-key'] || req.cookies?.offszn_owner_key;
    const isAuth = isAdminKey(key);

    // If not authenticated via query/header/cookie, redirect to owner dashboard
    if (!isAuth) {
        return res.redirect('/owner/offszn.html#telemetria');
    }

    const p = path.join(rootPath, 'server/public/system-logs.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('System logs not found');
});

// --- 3.0.9 AYUDA ANALYTICS DIRECT ROUTE ---
app.get(['/ayuda/admin/analytics', '/ayuda/admin/analytics.html'], (req, res) => {
    const p = path.join(rootPath, 'ayuda/admin/analytics.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    return res.status(404).send('Analytics not found');
});

// B. Clean URLs (Force Redirects & Internal Rewrites)
app.use((req, res, next) => {
    // Skip API routes, willieinspired, pan/lic, owner routes, recovery, logs, analytics, etc.
    const skipPaths = [
        '/api', '/ffmpeg_clean', '/offszn-debug', '/legal/offszn-debug', '/env.js', '/components',
        '/willieinspired', '/@willieinspired', '/pan/lic', '/owner', '/licencias-dispatch',
        '/recovery-dashboard', '/system-logs', '/ayuda/admin', '/music-raw-to-defined',
        '/kanban'
    ];
    if (skipPaths.some(p => req.path.startsWith(p))) return next();

    // 1. Force Redirect: Remove .html from browser address bar
    if (req.path.endsWith('.html')) {
        const cleanPath = req.path.replace(/\.html$/, '');
        const search = req.originalUrl.split('?')[1];
        const queryString = search ? '?' + search : '';

        if (cleanPath.endsWith('/index')) {
            const rootPathRedirect = cleanPath.slice(0, -6) || '/';
            return res.redirect(301, rootPathRedirect + queryString);
        }
        return res.redirect(301, cleanPath + queryString);
    }

    // 2. Extra cleaning: if user typed /something/ (trailing slash), remove it unless it's the root
    if (req.path.length > 1 && req.path.endsWith('/')) {
        return res.redirect(301, req.path.slice(0, -1));
    }

    // 3. Internal Rewriting: If no extension, try to serve the .html file
    if (!path.extname(req.path)) {
        const possibleHtml = path.join(rootPath, req.path + '.html');
        if (fs.existsSync(possibleHtml)) {
            return res.sendFile(possibleHtml);
        }
        // Fallback to pages directory for clean URLs like /login, /register, etc.
        let targetPath = req.path;
        if (targetPath.endsWith('/purchase-succes')) {
            targetPath = targetPath.replace('/purchase-succes', '/purchase-success');
        }
        const possiblePagesHtml = path.join(rootPath, 'pages', targetPath.replace(/^\/pages/, '') + '.html');
        if (fs.existsSync(possiblePagesHtml)) {
            return res.sendFile(possiblePagesHtml);
        }
    }

    next();
});

// C1. Serve Static Files from Server Public (Prioritize this for moved assets)
// Use rootPath-relative paths so they work on both local and Vercel
const publicPath = path.join(rootPath, 'public');
const serverPublicPath = path.join(rootPath, 'server/public');
const musicPath = path.join(rootPath, 'music-raw-to-defined');

app.use('/music-raw-to-defined', express.static(musicPath, {
    maxAge: '7d',
    setHeaders: (res) => {
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'public, max-age=604800, s-maxage=2592000, immutable');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=2592000');
    }
}));

// Fallback para URLs que usan /r2-public en vez de /api/r2-public
app.use('/r2-public', (req, res) => {
    res.redirect(307, `/api/r2-public${req.url}`);
});

// Videos hospedados en Cloudflare R2 (cero consumo de Fast Origin Transfer en Vercel)
app.get(['/videos/omni-beat.mp4', '/videos/omni-beat'], (req, res) => {
    res.redirect(307, '/api/r2-public/videos/omni-beat.mp4');
});
app.get('/videos/:file', (req, res, next) => {
    if (req.params.file.endsWith('.mp4')) {
        return res.redirect(307, `/api/r2-public/videos/${req.params.file}`);
    }
    next();
});
app.get('/plugins/:file', (req, res, next) => {
    if (req.params.file.endsWith('.mp4')) {
        // Si el video viene en el deploy (p. ej. star-chain-como-funciona.mp4) lo sirve el static de /plugins; si no, R2.
        if (fs.existsSync(path.join(rootPath, 'plugins', path.basename(req.params.file)))) return next();
        return res.redirect(307, `/api/r2-public/plugins/${req.params.file}`);
    }
    next();
});

const videosPath = path.join(rootPath, 'videos');
app.use('/videos', express.static(videosPath, {
    maxAge: '7d',
    setHeaders: (res) => {
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
    }
}));
app.use(express.static(publicPath));
app.use(express.static(serverPublicPath));

app.get('/willieimages/favicon.ico', (req, res) => {
    const fav = path.join(rootPath, 'willieimages', 'favicon.ico');
    if (fs.existsSync(fav)) {
        res.setHeader('Content-Type', 'image/x-icon');
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        return res.sendFile(fav);
    }
    res.status(204).end();
});

// Dedicated static mount for willieimages & favicon to guarantee instant resolution
const willieImagesPath = path.join(rootPath, 'willieimages');
app.use('/willieimages', express.static(willieImagesPath, {
    maxAge: '7d',
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
    }
}));

app.get('/favicon.ico', (req, res) => {
    const fav = path.join(rootPath, 'favicon.ico');
    if (fs.existsSync(fav)) {
        res.setHeader('Content-Type', 'image/x-icon');
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        return res.sendFile(fav);
    }
    res.status(204).end();
});

// Dedicated static mount for css with guaranteed MIME type
const cssStaticPath = path.join(rootPath, 'css');
app.use('/css', express.static(cssStaticPath, {
    maxAge: '7d',
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.css')) res.setHeader('Content-Type', 'text/css; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
    }
}));

// Dedicated static mount for script with guaranteed MIME type
const scriptStaticPath = path.join(rootPath, 'script');
app.use('/script', express.static(scriptStaticPath, {
    maxAge: '7d',
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
    }
}));

// Dedicated static mount for metodo & kanban suite with guaranteed MIME types
const metodoStaticPath = path.join(rootPath, 'metodo');
app.use('/metodo', express.static(metodoStaticPath, {
    maxAge: '1d',
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.css')) res.setHeader('Content-Type', 'text/css; charset=utf-8');
        if (filePath.endsWith('.js')) res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
    }
}));

// Dedicated static mount for images
const imagesStaticPath = path.join(rootPath, 'images');
app.use('/images', express.static(imagesStaticPath, {
    maxAge: '7d',
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
    }
}));

// Dedicated static mount for libs with guaranteed MIME types
const libsStaticPath = path.join(rootPath, 'libs');
app.use('/libs', express.static(libsStaticPath, {
    maxAge: '7d',
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        if (filePath.endsWith('.css')) res.setHeader('Content-Type', 'text/css; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
    }
}));

// Dedicated static mount for components
const componentsStaticPath = path.join(rootPath, 'components');
app.use('/components', express.static(componentsStaticPath, {
    maxAge: '7d',
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        if (filePath.endsWith('.css')) res.setHeader('Content-Type', 'text/css; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
    }
}));

// Dedicated static mount for recursos
const recursosStaticPath = path.join(rootPath, 'recursos');
app.use('/recursos', express.static(recursosStaticPath, {
    maxAge: '7d',
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
    }
}));

// Dedicated static mount for plugin assets (e.g. plugins/*.png, *.jpg)
const pluginsStaticPath = path.join(rootPath, 'plugins');
app.use('/plugins', express.static(pluginsStaticPath, {
    redirect: false,
    maxAge: '7d',
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
    }
}));

// Serve everything from rootPath — CSS, JS, images, HTML files, etc.
app.use(express.static(rootPath, {
    dotfiles: 'deny',
    redirect: false,
    maxAge: '1d',
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=86400, stale-while-revalidate=86400');
            res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=86400, stale-while-revalidate=86400');
        } else {
            if (filePath.endsWith('.css')) {
                res.setHeader('Content-Type', 'text/css; charset=utf-8');
            } else if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) {
                res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            }
            // Assets (JS, CSS, images, audio): cache at Vercel Edge CDN for 7 days
            res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
            res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
            if (filePath.endsWith('.mp4') || filePath.endsWith('.mp3') || filePath.endsWith('.wav')) {
                res.setHeader('Accept-Ranges', 'bytes');
            }
        }
    }
}));

// Universal static asset fallback for any existing file on disk with an extension
app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (!path.extname(req.path)) return next();
    if (req.path.startsWith('/api/')) return next();

    // Prevent path traversal
    const safePath = path.normalize(req.path).replace(/^(\.\.[\/\\])+/, '');
    const fullPath = path.join(rootPath, safePath);

    if (fullPath.startsWith(rootPath) && fs.existsSync(fullPath)) {
        try {
            const stat = fs.statSync(fullPath);
            if (stat.isFile()) {
                if (fullPath.endsWith('.js') || fullPath.endsWith('.mjs')) {
                    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                } else if (fullPath.endsWith('.css')) {
                    res.setHeader('Content-Type', 'text/css; charset=utf-8');
                }
                res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
                res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=604800');
                return res.sendFile(fullPath);
            }
        } catch (e) {
            // Proceed to next middleware
        }
    }
    next();
});

// --- 3.3.5 SERVER-SIDE ID OBFUSCATOR (Sync with script/id-obfuscator.js) ---
const OBF_CHARS = 'qL8zF1Gk7XwNjR4yvB5tM6dncb9sPp2hQr3JmKW0ZTDVagHflSx_';
const OBF_BASE = OBF_CHARS.length;
const OBF_SALT = 74;
const OBF_MULT = 321;

function serverDecodeId(str) {
    if (!str) return null;
    if (str === '4LB') return 118; // Legacy skip
    let n = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str[i];
        const index = OBF_CHARS.indexOf(char);
        if (index === -1) return null;
        n = n * OBF_BASE + index;
    }
    if ((n - OBF_SALT) % OBF_MULT !== 0) return null;
    return Math.floor((n - OBF_SALT) / OBF_MULT);
}

function serverEncodeId(num) {
    if (num === null || num === undefined || isNaN(num)) return '';
    let n = Number(num) * OBF_MULT + OBF_SALT;
    if (n === 0) return OBF_CHARS[0];
    let res = '';
    while (n > 0) {
        res = OBF_CHARS[n % OBF_BASE] + res;
        n = Math.floor(n / OBF_BASE);
    }
    return res;
}

// --- 3.3.6 301 REDIRECTS FOR LEGACY /product.html TO FIX GSC 404s ---
app.get(['/product.html', '/product'], (req, res) => {
    const id = req.query.id || req.query.p;
    if (id) {
        return res.redirect(301, `/producto.html?id=${encodeURIComponent(id)}`);
    }
    return res.redirect(301, '/producto.html');
});

// --- 3.3.7 DYNAMIC SITEMAP.XML GENERATOR (Includes All Producers & Products) ---
let sitemapCache = null;
let sitemapCacheTime = 0;
const SITEMAP_CACHE_DURATION = 3600 * 1000; // 1 hora de cache en memoria

app.get('/sitemap.xml', async (req, res) => {
    try {
        const now = Date.now();
        if (sitemapCache && (now - sitemapCacheTime < SITEMAP_CACHE_DURATION)) {
            res.setHeader('Content-Type', 'application/xml');
            return res.send(sitemapCache);
        }

        const { supabase: db } = await import('./infrastructure/database/connection.js');
        const today = new Date().toISOString().split('T')[0];

        // 1. Static Core Pages
        const staticPages = [
            { loc: 'https://offszn.lat/', priority: '1.0', changefreq: 'daily' },
            { loc: 'https://offszn.lat/explorar.html', priority: '0.9', changefreq: 'daily' },
            { loc: 'https://offszn.lat/search.html', priority: '0.9', changefreq: 'daily' },
            { loc: 'https://offszn.lat/comunidad/productores.html', priority: '0.8', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/cursos/inicio.html', priority: '0.8', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/recursos/drum-kits.html', priority: '0.8', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/recursos/presets.html', priority: '0.8', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/recursos/one-shots.html', priority: '0.7', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/recursos/samples-loops.html', priority: '0.8', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/recursos/recursos-gratis.html', priority: '0.8', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/recursos/plugins.html', priority: '0.7', changefreq: 'monthly' },
            { loc: 'https://offszn.lat/plugins/all.html', priority: '0.8', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/easy-mix.html', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/vocal-preset.html', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/easy-master.html', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/inka-kola.html', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/easy-pitch.html', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/omni.html', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/easy-flip', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/easy-draw', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/easy-draw-en', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/easy-eq', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/star-chain.html', priority: '0.9', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/offszn-recorder.html', priority: '0.8', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/plugins/x-flow-analyzer.html', priority: '0.8', changefreq: 'weekly' },
            { loc: 'https://offszn.lat/legal/ayuda-y-contacto.html', priority: '0.5', changefreq: 'monthly' }
        ];

        // 2. Fetch Public Producers from DB
        const { data: producers } = await db
            .from('users')
            .select('nickname, updated_at')
            .not('nickname', 'is', null)
            .limit(1000);

        // 3. Fetch Active Products from DB
        const { data: products } = await db
            .from('products')
            .select('id, public_slug, product_type, updated_at')
            .neq('status', 'deleted')
            .limit(2000);

        let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
        xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';

        // Add Static Pages
        for (const page of staticPages) {
            xml += '  <url>\n';
            xml += `    <loc>${page.loc}</loc>\n`;
            xml += `    <lastmod>${today}</lastmod>\n`;
            xml += `    <changefreq>${page.changefreq}</changefreq>\n`;
            xml += `    <priority>${page.priority}</priority>\n`;
            xml += '  </url>\n';
        }

        // Add Producers (@username)
        if (producers && producers.length > 0) {
            for (const prod of producers) {
                if (!prod.nickname || prod.nickname.includes('/') || prod.nickname.includes(' ')) continue;
                const lastmod = prod.updated_at ? prod.updated_at.split('T')[0] : today;
                xml += '  <url>\n';
                xml += `    <loc>https://offszn.lat/@${encodeURIComponent(prod.nickname)}</loc>\n`;
                xml += `    <lastmod>${lastmod}</lastmod>\n`;
                xml += '    <changefreq>daily</changefreq>\n';
                xml += '    <priority>0.8</priority>\n';
                xml += '  </url>\n';
            }
        }

        // Add Products (/p/code or /beat/slug)
        if (products && products.length > 0) {
            for (const item of products) {
                const code = serverEncodeId(item.id);
                let loc = `https://offszn.lat/p/${code}`;
                if (item.public_slug) {
                    const type = (item.product_type || 'beat').toLowerCase();
                    let prefix = 'beat';
                    if (type.includes('drumkit')) prefix = 'drumkit';
                    else if (type.includes('loopkit')) prefix = 'loopkit';
                    else if (type.includes('kit')) prefix = 'kit';
                    else if (type.includes('preset') || type.includes('voces')) prefix = 'preset';
                    else if (type.includes('sample')) prefix = 'sample';
                    else if (type.includes('instrumento')) prefix = 'instrumento';
                    else if (type.includes('plugin')) prefix = 'plugin';
                    else if (type.includes('plantilla')) prefix = 'plantilla';
                    loc = `https://offszn.lat/${prefix}/${item.public_slug}`;
                }
                const lastmod = item.updated_at ? item.updated_at.split('T')[0] : today;
                xml += '  <url>\n';
                xml += `    <loc>${loc}</loc>\n`;
                xml += `    <lastmod>${lastmod}</lastmod>\n`;
                xml += '    <changefreq>weekly</changefreq>\n';
                xml += '    <priority>0.8</priority>\n';
                xml += '  </url>\n';
            }
        }

        xml += '</urlset>';

        sitemapCache = xml;
        sitemapCacheTime = now;

        res.setHeader('Content-Type', 'application/xml');
        return res.send(xml);
    } catch (err) {
        console.error('[Sitemap Generator] Error:', err.message);
        // Fallback to static sitemap if DB error
        const staticSitemap = path.join(rootPath, 'sitemap.xml');
        if (fs.existsSync(staticSitemap)) {
            res.setHeader('Content-Type', 'application/xml');
            return res.sendFile(staticSitemap);
        }
        res.status(500).send('Error generating sitemap');
    }
});

// --- 3.3.8 OG IMAGE PROXY (Lightweight redirect for social media bots) ---
app.get('/api/og-image/:productId', async (req, res) => {
    try {
        const { supabase: db } = await import('./infrastructure/database/connection.js');
        const { getPresignedDownloadUrl } = await import('./infrastructure/services/r2-storage.service.js');

        const productId = parseInt(req.params.productId, 10);
        if (isNaN(productId)) return res.status(400).send('Invalid product ID');

        const { data: product } = await db.from('products').select('image_url, storage_version').eq('id', productId).maybeSingle();
        if (!product?.image_url) return res.redirect('https://offszn.lat/images/LOGO%20OFFSZN.webp');

        let imageUrl = product.image_url;
        const version = product.storage_version || 'v2';

        if (imageUrl.startsWith('http')) {
            if (imageUrl.includes('r2.cloudflarestorage.com')) {
                // Private R2 URL — extract key and sign it
                try {
                    const urlObj = new URL(imageUrl);
                    const key = urlObj.pathname.startsWith('/') ? urlObj.pathname.substring(1) : urlObj.pathname;
                    const signedUrl = await getPresignedDownloadUrl(key, 600, version);
                    if (signedUrl) return res.redirect(signedUrl);
                } catch (e) { }
            }
            // Already a public URL (ImageKit, etc.)
            return res.redirect(imageUrl);
        }

        // Relative path
        if (version === 'supabase') {
            return res.redirect(`https://qtjpvztpgfymjhhpoouq.supabase.co/storage/v1/object/public/products/${imageUrl}`);
        }

        // R2 v1/v2 — sign it
        const signedUrl = await getPresignedDownloadUrl(imageUrl, 600, version);
        if (signedUrl) return res.redirect(signedUrl);

        // Last fallback — try Supabase public
        return res.redirect(`https://qtjpvztpgfymjhhpoouq.supabase.co/storage/v1/object/public/products/${imageUrl}`);
    } catch (err) {
        console.error('[OG Image Proxy] Error:', err.message);
        return res.redirect('https://offszn.lat/images/LOGO%20OFFSZN.webp');
    }
});

// Un preset de la tienda de Willie con la misma forma que usa la página nueva de preset (solo datos públicos).
function storePresetAsPage(p) {
    return {
        id: p.id, name: `Preset de ${p.artist || p.title}`, public_slug: p.slug, price_basic: p.price?.base ?? 0, is_free: false,
        image_url: p.media?.cover || null, audio_before_url: p.media?.audioBefore || null, audio_after_url: p.media?.audioAfter || null,
        storage_version: null, r2_version: null, tags: [], description: p.description || '', product_type: 'preset', sales_count: null,
        store: true, users: { nickname: 'Willie Inspired' }
    };
}

// --- 3.4 PRODUCT SHORTCUT ROUTES (SEO Friendly with Dynamic OG Tags & Clean Canonicals) ---
async function serveProductPage(req, res, next) {
    const { slug, code } = req.params;
    const productPagePath = path.join(rootPath, 'producto.html');
    if (!fs.existsSync(productPagePath)) return next();

    try {
        const { supabase: db } = await import('./infrastructure/database/connection.js');
        let productId = null;
        let productSlug = slug;

        // /willieinspired/presets/<artista>: página nueva de preset de la tienda de Willie. El marketplace sigue en /preset/<slug>.
        const isPresetsRoute = /^\/@?willieinspired\/presets\//.test(req.path);

        // 1. Resolve ID or Slug
        if (code) {
            productId = serverDecodeId(code);
        } else if (isPresetsRoute) {
            productSlug = slug.toLowerCase();
        } else if (slug) {
            const parts = slug.split('-');
            const potentialCode = parts.pop();
            productId = serverDecodeId(potentialCode);
            if (!productId) productSlug = slug; // Fallback to manual slug
        }

        // Presets retirados del catálogo (sin archivo): a la colección, no a una ficha de compra.
        if (isPresetsRoute && getStoreProductBySlug('presets', productSlug, 'artistas')?.status === 'hidden') {
            return res.redirect(302, '/willieinspired/presets');
        }

        // 2. Fetch Product Data
        // /presets/<artista>: presets de la tienda de Willie (catálogo propio, compra por /willieinspired/checkout).
        const storeP = isPresetsRoute ? getStoreProductBySlug('presets', productSlug, 'artistas') : null;
        let product = storeP ? storePresetAsPage(storeP) : null;
        if (product && !(product.image_url && product.audio_before_url && product.audio_after_url)) {
            // La tienda aún no tiene portada o audio de este preset: se completa con el del marketplace (mismo nombre), sin tocar nada más.
            const { data: mk } = await db.from('products').select('image_url, audio_before_url, audio_after_url, storage_version, r2_version, tags')
                .neq('status', 'deleted').in('public_slug', [productSlug, `preset-de-${productSlug}`]).limit(1).maybeSingle();
            if (mk) for (const k of ['image_url', 'audio_before_url', 'audio_after_url', 'storage_version', 'r2_version', 'tags']) if (!product[k] || (Array.isArray(product[k]) && !product[k].length)) product[k] = mk[k] ?? product[k];
        }
        let query = db.from('products').select('*, users!products_producer_id_fkey(nickname, avatar_url)').neq('status', 'deleted');
        if (productId) {
            query = query.eq('id', productId);
        } else {
            query = query.eq('public_slug', productSlug);
        }

        if (!product) ({ data: product } = await query.maybeSingle());
        // En /presets el nombre corto vale: "remers" busca "remers" y, si no existe, "preset-de-remers".
        if (isPresetsRoute && !product && !productSlug.startsWith('preset-de-')) {
            ({ data: product } = await db.from('products').select('*, users!products_producer_id_fkey(nickname, avatar_url)').neq('status', 'deleted').eq('public_slug', `preset-de-${productSlug}`).maybeSingle());
        }

        // 3. Return real 404 if product does not exist (Prevents Soft 404s in GSC)
        if (!product || (isPresetsRoute && String(product.product_type || '').toLowerCase() !== 'preset')) {
            return res.status(404).sendFile(path.join(rootPath, '404.html'));
        }

        // Diseño nuevo de preset (vista previa): solo con ?v=2 y solo para presets. Sin eso, todo sigue igual que antes.
        const presetV2Path = path.join(rootPath, 'preset.html');
        const useV2 = (isPresetsRoute || req.query.v === '2') && String(product.product_type || '').toLowerCase() === 'preset' && fs.existsSync(presetV2Path);
        let html = fs.readFileSync(useV2 ? presetV2Path : productPagePath, 'utf8');
        if (useV2) {
            // Solo campos públicos: nunca los archivos de descarga.
            const pub = ['id', 'name', 'public_slug', 'price_basic', 'is_free', 'image_url', 'audio_before_url', 'audio_after_url', 'storage_version', 'r2_version', 'tags', 'description', 'product_type', 'sales_count', 'store']
                .reduce((o, k) => { o[k] = product[k] ?? null; return o; }, {});
            const json = JSON.stringify(pub).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');
            html = html.replace('__PRESET_JSON__', () => json);
        }

        const producerName = product.users?.nickname || 'Productor';
        const title = `${product.name} - ${producerName} | OFFSZN`;
        const price = product.is_free ? 'GRATIS' : `$${product.price_basic || '0.00'}`;
        const description = product.description
            ? product.description.substring(0, 300) + '...'
            : `Descarga "${product.name}" por ${producerName}. ${price} en OFFSZN.lat`;

        const SUPABASE_PUBLIC_STORAGE = 'https://qtjpvztpgfymjhhpoouq.supabase.co/storage/v1/object/public/products';
        let image = product.image_url || 'https://offszn.lat/images/LOGO%20OFFSZN.webp';
        const version = product.storage_version || 'v2';

        if (product.store && image.startsWith('/')) {
            image = `https://offszn.lat${image}`;
        } else if (image.startsWith('http')) {
            if (image.includes('r2.cloudflarestorage.com')) {
                try {
                    const urlObj = new URL(image);
                    let key = urlObj.pathname.startsWith('/') ? urlObj.pathname.substring(1) : urlObj.pathname;
                    if (version === 'v2') {
                        image = `https://offszn.lat/api/r2-public/${key}`;
                    } else {
                        image = `${SUPABASE_PUBLIC_STORAGE}/${key}`;
                    }
                } catch (e) {
                    image = `https://offszn.lat/api/r2-public/${image}`;
                }
            }
        } else {
            if (version === 'v2') {
                image = `https://offszn.lat/api/r2-public/${image}`;
            } else {
                image = `${SUPABASE_PUBLIC_STORAGE}/${image}`;
            }
        }

        const url = `https://offszn.lat${req.originalUrl.split('?')[0]}`;

        const ogTags = `
    <!-- Dynamic Product OG Tags -->
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:image" content="${image}">
    <meta property="og:image:secure_url" content="${image}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:type" content="image/jpeg">
    <meta property="og:url" content="${url}">
    <meta property="og:type" content="product">
    <meta property="og:site_name" content="OFFSZN">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${description}">
    <meta name="twitter:image" content="${image}">
        `;

        const productSchema = {
            "@context": "https://schema.org",
            "@type": "Product",
            "name": product.name,
            "image": image,
            "description": product.description || description,
            "sku": product.id,
            "brand": { "@type": "Brand", "name": "OFFSZN" },
            "offers": {
                "@type": "Offer",
                "url": url,
                "priceCurrency": "USD",
                "price": product.price_basic || 0,
                "availability": "https://schema.org/InStock"
            }
        };
        const schemaTag = `<script type="application/ld+json">${JSON.stringify(productSchema)}</script>`;

        // CRITICAL: Replace static canonical with the product-specific canonical URL
        const canonicalTag = `<link rel="canonical" href="${url}">`;
        if (html.includes('<link rel="canonical"')) {
            html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, canonicalTag);
        } else {
            html = html.replace('<head>', `<head>\n    ${canonicalTag}`);
        }

        html = html.replace('<head>', `<head>\n${ogTags}\n    ${schemaTag}`);
        html = html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`);

        res.send(html);

    } catch (err) {
        console.error("Error serving dynamic product page:", err);
        res.status(404).sendFile(path.join(rootPath, '404.html'));
    }
}
app.get([
    '/beat/:slug', '/kit/:slug', '/drumkit/:slug', '/loopkit/:slug',
    '/preset/:slug', '/plantilla/:slug', '/sample/:slug',
    '/instrumento/:slug', '/plugin/:slug', '/voces/:slug',
    '/p/:code'
], serveProductPage);

// --- 3.4.5 SERVICE SHORTCUT ROUTE (/servicio/:slug) ---
app.get('/servicio/:slug', async (req, res, next) => {
    const { slug } = req.params;
    const servicePagePath = path.join(rootPath, 'servicio.html');
    if (!fs.existsSync(servicePagePath)) return next();

    try {
        const { supabase: db } = await import('./infrastructure/database/connection.js');

        // Extract parts: [title]-[code]-[nickname]
        const segments = slug.split('-').filter(p => p.trim());
        if (segments.length < 2) return res.sendFile(servicePagePath);

        const nickname = segments[segments.length - 1];
        const code = segments[segments.length - 2];
        const targetId = serverDecodeId(code) || code;

        // Fetch user basic data for OG Tags
        const { data: user } = await db
            .from('users')
            .select('id, nickname, avatar_url, socials')
            .eq('nickname', nickname)
            .single();

        let html = fs.readFileSync(servicePagePath, 'utf8');

        if (user) {
            const services = user.socials?.custom_services || [];
            const service = services.find(s => s.id === targetId || s.id === `servicios_offszn_${targetId}`);

            if (service) {
                const title = `${service.title} | ${user.nickname} - OFFSZN`;
                const description = service.description
                    ? service.description.substring(0, 160) + '...'
                    : `Contrata el servicio "${service.title}" de ${user.nickname} en OFFSZN.lat`;

                let image = user.avatar_url || 'https://offszn.lat/images/LOGO%20OFFSZN.webp';
                const url = `https://offszn.lat/servicio/${slug}`;

                const ogTags = `
    <!-- Dynamic Service OG Tags -->
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:image" content="${image}">
    <meta property="og:url" content="${url}">
    <meta property="og:type" content="website">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${description}">
    <meta name="twitter:image" content="${image}">
                `;

                const canonicalTag = `<link rel="canonical" href="${url}">`;
                if (html.includes('<link rel="canonical"')) {
                    html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, canonicalTag);
                } else {
                    html = html.replace('<head>', `<head>\n    ${canonicalTag}`);
                }

                html = html.replace('<head>', `<head>\n${ogTags}`);
                html = html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`);
            }
        }

        res.send(html);

    } catch (err) {
        console.error("Error serving service page:", err);
        res.sendFile(servicePagePath);
    }
});

// --- 3.5 BIOLINK SHORTCUT ROUTE (/b/:username) ---
// Supports both /b/@username and /b/username
app.get([
    '/b/@:username',
    '/b/:username'
], async (req, res, next) => {
    const { username } = req.params;

    // Serve Bio Template with OG Tags injected
    const bioPagePath = path.join(rootPath, 'bio-demo.html');
    if (!fs.existsSync(bioPagePath)) return next();

    try {
        // Fetch user basic data for OG Tags
        const { supabase } = await import('./infrastructure/database/connection.js');
        const { data: user } = await supabase
            .from('users')
            .select('nickname, role, avatar_url, bio')
            .eq('nickname', username)
            .single();

        let html = fs.readFileSync(bioPagePath, 'utf8');

        // Inject OG Tags if user found
        if (user) {
            const title = `${user.nickname} | ${user.role || 'Productor'} - OFFSZN`;
            const description = user.bio || `Escucha los últimos beats y recursos de ${user.nickname} en OFFSZN.`;
            let image = user.avatar_url || 'https://offszn.lat/images/LOGO%20OFFSZN.webp';
            if (image && image.startsWith('http')) {
                // If it's a private R2 URL, redirect to proxy
                if (image.includes('r2.cloudflarestorage.com')) {
                    try {
                        const urlObj = new URL(image);
                        const key = urlObj.pathname.startsWith('/') ? urlObj.pathname.substring(1) : urlObj.pathname;
                        image = `https://offszn.lat/api/r2-public/${key}`;
                    } catch (e) { }
                }
            } else if (image && !image.startsWith('http')) {
                // Relative path, use proxy
                image = `https://offszn.lat/api/r2-public/${image}`;
            }

            const url = `https://offszn.lat/b/${user.nickname}`;

            const ogTags = `
    <!-- Dynamic Open Graph Tags -->
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:image" content="${image}">
    <meta property="og:image:secure_url" content="${image}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:type" content="image/jpeg">
    <meta property="og:url" content="${url}">
    <meta property="og:type" content="profile">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${description}">
    <meta name="twitter:image" content="${image}">
            `;

            const canonicalTag = `<link rel="canonical" href="${url}">`;
            if (html.includes('<link rel="canonical"')) {
                html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, canonicalTag);
            } else {
                html = html.replace('<head>', `<head>\n    ${canonicalTag}`);
            }

            // Insert tags right after <head>
            html = html.replace('<head>', `<head>\n${ogTags}`);
            // Also replace the standard title
            html = html.replace('<title>Link in Bio - OFFSZN</title>', `<title>${title}</title>`);
        }

        res.send(html);

    } catch (err) {
        console.error("Error serving Biolink:", err);
        // Fallback to static version
        res.sendFile(bioPagePath);
    }
});

// --- 3.5.5 PLAYLIST & CUSTOM USER SUB-ROUTES (/@:username/:slug) ---
app.get(['/@:username/:slug', '/:username/:slug'], async (req, res, next) => {
    const { username, slug } = req.params;

    // Fast-fail if this looks like a file or static asset
    if (username.includes('.') || (slug && slug.includes('.'))) return next();

    // Custom product landings for willieinspired
    if (username === 'willieinspired') {
        const customProductPath = path.join(rootPath, 'willieinspired', `${slug}.html`);
        if (fs.existsSync(customProductPath)) {
            return res.sendFile(customProductPath);
        }
    }

    const playlistPagePath = path.join(rootPath, 'playlist.html');
    if (!fs.existsSync(playlistPagePath)) return next();

    // 1. Reserved Words Exclusion (same as profile)
    const reserved = ['api', 'auth', 'dashboard', 'login', 'register', 'admin', 'pages', 'legal', 'studio', 'comunidad', 'cursos',
        'plugins', 'css', 'script', 'scripts', 'libs', 'images', 'components', 'recursos', 'public', 'style', 'fonts',
        'videos', 'ayuda', 'build', 'cuenta', 'store-builder', 'offszn_flow', 'upload', 'previews', 'music-raw-to-defined'];
    if (reserved.includes(username)) return next();

    try {
        const { supabase: db } = await import('./infrastructure/database/connection.js');

        // Fetch user data
        const { data: user } = await db
            .from('users')
            .select('nickname, avatar_url, socials')
            .eq('nickname', username)
            .single();

        if (!user) return next();

        let html = fs.readFileSync(playlistPagePath, 'utf8');

        if (user) {
            const playlists = user.socials?.playlists || [];
            // Try to match by slug field, then by slugified title
            const playlist = playlists.find(p => p.slug === slug) ||
                playlists.find(p => {
                    const autoSlug = p.title.toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/(^-|-$)+/g, '');
                    return autoSlug === slug;
                });

            if (playlist) {
                const title = `${playlist.title} | @${user.nickname} - OFFSZN`;
                const description = `Escucha la playlist "${playlist.title}" de ${user.nickname} en OFFSZN.lat`;
                let image = playlist.cover_url || user.avatar_url || 'https://offszn.lat/images/LOGO%20OFFSZN.webp';
                const url = `https://offszn.lat/@${user.nickname}/${slug}`;

                const ogTags = `
    <!-- Dynamic Playlist OG Tags -->
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:image" content="${image}">
    <meta property="og:url" content="${url}">
    <meta property="og:type" content="music.playlist">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${description}">
    <meta name="twitter:image" content="${image}">
                `;

                const canonicalTag = `<link rel="canonical" href="${url}">`;
                if (html.includes('<link rel="canonical"')) {
                    html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, canonicalTag);
                } else {
                    html = html.replace('<head>', `<head>\n    ${canonicalTag}`);
                }

                html = html.replace('<head>', `<head>\n${ogTags}`);
                html = html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`);
            }
        }

        res.send(html);

    } catch (err) {
        console.error("Error serving playlist page:", err);
        res.sendFile(playlistPagePath);
    }
});

// --- 3.6 PROFILE SHORTCUT ROUTE (/:username) ---
// Supports /@username, /username, and username.offszn.lat
app.get(['/@:username', '/:username', '/'], async (req, res, next) => {
    let username = req.params.username;

    // Handle Subdomain Root
    if (!username && req.isSubdomain) {
        username = req.subdomainUser;
    }

    if (!username) return next();

    // 1. Reserved Words / Known Routes Exclusion
    const reserved = [
        'api', 'auth', 'dashboard', 'login', 'register', 'admin',
        'css', 'script', 'scripts', 'images', 'favicon.ico', '404', 'robots.txt',
        'pages', 'welcome', 'home', 'index', 'health', 'status', 'components',
        'explorar', 'productores', 'feeds', 'reels', 'carrito', 'checkout',
        'transacciones', 'ajustes', 'subir-kit', 'mis-compras', 'notificaciones',
        'preferencias', 'favoritos', 'historial', 'mensajes', 'perfilpro',
        'siguiendo', 'search', 'comunidad', 'cursos', 'legal', 'recursos', 'planes', 'cuenta',
        'plugins', 'libs', 'style', 'fonts', 'videos', 'ayuda', 'build', 'public',
        'store-builder', 'upload', 'previews', 'offszn_flow', 'studio', 'music-raw-to-defined'
    ];
    if (reserved.includes(username)) return next();

    // 2. Ignore file extensions
    const isExplicitProfile = req.path.startsWith('/@');
    if (username.includes('.') && !isExplicitProfile) return next();

    // 3. Ignore real files
    const localPath = path.join(rootPath, username);
    if (fs.existsSync(localPath)) return next();

    try {
        const { supabase: db } = await import('./infrastructure/database/connection.js');
        const { data: user } = await db
            .from('users')
            .select('id, nickname, role, avatar_url, bio, template')
            .eq('nickname', username)
            .single();

        if (!user) {
            return res.status(404).sendFile(path.join(rootPath, '404.html'));
        }

        // --- SPECIAL: WILLIE INSPIRED CUSTOM LANDING ---
        if (username === 'willieinspired') {
            const willieLandingPath = path.join(rootPath, 'willieinspired/index.html');
            if (fs.existsSync(willieLandingPath)) {
                return res.sendFile(willieLandingPath);
            }
        }

        // --- TEMPLATE SELECTION ---
        let templateFile = 'perfil-publico.html';
        if (user.template === 'premium') {
            templateFile = 'perfil-deploy.html';
        } else if (user.template === 'editor_tienda') {
            templateFile = 'plantilla-editor-tienda.html';
        }

        const profilePagePath = path.join(rootPath, templateFile);
        if (!fs.existsSync(profilePagePath)) {
            // Fallback if premium template not found
            return res.sendFile(path.join(rootPath, 'perfil-publico.html'));
        }

        let html = fs.readFileSync(profilePagePath, 'utf8');

        // --- OG TAGS & INJECTION ---
        const title = `${user.nickname} | ${user.role || 'Productor'} - OFFSZN`;
        const description = user.bio
            ? user.bio.substring(0, 160) + '...'
            : `Escucha los últimos beats y recursos de ${user.nickname} en OFFSZN.lat`;

        let image = user.avatar_url || 'https://offszn.lat/images/LOGO%20OFFSZN.webp';
        if (image && image.startsWith('http')) {
            if (image.includes('r2.cloudflarestorage.com')) {
                try {
                    const urlObj = new URL(image);
                    const key = urlObj.pathname.startsWith('/') ? urlObj.pathname.substring(1) : urlObj.pathname;
                    image = `https://offszn.lat/api/r2-public/${key}`;
                } catch (e) { }
            }
        } else if (image && !image.startsWith('http')) {
            image = `https://offszn.lat/api/r2-public/${image}`;
        }

        const url = req.isSubdomain ? `https://${user.nickname}.offszn.lat` : `https://offszn.lat/@${user.nickname}`;

        const ogTags = `
    <!-- Dynamic Profile OG Tags -->
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:image" content="${image}">
    <meta property="og:image:secure_url" content="${image}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:type" content="image/jpeg">
    <meta property="og:url" content="${url}">
    <meta property="og:type" content="profile">
    <meta property="og:site_name" content="OFFSZN">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${description}">
    <meta name="twitter:image" content="${image}">
        `;

        const personSchema = {
            "@context": "https://schema.org",
            "@type": "Person",
            "name": user.nickname,
            "url": url,
            "image": image,
            "description": user.bio || description,
            "jobTitle": user.role || "Productor Musical"
        };
        const schemaTag = `<script type="application/ld+json">${JSON.stringify(personSchema)}</script>`;

        // CRITICAL: Replace static canonical with the creator's specific canonical URL
        const canonicalTag = `<link rel="canonical" href="${url}">`;
        if (html.includes('<link rel="canonical"')) {
            html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, canonicalTag);
        } else {
            html = html.replace('<head>', `<head>\n    ${canonicalTag}`);
        }

        // Helper to escape user inputs in HTML templates
        const escapeHtml = (str) => String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

        // Specific Premium Template Placeholders
        if (user.template === 'premium') {
            html = html.replace('</head>', `
                <script>
                    window.OFFSZN_PROFILE_USER = "${escapeHtml(user.nickname)}";
                    window.OFFSZN_USER_ID = "${user.id}";
                </script>
            </head>`);
        } else if (user.template === 'editor_tienda') {
            html = html.replace(/{{USER_NICKNAME}}/g, escapeHtml(user.nickname));
            html = html.replace(/{{USER_NAME_HERO}}/g, escapeHtml(user.nickname).toUpperCase());
            html = html.replace(/{{USER_BIO}}/g, escapeHtml(user.bio || 'Productor Musical'));
            html = html.replace('</head>', `
                <script>window.OFFSZN_USER_ID = "${user.id}";</script>
                <script src="/components/offszn_perfiles_profesionales/loader.js?v=22"></script>
            </head>`);
        }

        html = html.replace('<head>', `<head>\n${ogTags}\n    ${schemaTag}`);
        html = html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`);

        res.send(html);

    } catch (err) {
        console.error("Error serving Profile:", err);
        res.status(404).sendFile(path.join(rootPath, '404.html'));
    }
});

// --- 5. 404 HANDLER (MUST BE LAST) ---
app.use((req, res, next) => {
    // Si llegamos aquí, no se encontró ninguna ruta anterior ni archivo estático
    if (req.path.startsWith('/api')) {
        return res.status(404).json({ error: 'Endpoint Not Found' });
    }

    // Do NOT return HTML for missing CSS/JS/images to prevent browser strict MIME errors
    if (req.path.startsWith('/css/') || req.path.endsWith('.css')) {
        return res.status(404).type('text/css').send('/* 404 Not Found */');
    }
    if (req.path.startsWith('/script/') || req.path.endsWith('.js') || req.path.endsWith('.mjs')) {
        return res.status(404).type('application/javascript').send('/* 404 Not Found */');
    }
    if (req.path.match(/\.(png|jpg|jpeg|gif|webp|svg|ico)$/i)) {
        return res.status(404).type('text/plain').send('Image Not Found');
    }

    // Servir 404.html con status 404 real y cache en Edge para que los bots no despierten a Lambda
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=86400');
    res.status(404).sendFile(path.join(rootPath, '404.html'));
});

// --- 6. GLOBAL ERROR HANDLER ---
// Captura cualquier error asíncrono o síncrono no controlado (Fase 4 Seguridad)
app.use((err, req, res, next) => {
    console.error(`[Server Error] en ${req.method} ${req.url}:`, err.message);

    // Evitar romper la app si las cabeceras ya se eviaron
    if (res.headersSent) {
        return next(err);
    }

    const status = err.status || err.statusCode || 500;

    // Mensaje amigable para errores de tamaño (413 Payload Too Large)
    if (err.type === 'entity.too.large' || status === 413) {
        return res.status(413).json({
            error: 'El archivo es demasiado grande. Intenta con una imagen más pequeña (máx. 30MB).'
        });
    }

    res.status(status).json({
        error: "Ocurrió un error interno en el servidor. Por favor intenta de nuevo más tarde."
    });
});

// Chequeo de BD
// Export Express app for Vercel Serverless Function & local servers
export default app;

if (!process.env.VERCEL) {
    app.listen(PORT, () => {
        console.log(`🚀 Servidor corriendo en el puerto ${PORT}`);
        console.log(`🌐 Accede a tu web en: http://localhost:${PORT}`);
        console.log(`TIME: ${new Date().toISOString()}`);

        // --- START AUTOMATED TASKS ---
        runSubscriptionScavenger();
        setInterval(runSubscriptionScavenger, 12 * 60 * 60 * 1000);
    });
}
