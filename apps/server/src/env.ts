import { z } from 'zod'

const origin = z.url().refine((value) => {
  const url = new URL(value)
  return ['http:', 'https:'].includes(url.protocol) && url.origin === value
}, 'Expected an HTTP origin without a path or trailing slash')

const optionalSetting = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional())

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    DATABASE_URL: optionalSetting(z.url({ protocol: /^postgres(?:ql)?$/ })),
    FIREBASE_PROJECT_ID: optionalSetting(
      z.string().regex(/^[a-z0-9][a-z0-9-]{4,29}$/),
    ),
    FIREBASE_AUTH_EMULATOR_HOST: optionalSetting(
      z.string().regex(/^(localhost|127\.0\.0\.1):[0-9]{1,5}$/),
    ),
    HOST: z.string().trim().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5173,http://127.0.0.1:5173')
      .transform((value) =>
        value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      )
      .pipe(z.array(origin)),
    LOG_LEVEL: z
      .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'])
      .default('info'),
    SNAPSHOT_UPDATE_COUNT: z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .default(128),
    SNAPSHOT_DOCUMENT_BYTES: z.coerce
      .number()
      .int()
      .min(1)
      .max(2097152)
      .default(262144),
    SNAPSHOT_MAX_AGE_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(86400000)
      .default(300000),
    VERSION_AUTO_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(60000)
      .max(604800000)
      .default(900000),
    VERSION_AUTO_UPDATE_THRESHOLD: z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .default(50),
    SHUTDOWN_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(120000)
      .default(10000),
    APP_WEB_URL: z.url().default('http://localhost:5173'),
    INVITATION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
    EMAIL_PROVIDER: z.enum(['smtp', 'disabled']).default('disabled'),
    EMAIL_FROM: z
      .string()
      .trim()
      .min(3)
      .default('WeDraw <no-reply@wedraw.local>'),
    SMTP_HOST: optionalSetting(z.string().min(1)),
    SMTP_PORT: optionalSetting(z.coerce.number().int().min(1).max(65535)),
    SMTP_SECURE: optionalSetting(
      z.enum(['true', 'false']).transform((value) => value === 'true'),
    ),
    SMTP_USER: optionalSetting(z.string().min(1)),
    SMTP_PASSWORD: optionalSetting(z.string().min(1)),
  })
  .superRefine((env, context) => {
    if (
      (env.NODE_ENV === 'production' || env.FIREBASE_PROJECT_ID) &&
      !env.DATABASE_URL
    ) {
      context.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'is required for authentication',
      })
    }
    if (
      (env.NODE_ENV === 'production' || env.FIREBASE_AUTH_EMULATOR_HOST) &&
      !env.FIREBASE_PROJECT_ID
    ) {
      context.addIssue({
        code: 'custom',
        path: ['FIREBASE_PROJECT_ID'],
        message: 'is required',
      })
    }
    if (
      env.FIREBASE_AUTH_EMULATOR_HOST &&
      (env.NODE_ENV === 'production' ||
        !env.FIREBASE_PROJECT_ID?.startsWith('demo-'))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['FIREBASE_AUTH_EMULATOR_HOST'],
        message: 'requires a local demo project outside production',
      })
    }
    if (env.EMAIL_PROVIDER === 'smtp' && env.NODE_ENV !== 'test') {
      if (!env.SMTP_HOST) {
        context.addIssue({
          code: 'custom',
          path: ['SMTP_HOST'],
          message: 'is required when EMAIL_PROVIDER is smtp',
        })
      }
      if (env.SMTP_USER && !env.SMTP_PASSWORD) {
        context.addIssue({
          code: 'custom',
          path: ['SMTP_PASSWORD'],
          message: 'is required when SMTP_USER is set',
        })
      }
    }
  })

export function loadEnv(input: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(input)
  if (!result.success) {
    const fields = result.error.issues.map(
      ({ path, message }) => path.join('.') + ' ' + message,
    )
    throw new Error('Invalid server configuration: ' + fields.join(', '))
  }
  return result.data
}
