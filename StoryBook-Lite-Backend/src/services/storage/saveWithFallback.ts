import { getStorageService, getFallbackStorageService } from './index';
import logger from '../../utils/logger';

const FALLBACK_TRIGGERS = [
  'File size too large',
  'Cloudinary',
  'STORAGE_ERROR',
  'upload failed',
];

/**
 * Save a file using the primary storage adapter, falling back to local disk
 * when Cloudinary rejects the upload (e.g. free-tier 10 MB limit on PDFs).
 */
export async function saveWithFallback(
  buffer: Buffer,
  filePath: string,
  mimeType: string,
): Promise<{ storedPath: string; usedFallback: boolean }> {
  const primary = getStorageService();

  try {
    const { storedPath } = await primary.save(buffer, filePath, mimeType);
    return { storedPath, usedFallback: false };
  } catch (primaryErr) {
    const fallback = getFallbackStorageService();
    if (!fallback) throw primaryErr;

    const message = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
    const shouldFallback = FALLBACK_TRIGGERS.some((t) =>
      message.toLowerCase().includes(t.toLowerCase()),
    );

    if (!shouldFallback) throw primaryErr;

    logger.warn('Primary storage failed — saving via local fallback.', {
      service: 'storage-factory',
      event: 'STORAGE_FALLBACK_SAVE',
      filePath,
      mimeType,
      sizeBytes: buffer.length,
      primaryError: message,
    });

    const { storedPath } = await fallback.save(buffer, filePath, mimeType);
    return { storedPath, usedFallback: true };
  }
}
