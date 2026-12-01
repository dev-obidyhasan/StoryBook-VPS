/**
 * CloudinaryAdapter
 *
 * Full implementation for Cloudinary cloud storage
 * Replaces local filesystem storage with cloud-based CDN
 * Credentials configured via CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
 *
 * SRD Section 23: Cloud Storage Integration
 */
import { v2 as cloudinary } from 'cloudinary';
import { IStorageService } from './StorageService';
import config from '../../app/config';
import { AppError, ErrorCode } from '../../utils/errors';
import logger from '../../utils/logger';
import httpStatus from 'http-status';

// ─── Helper: extract a meaningful message from any error shape ────
// Cloudinary SDK often throws plain objects { message, http_code, name }
// rather than real Error instances, so `err instanceof Error` fails.
function _extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null) {
    const obj = err as Record<string, unknown>;
    // Cloudinary SDK error shape
    if (typeof obj.message === 'string') return obj.message as string;
    if (typeof obj.error === 'string') return obj.error as string;
    // HTTP-style errors
    if (typeof obj.http_code === 'number' && typeof obj.name === 'string') {
      return `${obj.name} (HTTP ${obj.http_code})`;
    }
  }
  if (typeof err === 'string') return err;
  return 'Unknown error';
}

export class CloudinaryAdapter implements IStorageService {
  private cloudinary: typeof cloudinary;

  constructor() {
    if (
      !config.cloudinary_cloud_name ||
      !config.cloudinary_api_key ||
      !config.cloudinary_api_secret
    ) {
      throw new AppError(
        httpStatus.INTERNAL_SERVER_ERROR,
        'Cloudinary credentials are not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET.',
        ErrorCode.STORAGE_ERROR,
      );
    }

    // Initialize Cloudinary SDK
    this.cloudinary = cloudinary;
    this.cloudinary.config({
      cloud_name: config.cloudinary_cloud_name,
      api_key: config.cloudinary_api_key,
      api_secret: config.cloudinary_api_secret,
      secure: true,
    });

    logger.info('CloudinaryAdapter initialized successfully', {
      service: 'cloudinary-storage',
      cloudName: config.cloudinary_cloud_name,
    });
  }

  /**
   * Upload a file buffer to Cloudinary
   */
  async save(buffer: Buffer, filePath: string, mimeType: string): Promise<{ storedPath: string }> {
    try {
      // Convert buffer to base64 data URI for upload
      const base64 = buffer.toString('base64');
      const dataUri = `data:${mimeType};base64,${base64}`;

      // Normalize path (Windows backslashes → forward slashes)
      const normalizedPath = this._normalizePath(filePath);

      // Generate public ID from file path
      const publicId = this._generatePublicId(normalizedPath);
      const folder = this._extractFolder(normalizedPath);

      logger.debug('Cloudinary upload request', {
        service: 'cloudinary-storage',
        originalPath: filePath,
        normalizedPath,
        publicId,
        folder,
        mimeType,
        sizeBytes: buffer.length,
      });

      const isPdf = mimeType === 'application/pdf';
      const maxBytes = 10 * 1024 * 1024; // Cloudinary free-tier raw limit

      if (isPdf && buffer.length > maxBytes) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          `File size too large. Got ${buffer.length}. Maximum is ${maxBytes}.`,
          ErrorCode.STORAGE_ERROR,
        );
      }

      // Upload to Cloudinary — PDFs must use resource_type: raw
      const result = await this.cloudinary.uploader.upload(dataUri, {
        public_id: publicId,
        folder: folder || 'storybook',
        resource_type: isPdf ? 'raw' : 'auto',
        overwrite: true,
        secure_urls: true,
      });

      logger.info('File uploaded to Cloudinary', {
        service: 'cloudinary-storage',
        publicId: result.public_id,
        url: result.secure_url,
        size: result.bytes,
      });

      return { storedPath: result.public_id };
    } catch (err) {
      const message = _extractErrorMessage(err);
      logger.error('Cloudinary upload failed', {
        service: 'cloudinary-storage',
        error: message,
        filePath,
        errorType: typeof err,
        errorKeys: typeof err === 'object' && err !== null ? Object.keys(err as object) : [],
      });
      throw new AppError(
        httpStatus.INTERNAL_SERVER_ERROR,
        `Failed to upload file to Cloudinary: ${message}`,
        ErrorCode.STORAGE_ERROR,
      );
    }
  }

  /**
   * Download a file from Cloudinary
   */
  async get(filePath: string): Promise<Buffer> {
    try {
      // Fetch file from Cloudinary URL
      const url = this._buildCloudinaryUrl(filePath);

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      return Buffer.from(arrayBuffer);
    } catch (err) {
      const message = _extractErrorMessage(err);
      logger.error('Cloudinary download failed', {
        service: 'cloudinary-storage',
        error: message,
        filePath,
      });
      throw new AppError(
        httpStatus.NOT_FOUND,
        `Failed to download file from Cloudinary: ${message}`,
        ErrorCode.STORAGE_ERROR,
      );
    }
  }

  /**
   * Delete a file from Cloudinary
   */
  async delete(filePath: string): Promise<void> {
    try {
      const publicId = this._resolvePublicId(filePath);

      const result = await this.cloudinary.uploader.destroy(publicId, {
        resource_type: 'auto',
      });

      if (result.result === 'ok' || result.result === 'not found') {
        logger.info('File deleted from Cloudinary', {
          service: 'cloudinary-storage',
          publicId,
        });
      } else {
        throw new Error(`Delete operation failed: ${result.result}`);
      }
    } catch (err) {
      const message = _extractErrorMessage(err);
      logger.error('Cloudinary delete failed', {
        service: 'cloudinary-storage',
        error: message,
        filePath,
      });
      // Don't throw - file might already be deleted
      logger.warn('Proceeding despite delete error', { filePath });
    }
  }

  /**
   * Generate a signed URL for temporary file access
   */
  async getSignedUrl(filePath: string, expiresInSeconds: number): Promise<string> {
    try {
      const publicId = this._resolvePublicId(filePath);
      const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;

      const isPdf = publicId.toLowerCase().endsWith('.pdf');

      // Assets are uploaded as type "upload" (default) — not "private".
      const signedUrl = this.cloudinary.url(publicId, {
        sign_url: true,
        expires_at: expiresAt,
        secure: true,
        resource_type: isPdf ? 'raw' : 'image',
      });

      logger.debug('Generated Cloudinary signed URL', {
        service: 'cloudinary-storage',
        publicId,
        expiresAt,
      });

      return signedUrl;
    } catch (err) {
      const message = _extractErrorMessage(err);
      logger.error('Failed to generate signed URL', {
        service: 'cloudinary-storage',
        error: message,
        filePath,
      });
      throw new AppError(
        httpStatus.INTERNAL_SERVER_ERROR,
        `Failed to generate signed URL: ${message}`,
        ErrorCode.STORAGE_ERROR,
      );
    }
  }

  /**
   * Check if a file exists in Cloudinary
   */
  async exists(filePath: string): Promise<boolean> {
    try {
      const publicId = this._resolvePublicId(filePath);

      const resource = await this.cloudinary.api.resource(publicId, {
        resource_type: 'auto',
      });

      return !!resource;
    } catch (err: any) {
      if (err.status === 404) {
        return false;
      }
      logger.warn('Error checking file existence in Cloudinary', {
        service: 'cloudinary-storage',
        error: err.message,
        filePath,
      });
      return false;
    }
  }

  /**
   * Delete all files in a directory prefix
   */
  async deleteDirectory(dirPath: string): Promise<void> {
    try {
      const prefix = this._extractFolder(dirPath);
      if (!prefix) {
        logger.warn('Attempted to delete root directory', { dirPath });
        return;
      }

      // List all resources with this prefix
      let resources: any[] = [];
      let nextCursor: string | undefined;

      do {
        const response = await this.cloudinary.api.resources({
          type: 'upload',
          prefix,
          max_results: 500,
          next_cursor: nextCursor,
        });

        resources = resources.concat(response.resources || []);
        nextCursor = response.next_cursor;
      } while (nextCursor);

      // Delete all resources
      const publicIds = resources.map((r: any) => r.public_id);
      if (publicIds.length > 0) {
        await this.cloudinary.api.delete_resources(publicIds);

        logger.info('Directory deleted from Cloudinary', {
          service: 'cloudinary-storage',
          prefix,
          deletedCount: publicIds.length,
        });
      }
    } catch (err) {
      const message = _extractErrorMessage(err);
      logger.error('Failed to delete directory from Cloudinary', {
        service: 'cloudinary-storage',
        error: message,
        dirPath,
      });
      // Don't throw - directory might be empty
      logger.warn('Proceeding despite directory delete error', { dirPath });
    }
  }

  /**
   * Helper: Normalize file path for cross-platform compatibility
   * On Windows, path.join() produces backslash paths (storage\uploads\...)
   * Cloudinary requires forward-slash paths for folders and public IDs.
   */
  private _normalizePath(filePath: string): string {
    return filePath.replace(/\\/g, '/');
  }

  /**
   * Resolve the Cloudinary public_id for read/delete operations.
   * Stored paths from save() are already Cloudinary public_ids (with folder slashes).
   */
  private _resolvePublicId(filePath: string): string {
    const normalized = this._normalizePath(filePath).replace(/^\/+|\/+$/g, '');
    if (normalized.toLowerCase().endsWith('.pdf')) {
      return normalized;
    }
    return normalized.replace(/\.[^./]+$/, '');
  }

  /**
   * Build a new upload public_id segment from a local-style file path.
   */
  private _generatePublicId(filePath: string): string {
    const normalized = this._normalizePath(filePath);
    const cleanPath = normalized.replace(/^\/+|\/+$/g, '');
    if (cleanPath.toLowerCase().endsWith('.pdf')) {
      return cleanPath.replace(/\//g, '_');
    }
    return cleanPath.replace(/\.[^.]*$/, '').replace(/\//g, '_');
  }

  /**
   * Helper: Extract folder name from file path
   */
  private _extractFolder(filePath: string): string {
    // Ensure forward slashes (Windows compatibility)
    const normalized = this._normalizePath(filePath);
    const parts = normalized.split('/');
    return parts.slice(0, -1).join('/') || 'storybook';
  }

  /**
   * Helper: Build Cloudinary URL from public ID
   */
  private _buildCloudinaryUrl(filePath: string): string {
    const publicId = this._resolvePublicId(filePath);
    const isPdf = publicId.toLowerCase().endsWith('.pdf');
    const resourceType = isPdf ? 'raw' : 'image';
    return `https://res.cloudinary.com/${config.cloudinary_cloud_name}/${resourceType}/upload/${publicId}`;
  }
}
