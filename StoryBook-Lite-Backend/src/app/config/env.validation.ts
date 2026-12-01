import { z } from 'zod';

const envSchema = z.object({
  // App
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().default('5000'),
  PUBLIC_API_URL: z.string().url().optional(),

  // Database
  DATABASE_URL: z.string({ required_error: 'DATABASE_URL is required' }).min(1),

  // Auth
  JWT_SECRET: z.string({ required_error: 'JWT_SECRET is required' }).min(32),
  JWT_EXPIRES_IN: z.string().default('24h'),
  REFRESH_TOKEN_SECRET: z.string({ required_error: 'REFRESH_TOKEN_SECRET is required' }).min(32),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default('7d'),

  // CORS
  FRONTEND_URL: z.string().default('http://localhost:3000'),

  // Storage
  STORAGE_ADAPTER: z.enum(['local', 'cloudinary']).default('local'),
  LOCAL_STORAGE_PATH: z.string().default('./storage'),
  PDF_OUTPUT_PATH: z.string().default('./storage/pdfs'),
  TEMP_STORAGE_PATH: z.string().default('./storage/temp'),
});

export type EnvConfig = z.infer<typeof envSchema>;

export const validateEnv = (): EnvConfig => {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    console.error('❌ Invalid environment configuration:');
    result.error.issues.forEach((issue) => {
      console.error(`  • ${issue.path.join('.')}: ${issue.message}`);
    });
    process.exit(1);
  }

  return result.data;
};
