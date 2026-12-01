import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(process.cwd(), '.env') });

export default {
  // ─── App ───────────────────────────────────────────────────────
  node_env: process.env.NODE_ENV || 'development',
  port: process.env.PORT || 5000,
  public_api_url: process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 5000}`,

  // ─── Database ──────────────────────────────────────────────────
  database_url: process.env.DATABASE_URL as string,

  // ─── CORS ──────────────────────────────────────────────────────
  // Supports a comma-separated list of allowed origins, e.g.:
  //   FRONTEND_URL=https://storybooklite.vercel.app,http://localhost:3000
  frontend_url: (process.env.FRONTEND_URL || 'http://localhost:3000')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean),

  // ─── Auth ──────────────────────────────────────────────────────
  jwt_secret: process.env.JWT_SECRET as string,
  jwt_expires_in: process.env.JWT_EXPIRES_IN || '24h',
  refresh_token_secret: process.env.REFRESH_TOKEN_SECRET as string,
  refresh_token_expires_in: process.env.REFRESH_TOKEN_EXPIRES_IN || '7d',

  // ─── Storage ───────────────────────────────────────────────────
  storage_adapter: process.env.STORAGE_ADAPTER || 'local',
  local_storage_path:
    process.env.LOCAL_STORAGE_PATH || (process.env.VERCEL ? '/tmp/storage' : './storage'),
  pdf_output_path: process.env.PDF_OUTPUT_PATH || './storage/pdfs',
  cloudinary_cloud_name: process.env.CLOUDINARY_CLOUD_NAME || '',
  cloudinary_api_key: process.env.CLOUDINARY_API_KEY || '',
  cloudinary_api_secret: process.env.CLOUDINARY_API_SECRET || '',

  // ─── Temp Image Storage ────────────────────────────────────────
  // Uploaded order page images are only needed between upload and PDF
  // generation. They are stored in a local temp folder (never on
  // Cloudinary) and cleaned up after the PDF is produced.
  temp_storage_path:
    process.env.TEMP_STORAGE_PATH ||
    (process.env.VERCEL ? '/tmp/storybook-temp' : './storage/temp'),

  // ─── Upload ────────────────────────────────────────────────────
  max_upload_size_mb: parseInt(process.env.MAX_UPLOAD_SIZE_MB || '10'),
  min_image_width: parseInt(process.env.MIN_IMAGE_WIDTH || '512'),
  min_image_height: parseInt(process.env.MIN_IMAGE_HEIGHT || '512'),

  // ─── Rate Limiting ─────────────────────────────────────────────
  rate_limit_window_ms: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000'),
  rate_limit_max_requests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
  auth_rate_limit_max: parseInt(process.env.AUTH_RATE_LIMIT_MAX || '20'),

  // ─── PDF ───────────────────────────────────────────────────────
  pdf_retention_days: parseInt(process.env.PDF_RETENTION_DAYS || '30'),
  signed_url_expiry_seconds: parseInt(process.env.SIGNED_URL_EXPIRY_SECONDS || '3600'),
};
