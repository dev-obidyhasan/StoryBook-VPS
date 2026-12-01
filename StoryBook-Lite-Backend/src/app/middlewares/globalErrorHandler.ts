import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import httpStatus from 'http-status';
import config from '../config';
import { AppError } from '../../utils/errors';
import logger from '../../utils/logger';

const globalErrorHandler = (err: unknown, req: Request, res: Response, _next: NextFunction) => {
  let statusCode: number = httpStatus.INTERNAL_SERVER_ERROR;
  let success = false;
  let message = 'Something went wrong!';
  let errorCode = 'INTERNAL_ERROR';
  let errorDetails: unknown = null;

  // ─── Operational AppError ─────────────────────────────────────
  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    errorCode = err.errorCode;
    errorDetails = config.node_env === 'development' ? err.stack : null;
  }

  // ─── Prisma Known Request Errors ─────────────────────────────
  else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case 'P2000':
        message = 'Value too long for a database column.';
        statusCode = httpStatus.BAD_REQUEST;
        break;
      case 'P2001':
        message = 'Record not found.';
        statusCode = httpStatus.NOT_FOUND;
        break;
      case 'P2002':
        message = 'Duplicate key error — unique constraint failed.';
        statusCode = httpStatus.CONFLICT;
        break;
      case 'P2003':
        message = 'Foreign key constraint failed.';
        statusCode = httpStatus.BAD_REQUEST;
        break;
      case 'P2025':
        message = 'Record to update/delete does not exist.';
        statusCode = httpStatus.NOT_FOUND;
        break;
      default:
        message = `Database error (code: ${err.code}).`;
        statusCode = httpStatus.INTERNAL_SERVER_ERROR;
    }
    errorCode = `PRISMA_${err.code}`;
    errorDetails = err.meta;
  }

  // ─── Prisma Validation Errors ────────────────────────────────
  else if (err instanceof Prisma.PrismaClientValidationError) {
    message = 'Validation error in database operation.';
    statusCode = httpStatus.BAD_REQUEST;
    errorCode = 'PRISMA_VALIDATION_ERROR';
    errorDetails = config.node_env === 'development' ? err.message : null;
  }

  // ─── Prisma Initialization Error ─────────────────────────────
  else if (err instanceof Prisma.PrismaClientInitializationError) {
    message = 'Failed to connect to database.';
    statusCode = httpStatus.BAD_GATEWAY;
    errorCode = 'DB_CONNECTION_ERROR';
  }

  // ─── Generic Error ────────────────────────────────────────────
  else if (err instanceof Error) {
    message = err.message || 'An unexpected error occurred.';
    errorDetails = config.node_env === 'development' ? err.stack : null;
  }

  // ─── Log the error ────────────────────────────────────────────
  logger.error(message, {
    errorCode,
    statusCode,
    path: req.originalUrl,
    method: req.method,
    error: err instanceof Error ? err.stack : err,
  });

  // ─── Send response ────────────────────────────────────────────
  res.status(statusCode).json({
    success,
    error: {
      code: errorCode,
      message,
      details: errorDetails,
      timestamp: new Date().toISOString(),
    },
  });
};

export default globalErrorHandler;
