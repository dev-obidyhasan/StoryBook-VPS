import jwt, { SignOptions, JwtPayload as JWTBasePayload } from 'jsonwebtoken';
import config from '../app/config';
import { JwtPayload } from '../app/types';
import { UnauthorizedError } from './errors';
import { ErrorCode } from './errors';

// ─── Generate Access Token (24h) ─────────────────────────────────
export const generateAccessToken = (payload: Omit<JwtPayload, 'iat' | 'exp'>): string => {
  const options: SignOptions = {
    expiresIn: config.jwt_expires_in as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, config.jwt_secret, options);
};

// ─── Generate Refresh Token (7d) ─────────────────────────────────
export const generateRefreshToken = (payload: Omit<JwtPayload, 'iat' | 'exp'>): string => {
  const options: SignOptions = {
    expiresIn: config.refresh_token_expires_in as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, config.refresh_token_secret, options);
};

// ─── Verify Access Token ──────────────────────────────────────────
export const verifyAccessToken = (token: string): JwtPayload => {
  try {
    const decoded = jwt.verify(token, config.jwt_secret) as JWTBasePayload & JwtPayload;
    return decoded;
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Access token has expired.', ErrorCode.INVALID_TOKEN);
    }
    if (err instanceof jwt.JsonWebTokenError) {
      throw new UnauthorizedError('Invalid access token.', ErrorCode.INVALID_TOKEN);
    }
    throw new UnauthorizedError('Token verification failed.', ErrorCode.INVALID_TOKEN);
  }
};

// ─── Verify Refresh Token ─────────────────────────────────────────
export const verifyRefreshToken = (token: string): JwtPayload => {
  try {
    const decoded = jwt.verify(
      token,
      config.refresh_token_secret,
    ) as JWTBasePayload & JwtPayload;
    return decoded;
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Refresh token has expired. Please log in again.', ErrorCode.INVALID_TOKEN);
    }
    if (err instanceof jwt.JsonWebTokenError) {
      throw new UnauthorizedError('Invalid refresh token.', ErrorCode.INVALID_TOKEN);
    }
    throw new UnauthorizedError('Refresh token verification failed.', ErrorCode.INVALID_TOKEN);
  }
};

// ─── Decode without verification (for logging/debugging only) ─────
export const decodeToken = (token: string): JwtPayload | null => {
  try {
    return jwt.decode(token) as JwtPayload;
  } catch {
    return null;
  }
};
