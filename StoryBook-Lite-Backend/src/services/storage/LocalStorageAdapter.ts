import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import jwt from 'jsonwebtoken';
import { IStorageService } from './StorageService';
import config from '../../app/config';
import { AppError, ErrorCode } from '../../utils/errors';
import logger from '../../utils/logger';
import httpStatus from 'http-status';

// ─── Signed URL JWT payload ───────────────────────────────────────
interface SignedUrlPayload {
  filePath: string;
  exp: number;
}

export class LocalStorageAdapter implements IStorageService {
  private readonly storageRoot: string;

  constructor() {
    this.storageRoot = path.resolve(config.local_storage_path);
    // Ensure root storage directory exists on startup
    this._ensureDir(this.storageRoot);
  }

  // ─── save ────────────────────────────────────────────────────────
  async save(
    buffer: Buffer,
    filePath: string,
    _mimeType: string,
  ): Promise<{ storedPath: string }> {
    const absolutePath = this._resolve(filePath);
    const dir = path.dirname(absolutePath);

    try {
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(absolutePath, buffer);

      logger.debug('File saved to local storage.', {
        service: 'local-storage',
        event: 'FILE_SAVED',
        filePath,
        sizeBytes: buffer.length,
      });

      return { storedPath: filePath };
    } catch (err) {
      logger.error('Failed to save file to local storage.', {
        service: 'local-storage',
        event: 'FILE_SAVE_FAILED',
        filePath,
        error: err,
      });
      throw new AppError(
        httpStatus.INTERNAL_SERVER_ERROR,
        `Failed to save file: ${filePath}`,
        ErrorCode.STORAGE_ERROR,
      );
    }
  }

  // ─── get ─────────────────────────────────────────────────────────
  async get(filePath: string): Promise<Buffer> {
    const absolutePath = this._resolve(filePath);

    try {
      const data = await fsp.readFile(absolutePath);
      return data;
    } catch (err) {
      const isNotFound = (err as NodeJS.ErrnoException).code === 'ENOENT';
      throw new AppError(
        isNotFound ? httpStatus.NOT_FOUND : httpStatus.INTERNAL_SERVER_ERROR,
        isNotFound
          ? `File not found: ${filePath}`
          : `Failed to read file: ${filePath}`,
        ErrorCode.STORAGE_ERROR,
      );
    }
  }

  // ─── delete ──────────────────────────────────────────────────────
  async delete(filePath: string): Promise<void> {
    const absolutePath = this._resolve(filePath);

    try {
      await fsp.unlink(absolutePath);
      logger.debug('File deleted from local storage.', {
        service: 'local-storage',
        event: 'FILE_DELETED',
        filePath,
      });
    } catch (err) {
      // Silently ignore "file not found" on delete
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn('Failed to delete file from local storage.', {
          service: 'local-storage',
          event: 'FILE_DELETE_FAILED',
          filePath,
          error: err,
        });
      }
    }
  }

  // ─── getSignedUrl ────────────────────────────────────────────────
  async getSignedUrl(filePath: string, expiresInSeconds: number): Promise<string> {
    const payload: Omit<SignedUrlPayload, 'exp'> = { filePath };

    const token = jwt.sign(payload, config.jwt_secret, {
      expiresIn: expiresInSeconds,
    });

    // The /api/v1/files/:token endpoint will validate this token
    const baseUrl = config.public_api_url.replace(/\/$/, '');
    return `${baseUrl}/api/v1/files/${token}`;
  }

  // ─── exists ──────────────────────────────────────────────────────
  async exists(filePath: string): Promise<boolean> {
    const absolutePath = this._resolve(filePath);
    try {
      await fsp.access(absolutePath, fs.constants.F_OK);
      return true;
    } catch {
      return false;
    }
  }

  // ─── deleteDirectory ─────────────────────────────────────────────
  async deleteDirectory(dirPath: string): Promise<void> {
    const absolutePath = this._resolve(dirPath);

    try {
      await fsp.rm(absolutePath, { recursive: true, force: true });
      logger.debug('Directory deleted from local storage.', {
        service: 'local-storage',
        event: 'DIR_DELETED',
        dirPath,
      });
    } catch (err) {
      logger.warn('Failed to delete directory from local storage.', {
        service: 'local-storage',
        event: 'DIR_DELETE_FAILED',
        dirPath,
        error: err,
      });
    }
  }

  // ─── verifySignedToken (static — used by file controller) ────────
  static verifySignedToken(token: string): string {
    try {
      const decoded = jwt.verify(token, config.jwt_secret) as SignedUrlPayload;
      return decoded.filePath;
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        throw new AppError(
          httpStatus.GONE,
          'Signed URL has expired.',
          ErrorCode.INVALID_TOKEN,
        );
      }
      throw new AppError(
        httpStatus.UNAUTHORIZED,
        'Invalid signed URL token.',
        ErrorCode.INVALID_TOKEN,
      );
    }
  }

  // ─── Private Helpers ─────────────────────────────────────────────
  private _resolve(filePath: string): string {
    // Prevent path traversal attacks
    const resolved = path.resolve(this.storageRoot, filePath);
    if (!resolved.startsWith(this.storageRoot)) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        'Invalid file path.',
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
