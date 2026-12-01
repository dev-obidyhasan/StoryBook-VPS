import { Request, Response } from 'express';
import httpStatus from 'http-status';
import { AuthService } from './auth.service';
import catchAsync from '../../shared/catchAsync';
import sendResponse from '../../shared/sendResponse';
import { AuthenticatedRequest } from '../../types';
import config from '../../config';

// ─── Cookie config ────────────────────────────────────────────────
// In production, frontend and backend are on different Vercel domains (cross-site).
// SameSite=None + Secure is required for cookies to be sent on cross-site requests.
// In development, SameSite=Lax works fine since both run on localhost (same-origin).
const isProduction = config.node_env === 'production';
const REFRESH_TOKEN_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProduction,
  sameSite: (isProduction ? 'none' : 'lax') as 'none' | 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in ms
  path: '/',
};

// ─── POST /api/v1/auth/login ──────────────────────────────────────
const login = catchAsync(async (req: Request, res: Response) => {
  const { email, password } = req.body;
  const ipAddress = req.ip || req.socket.remoteAddress;

  const result = await AuthService.login(email, password, ipAddress);

  // Set refresh token as HTTP-only cookie
  res.cookie('refreshToken', result.refreshToken, REFRESH_TOKEN_COOKIE_OPTIONS);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Login successful.',
    data: {
      accessToken: result.accessToken,
      user: result.user,
    },
  });
});

// ─── POST /api/v1/auth/refresh ────────────────────────────────────
const refreshToken = catchAsync(async (req: Request, res: Response) => {
  const { refreshToken: token } = req.cookies as { refreshToken?: string };

  if (!token) {
    res.status(httpStatus.UNAUTHORIZED).json({
      success: false,
      error: {
        code: 'INVALID_TOKEN',
        message: 'Refresh token is missing.',
        timestamp: new Date().toISOString(),
      },
    });
    return;
  }

  const result = await AuthService.refreshToken(token);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Access token refreshed successfully.',
    data: {
      accessToken: result.accessToken,
    },
  });
});

// ─── POST /api/v1/auth/logout ─────────────────────────────────────
const logout = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.userId;
  const { refreshToken: token } = req.cookies as { refreshToken?: string };
  const ipAddress = req.ip || req.socket.remoteAddress;
  // Pass access token for blacklisting (SRD §24.1)
  const accessToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.split(' ')[1]
    : undefined;

  await AuthService.logout(userId, token ?? '', accessToken, ipAddress);

  // Clear the cookie
  res.clearCookie('refreshToken', { path: '/' });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Logged out successfully.',
    data: null,
  });
});

// ─── GET /api/v1/auth/me ──────────────────────────────────────────
const getMe = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Current user fetched successfully.',
    data: {
      userId: req.user!.userId,
      email: req.user!.email,
      role: req.user!.role,
    },
  });
});

export const AuthController = {
  login,
  refreshToken,
  logout,
  getMe,
};
