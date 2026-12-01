import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AuthController } from './auth.controller';
import { AuthMiddleware } from '../../middlewares/auth.middleware';
import validateRequest from '../../middlewares/validateRequest';
import { AuthValidation } from './auth.validation';
import config from '../../config';

const router = Router();

// ─── Strict limiter — for login (brute-force protection) ──────────
const loginRateLimiter = rateLimit({
  windowMs: config.rate_limit_window_ms,       // 60 000 ms (1 min)
  max: config.auth_rate_limit_max,             // 20 attempts per minute
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.ip || 'unknown',
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many login attempts. Please try again later.',
      timestamp: new Date().toISOString(),
    },
  },
});

// ─── Lenient limiter — for token refresh (called on every page load) ─
const refreshRateLimiter = rateLimit({
  windowMs: config.rate_limit_window_ms,       // 60 000 ms (1 min)
  max: 200,                                    // 200 refreshes per minute is plenty
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.ip || 'unknown',
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many token refresh requests. Please try again later.',
      timestamp: new Date().toISOString(),
    },
  },
});

// ─── Public Routes ────────────────────────────────────────────────

// POST /api/v1/auth/login
router.post(
  '/login',
  loginRateLimiter,
  validateRequest(AuthValidation.loginSchema),
  AuthController.login,
);

// POST /api/v1/auth/refresh
router.post(
  '/refresh',
  refreshRateLimiter,
  AuthController.refreshToken,
);


// ─── Protected Routes ─────────────────────────────────────────────

// POST /api/v1/auth/logout
router.post(
  '/logout',
  AuthMiddleware.authenticateJWT,
  AuthController.logout,
);

// GET /api/v1/auth/me
router.get(
  '/me',
  AuthMiddleware.authenticateJWT,
  AuthController.getMe,
);

export const AuthRouter = router;
