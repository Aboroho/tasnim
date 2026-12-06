import { z } from 'zod';

/**
 * Environment configuration. Fails fast at boot when a required value is missing.
 * See .env.example at the repository root.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  APP_NAME: z.string().default('Tasnim Business Management'),
  APP_TIMEZONE: z.string().default('Asia/Dhaka'),
  API_PUBLIC_URL: z.string().default('http://localhost:4000'),

  SESSION_COOKIE_NAME: z.string().default('tasnim_session'),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || (v === undefined && process.env.NODE_ENV === 'production')),

  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  TRUST_PROXY: z
    .string()
    .optional()
    .transform((v) => v === 'true'),

  THROTTLE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(300),
  LOGIN_THROTTLE_LIMIT: z.coerce.number().int().positive().default(10),

  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().int().positive().default(5),

  COURIER_PROVIDER: z.enum(['steadfast', 'mock']).default('steadfast'),
  STEADFAST_BASE_URL: z.string().default('https://portal.packzy.com/api/v1'),
  STEADFAST_API_KEY: z.string().optional(),
  STEADFAST_SECRET_KEY: z.string().optional(),
  STEADFAST_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  /**
   * Endpoint paths are configurable so they can be updated without code changes
   * when the provider revises its API. See docs/integrations/steadfast.md.
   */
  STEADFAST_CREATE_ORDER_PATH: z.string().default('/create_order'),
  STEADFAST_STATUS_PATH: z.string().default('/status_by_cid/{consignmentId}'),
  STEADFAST_STATUS_RETURN_PATH: z.string().default('/status_with_return_status_by_cid/{consignmentId}'),
  STEADFAST_PAYMENT_PATH: z.string().default('/payments/{paymentId}'),

  TRACKING_SYNC_TOKEN: z.string().optional(),
  ALLOW_SEED_IN_PRODUCTION: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

function getEnv(): AppEnv {
  if (!cachedEnv) cachedEnv = loadEnv(process.env);
  return cachedEnv;
}

/**
 * Lazily parsed environment. Access happens after ConfigModule has loaded .env,
 * so importing a module never requires the environment to be ready.
 */
export const env = new Proxy({} as AppEnv, {
  get(_target, property) {
    return getEnv()[property as keyof AppEnv];
  },
});

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}
