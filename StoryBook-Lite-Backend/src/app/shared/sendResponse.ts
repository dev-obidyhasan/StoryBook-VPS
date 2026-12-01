import { Response } from 'express';
import { IMeta } from '../types';

const sendResponse = <T>(
  res: Response,
  jsonData: {
    statusCode: number;
    success: boolean;
    message: string;
    meta?: IMeta;
    data: T | null | undefined;
  },
) => {
  res.status(jsonData.statusCode).json({
    success: jsonData.success,
    message: jsonData.message,
    ...(jsonData.meta && { meta: jsonData.meta }),
    data: jsonData.data ?? null,
  });
};

export default sendResponse;
