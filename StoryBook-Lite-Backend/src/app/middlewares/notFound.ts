import httpStatus from 'http-status';
import { NextFunction, Request, Response } from 'express';

const notFound = (_req: Request, res: Response, _next: NextFunction) => {
  res.status(httpStatus.NOT_FOUND).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: 'API route not found.',
      details: {
        path: _req.originalUrl,
        method: _req.method,
      },
      timestamp: new Date().toISOString(),
    },
  });
};

export default notFound;
