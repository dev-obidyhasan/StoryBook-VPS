import { NextFunction, Response } from 'express';
import httpStatus from 'http-status';
import { verifyAccessToken } from '../../utils/jwt';
import { AuthenticatedRequest } from '../types';
import { ErrorCode } from '../../utils/errors';
import logger from '../../utils/logger';
import { prisma } from '../shared/prisma';

// ─── authenticateJWT ──────────────────────────────────────────────
// Reads Bearer token from Authorization header, verifies it,
// verifies user still exists in DB, then attaches decoded user to req.user
const authenticateJWT = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(httpStatus.UNAUTHORIZED).json({
        success: false,
        error: {
          code: ErrorCode.UNAUTHORIZED,
          message: 'Authorization header missing or malformed. Expected: Bearer <token>',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyAccessToken(token);

    // ─── Verify user still exists in the database ───────────────────
    // Guards against stale JWTs after a DB reset or user deletion.
    // IMPORTANT: We fetch the current `role` from the DB (not the JWT payload)
    // so that a demoted admin loses elevated access immediately rather than
    // waiting for the access token to expire. The JWT role is only a hint.
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, isActive: true, role: true },
    });
    if (!user || !user.isActive) {
      res.status(httpStatus.UNAUTHORIZED).json({
        success: false,
        error: {
          code: ErrorCode.UNAUTHORIZED,
          message: 'Your session is no longer valid. Please log out and log in again.',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    req.user = {
      userId: user.id,
      email: decoded.email,
      role: user.role,
    };

    next();
  } catch (err) {
    const isExpired = err instanceof Error && err.message.includes('expired');

    res.status(httpStatus.UNAUTHORIZED).json({
      success: false,
      error: {
        code: ErrorCode.INVALID_TOKEN,
        message: isExpired
          ? 'Access token has expired. Please refresh your token.'
          : 'Invalid access token.',
        timestamp: new Date().toISOString(),
      },
    });
  }
};

export const AuthMiddleware = { authenticateJWT };
