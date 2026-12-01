/**
 * OrderImageStorage
 *
 * Thin facade over TempImageStorage for the order page-image flow.
 *
 * Uploaded order page illustrations are only needed between the upload step
 * and the PDF generation step. They are stored in a LOCAL temp folder (never
 * on Cloudinary) and cleaned up after the PDF is produced.
 *
 * Paths inside the temp root:
 *   orders/{orderId}/page_{pageNumber}.{ext}
 */
import { getTempImageStorage } from './TempImageStorage';
import { createLogger } from '../../utils/logger';

const logger = createLogger('order-image-storage');

/**
 * Save a single page image to the local temp folder.
 * @returns the relative temp path (for logging/debugging only).
 */
export const saveOrderPageImage = async (
  orderId: string,
  pageNumber: number,
  buffer: Buffer,
  mimeType: string,
): Promise<string> => {
  const temp = getTempImageStorage();
  const storedPath = await temp.savePageImage(orderId, pageNumber, buffer, mimeType);
  logger.debug('Order page image saved to temp.', {
    event: 'ORDER_PAGE_IMAGE_SAVED',
    orderId,
    pageNumber,
    storedPath,
  });
  return storedPath;
};

/**
 * Load all page images for an order as Express.Multer.File-like objects.
 * Throws if any page is missing.
 */
export const loadOrderPageImages = async (
  orderId: string,
  totalPages: number,
): Promise<Express.Multer.File[]> => {
  const temp = getTempImageStorage();
  return temp.loadPageImages(orderId, totalPages);
};

/**
 * Delete the entire temp folder for an order.
 * Safe to call multiple times — ignores missing directories.
 */
export const clearOrderPageImages = async (orderId: string): Promise<void> => {
  const temp = getTempImageStorage();
  try {
    await temp.clearOrderImages(orderId);
  } catch (err) {
    logger.warn('Failed to clear order page images.', {
      event: 'ORDER_PAGE_IMAGES_CLEAR_FAILED',
      orderId,
      error: err instanceof Error ? err.message : err,
    });
  }
};
