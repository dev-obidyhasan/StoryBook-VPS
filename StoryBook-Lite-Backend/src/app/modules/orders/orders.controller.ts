import { Response } from 'express';
import httpStatus from 'http-status';
import { AuthenticatedRequest } from '../../types';
import { OrderService } from './orders.service';
import { PDFService } from '../pdf/pdf.service';
import catchAsync from '../../shared/catchAsync';
import sendResponse from '../../shared/sendResponse';
import { AppError, ErrorCode } from '../../../utils/errors';
import { prisma } from '../../shared/prisma';
import { toPrismaJsonValue } from '../../../utils/prisma-json';
import { AUDIT_ACTION } from '../../constants';
import logger from '../../../utils/logger';

const createOrder = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId ?? 'unknown';
  const result = await OrderService.createOrder(req.body, userId);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: 'Order created successfully.',
    data: result,
  });
});

const getOrderById = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const result = await OrderService.getOrderById(id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Order fetched successfully.',
    data: result,
  });
});

const updateOrderEnhancement = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const result = await OrderService.updateOrderEnhancement(
    req.params.id,
    req.body.enhancement ?? null,
    req.user?.userId ?? 'unknown',
  );
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Print enhancement saved.',
    data: result,
  });
});

const generateOrderPDF = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const uploadedFiles = req.files as Express.Multer.File[] | undefined;

  const order = await OrderService.getOrderById(id);

  let files: Express.Multer.File[];
  let usedStoredTempImages = false;
  if (uploadedFiles && uploadedFiles.length > 0) {
    // Legacy single-request upload (local dev / small payloads)
    files = uploadedFiles;
    files.sort((a, b) => {
      const numA = parseInt(a.fieldname.split('_')[1] || '0', 10);
      const numB = parseInt(b.fieldname.split('_')[1] || '0', 10);
      return numA - numB;
    });
  } else {
    // Production flow: images uploaded page-by-page beforehand into the
    // local temp folder. These are only needed for PDF generation and are
    // cleaned up afterwards.
    usedStoredTempImages = true;
    try {
      files = await OrderService.getStoredOrderPageFiles(id);
    } catch (err) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        err instanceof Error ? err.message : 'No images uploaded.',
        ErrorCode.VALIDATION_ERROR,
      );
    }
  }

  let enhancement: { enabled?: boolean; settings?: Record<string, number> } | undefined;
  const bodyEnhancement = (req.body as { enhancement?: unknown } | undefined)?.enhancement;
  if (bodyEnhancement && typeof bodyEnhancement === 'object') {
    enhancement = bodyEnhancement as { enabled?: boolean; settings?: Record<string, number> };
  } else if (typeof req.query.enhancement === 'string') {
    try {
      enhancement = JSON.parse(req.query.enhancement);
    } catch {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        'Invalid print enhancement configuration.',
        ErrorCode.VALIDATION_ERROR,
      );
    }
  } else {
    enhancement =
      (
        order as unknown as {
          enhancement?: { enabled?: boolean; settings?: Record<string, number> } | null;
        }
      ).enhancement ?? undefined;
  }
  const enhancementApplied = Boolean(enhancement?.enabled && enhancement.settings);
  logger.info('Print enhancement state for PDF generation.', {
    orderId: id,
    enhancementRequested: Boolean(enhancement?.enabled),
    enhancementApplied,
  });
  const pdfBuffer = await PDFService.generateInstantPDF(
    order.templateId,
    files,
    {
      name: order.customerName,
    },
    enhancement?.enabled ? enhancement.settings : undefined,
  );

  // Audit log
  if (req.user) {
    try {
      await prisma.auditLog.create({
        data: {
          userId: req.user.userId,
          action: AUDIT_ACTION.PDF_GENERATED,
          entityType: 'Order',
          entityId: id,
          metadata: toPrismaJsonValue({ pageCount: files.length, templateId: order.templateId }),
        },
      });
    } catch (err) {
      logger.error('Failed to write audit log for PDF generation.', { error: err });
    }
  }

  // The PDF buffer is now fully in memory — the temp page images are no
  // longer needed. Clean them up so the local temp folder stays bounded.
  if (usedStoredTempImages) {
    // Fire-and-forget cleanup; do not block the response on it.
    OrderService.removeOrderPageImages(id).catch((err) => {
      logger.warn('Failed to clean up temp order page images after PDF generation.', {
        orderId: id,
        error: err instanceof Error ? err.message : err,
      });
    });
  }

  // Return the PDF as base64-encoded JSON.
  //
  // We deliberately do NOT send a raw application/pdf response because
  // download-manager browser extensions (e.g. Internet Download Manager)
  // intercept binary PDF responses and return their own 204 with no CORS
  // headers, which the browser then blocks. A JSON response is never
  // intercepted. The frontend decodes the base64 back into a Blob and
  // triggers the download itself.
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(httpStatus.OK).json({
    success: true,
    message: 'PDF generated successfully.',
    data: {
      fileName: `order_${id}.pdf`,
      mimeType: 'application/pdf',
      base64: pdfBuffer.toString('base64'),
      enhancementApplied,
    },
  });
});

const uploadOrderPageImage = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const { id, pageNumber } = req.params;
  const file = req.file;

  if (!file) {
    throw new AppError(httpStatus.BAD_REQUEST, 'No image uploaded.', ErrorCode.VALIDATION_ERROR);
  }

  const pageNum = parseInt(pageNumber, 10);
  if (Number.isNaN(pageNum)) {
    throw new AppError(httpStatus.BAD_REQUEST, 'Invalid page number.', ErrorCode.VALIDATION_ERROR);
  }

  const result = await OrderService.uploadOrderPageImage(id, pageNum, file);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `Page ${result.pageNumber} image uploaded.`,
    data: result,
  });
});

export const OrderController = {
  createOrder,
  getOrderById,
  updateOrderEnhancement,
  generateOrderPDF,
  uploadOrderPageImage,
};
