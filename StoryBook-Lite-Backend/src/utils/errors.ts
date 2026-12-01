import httpStatus from 'http-status';

// ─── Error Codes from SRD Section 26.4 ───────────────────────────
export const ErrorCode = {
  // Photo / Upload
  PHOTO_VALIDATION_FAILED: 'PHOTO_VALIDATION_FAILED',
  // Template
  TEMPLATE_NOT_FOUND: 'TEMPLATE_NOT_FOUND',
  TEMPLATE_INACTIVE: 'TEMPLATE_INACTIVE',
  TEMPLATE_INCOMPLETE: 'TEMPLATE_INCOMPLETE',
  // Order
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND',
  ORDER_NOT_CANCELLABLE: 'ORDER_NOT_CANCELLABLE',
  ORDER_NOT_REPROCESSABLE: 'ORDER_NOT_REPROCESSABLE',
  // Illustration
  ILLUSTRATION_NOT_FOUND: 'ILLUSTRATION_NOT_FOUND',
  ILLUSTRATION_GENERATION_FAILED: 'ILLUSTRATION_GENERATION_FAILED',
  ILLUSTRATION_ALREADY_APPROVED: 'ILLUSTRATION_ALREADY_APPROVED',
  // PDF
  PDF_GENERATION_FAILED: 'PDF_GENERATION_FAILED',
  PDF_NOT_READY: 'PDF_NOT_READY',
  PDF_NOT_FOUND: 'PDF_NOT_FOUND',
  PAGES_NOT_ALL_APPROVED: 'PAGES_NOT_ALL_APPROVED',
  // Auth
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  INVALID_TOKEN: 'INVALID_TOKEN',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  USER_INACTIVE: 'USER_INACTIVE',
  // General
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  CONFLICT: 'CONFLICT',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  STORAGE_ERROR: 'STORAGE_ERROR',
  QUEUE_ERROR: 'QUEUE_ERROR',
  NOT_FOUND: 'NOT_FOUND',
} as const;

export type ErrorCodeType = (typeof ErrorCode)[keyof typeof ErrorCode];

// ─── Base App Error ───────────────────────────────────────────────
export class AppError extends Error {
  statusCode: number;
  errorCode: string;
  isOperational: boolean;

  constructor(
    statusCode: number,
    message: string,
    errorCode: string = ErrorCode.INTERNAL_ERROR,
    stack = '',
  ) {
    super(message);
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.isOperational = true;

    if (stack) {
      this.stack = stack;
    } else {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

// ─── Typed Error Subclasses ───────────────────────────────────────

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', errorCode?: string) {
    super(httpStatus.NOT_FOUND, message, errorCode || ErrorCode.NOT_FOUND);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', errorCode?: string) {
    super(httpStatus.BAD_REQUEST, message, errorCode || ErrorCode.VALIDATION_ERROR);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized', errorCode?: string) {
    super(httpStatus.UNAUTHORIZED, message, errorCode || ErrorCode.UNAUTHORIZED);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden', errorCode?: string) {
    super(httpStatus.FORBIDDEN, message, errorCode || ErrorCode.FORBIDDEN);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflict', errorCode?: string) {
    super(httpStatus.CONFLICT, message, errorCode || ErrorCode.CONFLICT);
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', errorCode?: string) {
    super(httpStatus.BAD_REQUEST, message, errorCode || ErrorCode.VALIDATION_ERROR);
  }
}
