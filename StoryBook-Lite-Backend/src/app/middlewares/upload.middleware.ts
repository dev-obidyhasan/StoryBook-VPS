import multer, { FileFilterCallback } from 'multer';
import { Request, Response, NextFunction } from 'express';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import httpStatus from 'http-status';
import { ALLOWED_IMAGE_MIMES, MAGIC_BYTES } from '../constants';
import config from '../config';
import logger from '../../utils/logger';

// ─── Multer memory storage ─────────────────────────────────────────
// Files are held in memory as Buffer — we handle saving ourselves
// via StorageService after validation.
const storage = multer.memoryStorage();

// ─── MIME type filter ─────────────────────────────────────────────
const fileFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: FileFilterCallback,
): void => {
  if (!ALLOWED_IMAGE_MIMES.includes(file.mimetype as (typeof ALLOWED_IMAGE_MIMES)[number])) {
    cb(
      new multer.MulterError(
        'LIMIT_UNEXPECTED_FILE',
        `Invalid file type: ${file.mimetype}. Only JPEG and PNG are allowed.`,
      ),
    );
    return;
  }
  cb(null, true);
};

// ─── Multer instance ──────────────────────────────────────────────
export const multerUpload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: config.max_upload_size_mb * 1024 * 1024, // bytes
    files: 1,
  },
});

// ─── Magic bytes validation ────────────────────────────────────────
const validateMagicBytes = (buffer: Buffer, mimeType: string): boolean => {
  if (mimeType === 'image/jpeg') {
    return (
      buffer[0] === MAGIC_BYTES.JPEG[0] &&
      buffer[1] === MAGIC_BYTES.JPEG[1] &&
      buffer[2] === MAGIC_BYTES.JPEG[2]
    );
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === MAGIC_BYTES.PNG[0] &&
      buffer[1] === MAGIC_BYTES.PNG[1] &&
      buffer[2] === MAGIC_BYTES.PNG[2] &&
      buffer[3] === MAGIC_BYTES.PNG[3]
    );
  }
  return false;
};

// ─── Post-upload validation middleware ────────────────────────────
// Runs after multer — validates magic bytes + min resolution via sharp
export const validateUploadedPhoto = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const file = req.file;

  if (!file) {
    res.status(httpStatus.BAD_REQUEST).json({
      success: false,
      error: {
        code: 'PHOTO_VALIDATION_FAILED',
        message: 'No photo file uploaded. A child photo is required.',
        timestamp: new Date().toISOString(),
      },
    });
    return;
  }

  // ─── Magic bytes check (real MIME, not just extension) ──────────
  if (!validateMagicBytes(file.buffer, file.mimetype)) {
    res.status(httpStatus.BAD_REQUEST).json({
      success: false,
      error: {
        code: 'PHOTO_VALIDATION_FAILED',
        message:
          'File content does not match its declared type. Only genuine JPEG and PNG files are accepted.',
        timestamp: new Date().toISOString(),
      },
    });
    return;
  }

  // ─── Resolution check via Sharp ──────────────────────────────────
  try {
    const metadata = await sharp(file.buffer).metadata();
    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;

    if (width < config.min_image_width || height < config.min_image_height) {
      res.status(httpStatus.BAD_REQUEST).json({
        success: false,
        error: {
          code: 'PHOTO_VALIDATION_FAILED',
          message: `Photo resolution too low. Minimum required: ${config.min_image_width}×${config.min_image_height}px. Uploaded: ${width}×${height}px.`,
          details: { width, height, minWidth: config.min_image_width, minHeight: config.min_image_height },
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // ─── Attach sanitised metadata to req.file ──────────────────
    // UUID filename, stripped of original name for security
    const ext = file.mimetype === 'image/jpeg' ? '.jpg' : '.png';
    file.originalname = `${uuidv4()}${ext}`;

    logger.debug('Photo upload validated successfully.', {
      service: 'upload-middleware',
      event: 'PHOTO_VALIDATED',
      mimeType: file.mimetype,
      width,
      height,
      sizeBytes: file.size,
    });

    next();
  } catch (err) {
    logger.error('Sharp image processing error during upload validation.', {
      service: 'upload-middleware',
      event: 'PHOTO_VALIDATION_ERROR',
      error: err,
    });
    res.status(httpStatus.BAD_REQUEST).json({
      success: false,
      error: {
        code: 'PHOTO_VALIDATION_FAILED',
        message: 'Could not process the uploaded image. Ensure it is a valid JPEG or PNG file.',
        timestamp: new Date().toISOString(),
      },
    });
  }
};

// ─── Multer error handler ─────────────────────────────────────────
export const handleMulterError = (
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (err instanceof multer.MulterError) {
    const messages: Record<string, string> = {
      LIMIT_FILE_SIZE: `File too large. Maximum allowed size is ${config.max_upload_size_mb}MB.`,
      LIMIT_FILE_COUNT: 'Too many files. Only one photo is allowed per order.',
      LIMIT_UNEXPECTED_FILE: err.message || 'Unexpected file field.',
    };

    res.status(httpStatus.BAD_REQUEST).json({
      success: false,
      error: {
        code: 'PHOTO_VALIDATION_FAILED',
        message: messages[err.code] || `Upload error: ${err.message}`,
        timestamp: new Date().toISOString(),
      },
    });
    return;
  }
  next(err);
};

// ─── Composed upload middleware stack ─────────────────────────────
// Usage in routes:
//   router.post('/orders', ...photoUploadMiddleware, OrderController.create)
export const photoUploadMiddleware = [
  multerUpload.single('photo'),
  handleMulterError,
  validateUploadedPhoto,
];
