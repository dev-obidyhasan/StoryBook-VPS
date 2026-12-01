// ─── User Roles ───────────────────────────────────────────────────
export const USER_ROLE = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  PRODUCTION_ADMIN: 'PRODUCTION_ADMIN',
  VIEWER: 'VIEWER',
} as const;

// ─── Pagination Defaults ──────────────────────────────────────────
export const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 10,
  MAX_LIMIT: 100,
} as const;

// ─── File Allowed MIME Types ──────────────────────────────────────
export const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png'] as const;

// ─── Magic Bytes for MIME validation ─────────────────────────────
export const MAGIC_BYTES = {
  JPEG: [0xff, 0xd8, 0xff],
  PNG: [0x89, 0x50, 0x4e, 0x47],
} as const;

// ─── Audit Actions ────────────────────────────────────────────────
export const AUDIT_ACTION = {
  // Auth
  USER_LOGIN: 'USER_LOGIN',
  USER_LOGIN_FAILED: 'USER_LOGIN_FAILED',
  USER_LOGOUT: 'USER_LOGOUT',
  // Templates
  TEMPLATE_CREATED: 'TEMPLATE_CREATED',
  TEMPLATE_UPDATED: 'TEMPLATE_UPDATED',
  TEMPLATE_DELETED: 'TEMPLATE_DELETED',
  TEMPLATE_PAGES_UPDATED: 'TEMPLATE_PAGES_UPDATED',
  // Orders
  ORDER_CREATED: 'ORDER_CREATED',
  // PDF
  PDF_GENERATED: 'PDF_GENERATED',
} as const;
