/**
 * TempImageStorage
 *
 * Dedicated LOCAL-ONLY storage for order page illustrations.
 *
 * The project's main focus is PDF generation. Uploaded page images are only
 * needed between the upload step and the PDF generation step — there is no
 * reason to push them to Cloudinary (or any cloud CDN). They are written to a
 * local temp folder and deleted once the PDF has been produced.
 *
 * This adapter intentionally does NOT implement the full IStorageService
 * surface (no signed URLs, no cloud upload). It exposes only the small set of
 * operations the order/PDF flow actually needs:
 *   - savePageImage(orderId, pageNumber, buffer, mimeType)
 *   - loadPageImages(orderId, totalPages)
 *   - clearOrderImages(orderId)
 *
 * Paths inside the temp root:
 *   {tempRoot}/orders/{orderId}/page_{pageNumber}.{ext}
 */
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import config from '../../app/config';
import { AppError, ErrorCode } from '../../utils/errors';
import { createLogger } from '../../utils/logger';
import httpStatus from 'http-status';

const logger = createLogger('temp-image-storage');

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
};

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

export class TempImageStorage {
  private readonly tempRoot: string;

  constructor() {
    this.tempRoot = path.resolve(config.temp_storage_path);
    this._ensureDir(this.tempRoot);
    logger.info('TempImageStorage initialized.', {
      service: 'temp-image-storage',
      event: 'TEMP_STORAGE_INIT',
      tempRoot: this.tempRoot,
    });
  }

  // ─── Public API ──────────────────────────────────────────────────

  /**
   * Save a single page image to the local temp folder.
   * @returns the relative path stored (relative to tempRoot).
   */
  async savePageImage(
    orderId: string,
    pageNumber: number,
    buffer: Buffer,
    mimeType: string,
  ): Promise<string> {
    const ext = EXT_BY_MIME[mimeType] ?? 'jpg';
    const relPath = this._pageRelPath(orderId, pageNumber, ext);
    const absPath = this._resolve(relPath);

    try {
      await fsp.mkdir(path.dirname(absPath), { recursive: true });
      await fsp.writeFile(absPath, buffer);

      logger.debug('Temp page image saved.', {
        service: 'temp-image-storage',
        event: 'TEMP_PAGE_IMAGE_SAVED',
        orderId,
        pageNumber,
        relPath,
        sizeBytes: buffer.length,
      });

      return relPath;
    } catch (err) {
      logger.error('Failed to save temp page image.', {
        service: 'temp-image-storage',
        event: 'TEMP_PAGE_IMAGE_SAVE_FAILED',
        orderId,
        pageNumber,
        error: err,
      });
      throw new AppError(
        httpStatus.INTERNAL_SERVER_ERROR,
        `Failed to save temp page image for order ${orderId} page ${pageNumber}.`,
        ErrorCode.STORAGE_ERROR,
      );
    }
  }

  /**
   * Load all page images for an order as Express.Multer.File-like objects.
   * Throws if any page is missing.
   */
  async loadPageImages(orderId: string, totalPages: number): Promise<Express.Multer.File[]> {
    const files: Express.Multer.File[] = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      const found = await this._findPageFile(orderId, pageNumber);

      if (!found) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          `Missing image for page ${pageNumber}. Upload all pages before generating.`,
          ErrorCode.VALIDATION_ERROR,
        );
      }

      const buffer = await fsp.readFile(found.absPath);
      files.push({
        fieldname: `page_${pageNumber}`,
        originalname: `page_${pageNumber}.${found.ext}`,
        encoding: '7bit',
        mimetype: MIME_BY_EXT[found.ext] ?? 'image/jpeg',
        buffer,
        size: buffer.length,
        stream: undefined as unknown as Express.Multer.File['stream'],
        destination: '',
        filename: `page_${pageNumber}.${found.ext}`,
        path: '',
      });
    }

    return files;
  }

  /**
   * Delete the entire temp folder for an order.
   * Safe to call multiple times — ignores missing directories.
   */
  async clearOrderImages(orderId: string): Promise<void> {
    const orderDir = this._resolve(this._orderRelPath(orderId));
    try {
      await fsp.rm(orderDir, { recursive: true, force: true });
      logger.debug('Temp order images cleared.', {
        service: 'temp-image-storage',
        event: 'TEMP_ORDER_IMAGES_CLEARED',
        orderId,
      });
    } catch (err) {
      logger.warn('Failed to clear temp order images.', {
        service: 'temp-image-storage',
        event: 'TEMP_ORDER_IMAGES_CLEAR_FAILED',
        orderId,
        error: err instanceof Error ? err.message : err,
      });
    }
  }

  /**
   * Check whether all required page images exist for an order.
   */
  async hasAllPages(orderId: string, totalPages: number): Promise<boolean> {
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      const found = await this._findPageFile(orderId, pageNumber);
      if (!found) return false;
    }
    return true;
  }

  // ─── Private Helpers ─────────────────────────────────────────────

  private _orderRelPath(orderId: string): string {
    return path.join('orders', orderId);
  }

  private _pageRelPath(orderId: string, pageNumber: number, ext: string): string {
    return path.join(this._orderRelPath(orderId), `page_${pageNumber}.${ext}`);
  }

  private async _findPageFile(
    orderId: string,
    pageNumber: number,
  ): Promise<{ absPath: string; ext: string } | null> {
    const orderDir = this._resolve(this._orderRelPath(orderId));
    const prefix = `page_${pageNumber}.`;
    try {
      const entries = await fsp.readdir(orderDir);
      for (const entry of entries) {
        if (entry.startsWith(prefix)) {
          const ext = entry.slice(prefix.length).toLowerCase();
          return { absPath: path.join(orderDir, entry), ext };
        }
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn('Error reading temp order directory.', {
          service: 'temp-image-storage',
          event: 'TEMP_READ_DIR_FAILED',
          orderId,
          error: err instanceof Error ? err.message : err,
        });
      }
    }
    return null;
  }

  private _resolve(relPath: string): string {
    const resolved = path.resolve(this.tempRoot, relPath);
    // Prevent path traversal outside the temp root
    if (!resolved.startsWith(this.tempRoot)) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        'Invalid temp file path.',
        ErrorCode.STORAGE_ERROR,
      );
    }
    return resolved;
  }

  private _ensureDir(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }
}

// ─── Singleton accessor ────────────────────────────────────────────
let tempImageStorageInstance: TempImageStorage | null = null;

export const getTempImageStorage = (): TempImageStorage => {
  if (!tempImageStorageInstance) {
    tempImageStorageInstance = new TempImageStorage();
  }
  return tempImageStorageInstance;
};
