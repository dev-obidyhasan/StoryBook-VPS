import { Order, Prisma } from '@prisma/client';
import { normalizeEnhancementSettings } from '../../../services/image/ImageEnhancement';
import httpStatus from 'http-status';
import { prisma } from '../../shared/prisma';
import { paginationHelper } from '../../helper/paginationHelper';
import { AppError, NotFoundError, ErrorCode } from '../../../utils/errors';
import { AUDIT_ACTION } from '../../constants';
import { IPaginationOptions } from '../../types';
import logger from '../../../utils/logger';
import {
  loadOrderPageImages,
  saveOrderPageImage,
  clearOrderPageImages,
} from '../../../services/storage/OrderImageStorage';

export interface CreateOrderInput {
  customerName: string;
  templateId: string;
}

export interface OrderEnhancementConfig {
  enabled: boolean;
  mode: 'preset' | 'custom';
  presetId?: string;
  settings: Record<string, number>;
}

const createOrder = async (data: CreateOrderInput, userId: string) => {
  // Check if template exists and is published
  const template = await prisma.bookTemplate.findUnique({
    where: { id: data.templateId },
  });

  if (!template) {
    throw new NotFoundError(
      `Template "${data.templateId}" not found.`,
      ErrorCode.TEMPLATE_NOT_FOUND,
    );
  }

  if (template.status !== 'PUBLISHED') {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Template "${data.templateId}" is not published.`,
      ErrorCode.TEMPLATE_INACTIVE,
    );
  }

  const order = await prisma.order.create({
    data: {
      customerName: data.customerName,
      templateId: data.templateId,
    },
    include: {
      template: {
        include: {
          pages: { orderBy: { pageNumber: 'asc' } },
        },
      },
    },
  });

  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'ORDER_CREATED',
        entityType: 'Order',
        entityId: order.id,
        metadata: { customerName: order.customerName, templateId: order.templateId },
      },
    });
  } catch (err) {
    logger.error('Failed to write audit log.', { service: 'order-service', error: err });
  }

  logger.info('Order created.', { service: 'order-service', orderId: order.id });

  return order;
};

const updateOrderEnhancement = async (
  id: string,
  enhancement: OrderEnhancementConfig | null,
  userId: string,
) => {
  await getOrderById(id);
  const normalized = enhancement
    ? {
        enabled: Boolean(enhancement.enabled),
        mode: enhancement.mode === 'custom' ? 'custom' : 'preset',
        presetId: enhancement.presetId,
        settings: normalizeEnhancementSettings(enhancement.settings),
      }
    : null;
  await prisma.$executeRaw`UPDATE "orders" SET "enhancement" = ${normalized ? JSON.stringify(normalized) : null}::jsonb WHERE "id" = ${id}`;
  const updated = await getOrderById(id);
  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'ORDER_ENHANCEMENT_UPDATED',
        entityType: 'Order',
        entityId: id,
        metadata: normalized as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    logger.warn('Failed to write enhancement audit log.', { orderId: id, error: err });
  }
  return updated;
};

const getOrderById = async (id: string): Promise<any> => {
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      template: {
        include: {
          pages: { orderBy: { pageNumber: 'asc' } },
        },
      },
    },
  });

  if (!order) {
    throw new NotFoundError(`Order with ID "${id}" not found.`, ErrorCode.ORDER_NOT_FOUND);
  }

  let enhancement: unknown = null;
  try {
    const rows = await prisma.$queryRaw<
      Array<{ enhancement: unknown }>
    >`SELECT "enhancement" FROM "orders" WHERE "id" = ${id}`;
    enhancement = rows[0]?.enhancement ?? null;
  } catch (err) {
    // Backward compatibility while an older production database is being migrated.
    logger.debug('Order enhancement column is unavailable; using Original.', {
      orderId: id,
      error: err,
    });
  }
  return { ...order, enhancement };
};

const uploadOrderPageImage = async (
  orderId: string,
  pageNumber: number,
  file: Express.Multer.File,
): Promise<{ pageNumber: number; sizeBytes: number }> => {
  // Page images are stored in a LOCAL temp folder (never on Cloudinary).
  // They are only needed between upload and PDF generation, so no cloud
  // upload is required regardless of the deployment target.
  const order = await getOrderById(orderId);
  const totalPages = order.template.totalPages;

  if (pageNumber < 1 || pageNumber > totalPages) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Page number must be between 1 and ${totalPages}.`,
      ErrorCode.VALIDATION_ERROR,
    );
  }

  if (!file?.buffer?.length) {
    throw new AppError(httpStatus.BAD_REQUEST, 'No image uploaded.', ErrorCode.VALIDATION_ERROR);
  }

  await saveOrderPageImage(orderId, pageNumber, file.buffer, file.mimetype || 'image/jpeg');

  return { pageNumber, sizeBytes: file.buffer.length };
};

const getStoredOrderPageFiles = async (orderId: string): Promise<Express.Multer.File[]> => {
  const order = await getOrderById(orderId);
  return loadOrderPageImages(orderId, order.template.totalPages);
};

/**
 * Remove all temp page images for an order.
 * Called after a PDF has been generated (or on order cancellation) so the
 * local temp folder does not grow unbounded.
 */
const removeOrderPageImages = async (orderId: string): Promise<void> => {
  await clearOrderPageImages(orderId);
};

export const OrderService = {
  createOrder,
  getOrderById,
  updateOrderEnhancement,
  uploadOrderPageImage,
  getStoredOrderPageFiles,
  removeOrderPageImages,
};
