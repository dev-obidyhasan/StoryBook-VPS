import { UserRole } from '@prisma/client';
import { Request } from 'express';

// ─── Auth Types ───────────────────────────────────────────────────
export interface JwtPayload {
  userId: string;
  email: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  userId: string;
  email: string;
  role: UserRole;
}

// ─── Extend Express Request ───────────────────────────────────────
export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

// ─── Pagination ───────────────────────────────────────────────────
export interface IPaginationOptions {
  page?: number | string;
  limit?: number | string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface IPaginationResult {
  page: number;
  limit: number;
  skip: number;
  sortBy: string;
  sortOrder: string;
}

export interface IMeta {
  page: number;
  limit: number;
  total: number;
}

// ─── API Response ─────────────────────────────────────────────────
export interface ApiResponse<T> {
  success: boolean;
  message: string;
  meta?: IMeta;
  data: T | null;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    timestamp: string;
  };
}

// ─── Storage ──────────────────────────────────────────────────────
export interface StoredFile {
  storedPath: string;
  originalName?: string;
  mimeType: string;
  sizeBytes?: number;
}

// ─── Image Zone / Text Zone ───────────────────────────────────────
export interface ImageZone {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'image';
}

export interface TextZone {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  content: string;
  font?: string;
  size?: number;
  color?: string;
  /** Horizontal alignment within the text-safe area */
  align?: 'left' | 'center' | 'right';
  /** Vertical alignment within the text-safe area */
  valign?: 'top' | 'middle' | 'bottom';
  /** Semi-transparent backdrop for readability (hex) */
  backgroundColor?: string;
  backgroundOpacity?: number;
  /**
   * Optional gradient overlay height (page points). When set, the bottom
   * gradient extends taller than the text zone so the fade reaches further
   * upward, while the text placement (zone.y/height/padding) stays unchanged.
   * The gradient is always anchored to the page bottom.
   */
  gradientHeight?: number;
  /**
   * Fraction (0–1) of the gradient height at which the dark color reaches its
   * full opacity and then holds flat to the bottom. Defaults to 1 (a smooth
   * ease-in fade across the whole height). Set to e.g. 0.75 to reproduce a
   * CSS-style `rgba(0,0,0,0) 0% → rgba(0,0,0,0.95) 75% → rgba(0,0,0,0.95) 100%`
   * gradient where the dark band holds constant below the stop.
   */
  gradientStopFraction?: number;
  /** Inner padding inside the text-safe box (page has zero margin; padding is overlay-only) */
  paddingX?: number;
  paddingY?: number;
  /**
   * Explicit line height / line spacing in PDF points. When set, this overrides
   * the default `fontSize * 1.5` spacing used by the text renderers. Useful for
   * matching a precise typographic spec (e.g. 16pt font with 20pt line spacing).
   */
  lineHeight?: number;
}

export interface TemplatePageZones {
  imageZones: ImageZone[];
  textZones: TextZone[];
}
