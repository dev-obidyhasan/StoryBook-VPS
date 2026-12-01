/**
 * StorageService Interface
 *
 * All storage adapters (Local, Cloudinary, S3) implement this interface.
 * The factory in src/services/storage/index.ts returns the correct adapter
 * based on the STORAGE_ADAPTER environment variable.
 *
 * SRD Section 23.2
 */
export interface IStorageService {
  /**
   * Save a file buffer to storage.
   * @param buffer  - File content as Buffer
   * @param filePath - Relative storage path (e.g. "uploads/orderId/uuid.jpg")
   * @param mimeType - MIME type of the file
   * @returns storedPath — the relative path stored in DB
   */
  save(buffer: Buffer, filePath: string, mimeType: string): Promise<{ storedPath: string }>;

  /**
   * Retrieve a file as Buffer.
   * @param filePath - Relative storage path (as stored in DB)
   */
  get(filePath: string): Promise<Buffer>;

  /**
   * Delete a file from storage.
   * @param filePath - Relative storage path (as stored in DB)
   */
  delete(filePath: string): Promise<void>;

  /**
   * Generate a time-limited signed URL for secure file access.
   * @param filePath       - Relative storage path
   * @param expiresInSeconds - How long the URL should be valid
   * @returns A signed URL string
   */
  getSignedUrl(filePath: string, expiresInSeconds: number): Promise<string>;

  /**
   * Check whether a file exists in storage.
   * @param filePath - Relative storage path
   */
  exists(filePath: string): Promise<boolean>;

  /**
   * Delete an entire directory and all its contents.
   * Used for order cleanup on cancellation.
   * @param dirPath - Relative directory path
   */
  deleteDirectory(dirPath: string): Promise<void>;
}
