import { Response } from 'express';
import httpStatus from 'http-status';
import { PDFService } from './pdf.service';
import catchAsync from '../../shared/catchAsync';
import { AuthenticatedRequest } from '../../types';
import { AppError, ErrorCode } from '../../../utils/errors';
import { prisma } from '../../shared/prisma';
import { toPrismaJsonValue } from '../../../utils/prisma-json';
import { AUDIT_ACTION } from '../../constants';
import logger from '../../../utils/logger';

const generatePDF = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const { id: templateId } = req.params;
  const files = req.files as Express.Multer.File[];

  if (!files || files.length === 0) {
    throw new AppError(httpStatus.BAD_REQUEST, 'No images uploaded.', ErrorCode.VALIDATION_ERROR);
  }

  // Sort files by fieldname to ensure they match page order.
  // Assuming frontend sends fields like `image_1`, `image_2`, etc.
  files.sort((a, b) => {
    const numA = parseInt(a.fieldname.split('_')[1] || '0', 10);
    const numB = parseInt(b.fieldname.split('_')[1] || '0', 10);
    return numA - numB;
  });

  const pdfBuffer = await PDFService.generateInstantPDF(templateId, files);

  // Audit log
  if (req.user) {
    try {
      await prisma.auditLog.create({
        data: {
          userId: req.user.userId,
          action: AUDIT_ACTION.PDF_GENERATED,
          entityType: 'BookTemplate',
          entityId: templateId,
          metadata: toPrismaJsonValue({ pageCount: files.length }),
        },
      });
    } catch (err) {
      logger.error('Failed to write audit log for PDF generation.', { error: err });
    }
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
      fileName: `storybook_${templateId}.pdf`,
      mimeType: 'application/pdf',
      base64: pdfBuffer.toString('base64'),
    },
  });
});

export const PDFController = {
  generatePDF,
};
