import path from 'path';
import config from '../app/config';

// ─── Base storage root ────────────────────────────────────────────
const storageRoot = (): string => config.local_storage_path;

// ─── Path Helpers ─────────────────────────────────────────────────

/**
 * Path for book template layout files and cover images
 * storage/templates/{templateId}/
 */
export const getTemplatePath = (templateId: string, filename?: string): string => {
  const dir = path.join(storageRoot(), 'templates', templateId);
  return filename ? path.join(dir, filename) : dir;
};

/**
 * Derive a relative storage path from an absolute one
 * Used for storing paths in DB (relative to storage root)
 */
export const toRelativePath = (absolutePath: string): string => {
  const root = path.resolve(storageRoot());
  const abs = path.resolve(absolutePath);
  if (abs.startsWith(root)) {
    return abs.slice(root.length + 1); // strip leading slash
  }
  return absolutePath;
};

/**
 * Resolve a relative DB path back to absolute
 */
export const toAbsolutePath = (relativePath: string): string => {
  if (path.isAbsolute(relativePath)) return relativePath;
  return path.join(path.resolve(storageRoot()), relativePath);
};
