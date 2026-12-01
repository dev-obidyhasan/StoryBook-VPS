import { IStorageService } from './StorageService';
import { LocalStorageAdapter } from './LocalStorageAdapter';
import { CloudinaryAdapter } from './CloudinaryAdapter';
import config from '../../app/config';
import logger from '../../utils/logger';

// ─── Singleton instances ──────────────────────────────────────────
let storageInstance: IStorageService | null = null;
let fallbackInstance: IStorageService | null = null;

/**
 * StorageService factory.
 *
 * Returns the correct adapter singleton based on the STORAGE_ADAPTER env
 * variable. The default is `local` — the project's main focus is PDF
 * generation, so uploaded order page images are stored in a LOCAL temp
 * folder (see TempImageStorage) and never pushed to Cloudinary.
 *
 * Cloudinary remains available as an OPT-IN adapter for other long-lived
 * assets (e.g. generated PDFs served via signed URLs) if explicitly
 * configured via STORAGE_ADAPTER=cloudinary. It is never required.
 *
 * If the primary adapter (e.g. Cloudinary) fails to initialize, the factory
 * falls back to local storage so the application can still operate.
 *
 * Usage:
 *   import { getStorageService } from '../services/storage';
 *   const storage = getStorageService();
 *   await storage.save(buffer, filePath, mimeType);
 */
export const getStorageService = (): IStorageService => {
  if (storageInstance) return storageInstance;

  const adapter = config.storage_adapter;

  logger.info(`Initializing storage adapter: ${adapter}`, {
    service: 'storage-factory',
    event: 'STORAGE_INIT',
    adapter,
  });

  switch (adapter) {
    case 'cloudinary':
      try {
        storageInstance = new CloudinaryAdapter();
        // Pre-initialize fallback so it's ready if needed at runtime
        fallbackInstance = new LocalStorageAdapter();
        logger.info('Cloudinary adapter initialized; local fallback available.', {
          service: 'storage-factory',
          event: 'STORAGE_FALLBACK_READY',
        });
      } catch (initErr) {
        const message = initErr instanceof Error ? initErr.message : 'Unknown initialization error';
        logger.warn(
          `Cloudinary adapter failed to initialize — falling back to local storage. Reason: ${message}`,
          {
            service: 'storage-factory',
            event: 'STORAGE_FALLBACK',
            intendedAdapter: 'cloudinary',
            error: message,
          },
        );
        storageInstance = new LocalStorageAdapter();
        fallbackInstance = null; // No secondary fallback needed
      }
      break;
    case 'local':
    default:
      storageInstance = new LocalStorageAdapter();
      fallbackInstance = null;
      break;
  }

  return storageInstance;
};

/**
 * Returns the fallback storage adapter (local filesystem).
 * Available only when the primary adapter is Cloudinary.
 * Used by callers that want to retry on a different storage when the primary fails.
 */
export const getFallbackStorageService = (): IStorageService | null => {
  // Ensure primary is initialized first
  getStorageService();
  return fallbackInstance;
};

// ─── Re-export interface and adapters ────────────────────────────
export { IStorageService } from './StorageService';
export { LocalStorageAdapter } from './LocalStorageAdapter';
export { CloudinaryAdapter } from './CloudinaryAdapter';
export { TempImageStorage, getTempImageStorage } from './TempImageStorage';
