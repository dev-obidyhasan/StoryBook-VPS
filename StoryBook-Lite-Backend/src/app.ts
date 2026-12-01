import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import config from './app/config';
import router from './app/routers';
import globalErrorHandler from './app/middlewares/globalErrorHandler';
import notFound from './app/middlewares/notFound';
import { prisma } from './app/shared/prisma';

const app: Application = express();

// Trust only the first reverse proxy hop for client IP-based controls.
app.set('trust proxy', 1);

// ─── Security Headers ─────────────────────────────────────────────
app.use(helmet());

// ─── CORS ─────────────────────────────────────────────────────────
const allowedOrigins = config.frontend_url;

const isAllowedOrigin = (origin: string | undefined): boolean => {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  // Allow Vercel production + preview frontends for this project
  if (/^https:\/\/storybooklite(-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)) return true;
  if (/^https:\/\/storybook-lite-frontend(-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)) return true;
  return false;
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS blocked for origin: ${origin}`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

// Ensure preflight succeeds for all API routes
app.options('*', cors());

// ─── Cookie Parser ────────────────────────────────────────────────
app.use(cookieParser());

// ─── Public Rate Limiter ──────────────────────────────────────────
const publicLimiter = rateLimit({
  windowMs: config.rate_limit_window_ms,
  max: config.rate_limit_max_requests, // 100 req/min for public/unauthenticated
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.ip || 'unknown',
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests. Please try again later.',
      timestamp: new Date().toISOString(),
    },
  },
});

// ─── Authenticated Rate Limiter ───────────────────────────────────
const authenticatedLimiter = rateLimit({
  windowMs: config.rate_limit_window_ms,
  max: 500, // 500 req/min for authenticated users
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.ip || 'unknown',
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests. Please try again later.',
      timestamp: new Date().toISOString(),
    },
  },
});

// Apply public limiter to public-only endpoints
app.use('/api/health', publicLimiter);
app.use('/api/v1/auth', publicLimiter);
app.use('/api/v1/files', publicLimiter);

// Apply authenticated limiter to all authenticated API routes
app.use('/api/v1/templates', authenticatedLimiter);
app.use('/api/v1/pdf', authenticatedLimiter);
app.use('/api/v1/orders', authenticatedLimiter);
app.use('/api/v1/presets', authenticatedLimiter);
app.use('/api/v1/settings', authenticatedLimiter);
app.use('/api/v1/admin', authenticatedLimiter);

// ─── Body Parsers ─────────────────────────────────────────────────
// Limit raised to 100mb to support large multipart image uploads for PDF generation
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// ─── Health Check ─────────────────────────────────────────────────
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Server is running.',
    data: {
      environment: config.node_env,
      uptime: process.uptime().toFixed(2) + 's',
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || '1.0.0',
      storage: config.storage_adapter,
    },
  });
});

app.get('/api/health/ready', async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ success: true, message: 'Ready.' });
  } catch {
    res.status(503).json({ success: false, message: 'Database unavailable.' });
  }
});

// ─── API Routes ───────────────────────────────────────────────────
app.use('/api/v1', router);

// ─── Root ─────────────────────────────────────────────────────────
app.get('/', (_req: Request, res: Response) => {
  res.json({
    message: 'Storybook Lite API',
    health: '/api/health',
    version: '1.0.0',
  });
});

// ─── Global Error Handler ─────────────────────────────────────────
app.use(globalErrorHandler);

// ─── 404 Handler ─────────────────────────────────────────────────
app.use(notFound);

export default app;
