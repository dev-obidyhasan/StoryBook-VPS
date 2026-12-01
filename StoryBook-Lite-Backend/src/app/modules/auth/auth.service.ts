import bcrypt from 'bcrypt';
import httpStatus from 'http-status';
import { prisma } from '../../shared/prisma';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from '../../../utils/jwt';
import { AUDIT_ACTION } from '../../constants';
import { UnauthorizedError, ErrorCode } from '../../../utils/errors';
import logger from '../../../utils/logger';
import { JwtPayload } from '../../types';
import { toPrismaJsonValue } from '../../../utils/prisma-json';

// ─── Types ────────────────────────────────────────────────────────
export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    role: string;
  };
}

export interface RefreshResult {
  accessToken: string;
}

// ─── Auth Service ─────────────────────────────────────────────────
const login = async (email: string, password: string, ipAddress?: string): Promise<LoginResult> => {
  // 1. Find user by email
  const user = await prisma.user.findUnique({ where: { email } });

  // 2. Handle user not found
  if (!user) {
    await _writeAuditLog(null, AUDIT_ACTION.USER_LOGIN_FAILED, 'User', null, {
      email,
      reason: 'User not found',
      ip: ipAddress,
    });
    throw new UnauthorizedError('Invalid email or password.', ErrorCode.INVALID_CREDENTIALS);
  }

  // 3. Check if user is active
  if (!user.isActive) {
    throw new UnauthorizedError(
      'Your account has been deactivated. Contact an administrator.',
      ErrorCode.USER_INACTIVE,
    );
  }

  // 4. Compare password
  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    await _writeAuditLog(user.id, AUDIT_ACTION.USER_LOGIN_FAILED, 'User', user.id, {
      email,
      reason: 'Invalid password',
      ip: ipAddress,
    });
    throw new UnauthorizedError('Invalid email or password.', ErrorCode.INVALID_CREDENTIALS);
  }

  // 5. Generate tokens
  const tokenPayload: Omit<JwtPayload, 'iat' | 'exp'> = {
    userId: user.id,
    email: user.email,
    role: user.role,
  };
  const accessToken = generateAccessToken(tokenPayload);
  const refreshToken = generateRefreshToken(tokenPayload);

  // 6. Audit log — success
  await _writeAuditLog(user.id, AUDIT_ACTION.USER_LOGIN, 'User', user.id, {
    email,
    ip: ipAddress,
  });

  logger.info('User logged in successfully.', {
    service: 'auth-service',
    event: 'USER_LOGIN',
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
    },
  };
};

// ─── Refresh Token ────────────────────────────────────────────────
const refreshToken = async (token: string): Promise<RefreshResult> => {
  // 1. Verify the refresh token signature
  const decoded = verifyRefreshToken(token);

  // 2. Check user still exists and is active
  const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
  if (!user || !user.isActive) {
    throw new UnauthorizedError('User account not found or deactivated.', ErrorCode.UNAUTHORIZED);
  }

  // 3. Issue new access token
  const tokenPayload: Omit<JwtPayload, 'iat' | 'exp'> = {
    userId: user.id,
    email: user.email,
    role: user.role,
  };
  const newAccessToken = generateAccessToken(tokenPayload);

  logger.info('Access token refreshed.', {
    service: 'auth-service',
    event: 'TOKEN_REFRESHED',
    userId: user.id,
  });

  return { accessToken: newAccessToken };
};

// ─── Logout ───────────────────────────────────────────────────────
const logout = async (
  userId: string,
  refreshToken: string,
  accessToken?: string,
  ipAddress?: string,
): Promise<void> => {
  // Without Redis, logout is primarily client-side token deletion
  await _writeAuditLog(userId, AUDIT_ACTION.USER_LOGOUT, 'User', userId, {
    ip: ipAddress,
  });

  logger.info('User logged out.', {
    service: 'auth-service',
    event: 'USER_LOGOUT',
    userId,
  });
};

// ─── Hash Password ────────────────────────────────────────────────
const hashPassword = async (password: string): Promise<string> => {
  return bcrypt.hash(password, 12);
};

// ─── Private: Write Audit Log ─────────────────────────────────────
const _writeAuditLog = async (
  userId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata?: Record<string, unknown>,
): Promise<void> => {
  try {
    if (!userId) return; // Can't log without a user
    const metadataRecord = metadata ?? {};
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        entityType,
        entityId,
        metadata: toPrismaJsonValue(metadataRecord),
        ipAddress: (metadataRecord.ip as string) ?? null,
      },
    });
  } catch (err) {
    // Audit log failure should never crash the main operation
    logger.error('Failed to write audit log.', {
      service: 'auth-service',
      event: 'AUDIT_LOG_FAILED',
      action,
      error: err,
    });
  }
};

export const AuthService = {
  login,
  refreshToken,
  logout,
  hashPassword,
};
