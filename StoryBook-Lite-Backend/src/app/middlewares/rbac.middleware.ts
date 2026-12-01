import { NextFunction, Response } from 'express';
import { UserRole } from '@prisma/client';
import httpStatus from 'http-status';
import { AuthenticatedRequest } from '../types';
import { ErrorCode } from '../../utils/errors';

// ─── requireRole factory ──────────────────────────────────────────
// Usage: router.get('/route', authenticateJWT, requireRole('SUPER_ADMIN'))
const requireRole = (...roles: UserRole[]) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(httpStatus.UNAUTHORIZED).json({
        success: false,
        error: {
          code: ErrorCode.UNAUTHORIZED,
          message: 'Authentication required.',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(httpStatus.FORBIDDEN).json({
        success: false,
        error: {
          code: ErrorCode.FORBIDDEN,
          message: `Access denied. Required role(s): ${roles.join(', ')}. Your role: ${req.user.role}`,
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    next();
  };
};

// ─── Shortcut middlewares ─────────────────────────────────────────
const requireSuperAdmin = requireRole(UserRole.SUPER_ADMIN);

const requireAdmin = requireRole(
  UserRole.SUPER_ADMIN,
  UserRole.PRODUCTION_ADMIN,
);

const requireAnyRole = requireRole(
  UserRole.SUPER_ADMIN,
  UserRole.PRODUCTION_ADMIN,
  UserRole.VIEWER,
);

export const RbacMiddleware = {
  requireRole,
  requireSuperAdmin,
  requireAdmin,
  requireAnyRole,
};
