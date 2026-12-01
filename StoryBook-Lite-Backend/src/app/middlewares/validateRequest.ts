import { NextFunction, Request, Response } from 'express';
import { AnyZodObject, ZodError } from 'zod';
import httpStatus from 'http-status';

const validateRequest = (schema: AnyZodObject) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
        cookies: req.cookies,
      });
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const errors = err.issues.map((issue) => ({
          field: issue.path.slice(1).join('.'),
          message: issue.message,
        }));
        res.status(httpStatus.BAD_REQUEST).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed.',
            details: errors,
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }
      next(err);
    }
  };
};

export default validateRequest;
