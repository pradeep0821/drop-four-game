import { randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { z } from 'zod';

const optionalTrimmed = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_URL: optionalTrimmed,
  DATABASE_SSL_MODE: z.enum(['verify-full', 'require', 'disable']).optional(),
  PGSSLROOTCERT: optionalTrimmed,
  DATABASE_CA_CERT: optionalTrimmed,
  CORS_ORIGIN: z.string().min(1).default('*'),
  TRUST_HOSTINGER_PROXY: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  TRUST_PROXY: z
    .union([z.boolean(), z.string(), z.array(z.string())])
    .optional()
    .transform((val, ctx): string[] | false => {
      if (val === undefined || val === '' || val === false || val === 'false') {
        return false;
      }
      if (val === true || val === 'true') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'TRUST_PROXY=true is disallowed; provide an explicit comma-separated IP/CIDR allowlist or false',
        });
        return z.NEVER;
      }
      const rawList = Array.isArray(val)
        ? val.map((s) => s.trim()).filter(Boolean)
        : val.split(',').map((s) => s.trim()).filter(Boolean);
      if (rawList.length === 0) {
        return false;
      }
      for (const entry of rawList) {
        const slashIdx = entry.indexOf('/');
        if (slashIdx === -1) {
          if (isIP(entry) === 0) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Invalid TRUST_PROXY IP address: "${entry}"`,
            });
            return z.NEVER;
          }
        } else {
          const ip = entry.slice(0, slashIdx);
          const prefixStr = entry.slice(slashIdx + 1);
          const family = isIP(ip);
          if (family === 0 || !/^\d+$/.test(prefixStr)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Invalid TRUST_PROXY CIDR entry: "${entry}"`,
            });
            return z.NEVER;
          }
          const prefix = Number.parseInt(prefixStr, 10);
          const maxPrefix = family === 4 ? 32 : 128;
          if (prefix <= 0 || prefix > maxPrefix) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Invalid TRUST_PROXY CIDR prefix in "${entry}" (wildcard /0 is disallowed)`,
            });
            return z.NEVER;
          }
        }
      }
      return rawList;
    }),
  SESSION_SECRET_KID: z.string().trim().min(1).max(16).default('v1'),
  SESSION_SECRET_CURRENT: optionalTrimmed,
  SESSION_SECRET_PREVIOUS: optionalTrimmed,
  SESSION_SECRET_PREVIOUS_KID: optionalTrimmed,
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  ENABLE_WS_MULTIPLAYER: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => val === true || val === 'true'),
});

export type EnvConfig = z.infer<typeof envSchema>;

const ephemeralDevSecret = randomBytes(32).toString('hex');

/**
 * Parses and validates runtime environment variables using Zod v4.
 * Fails closed in production if SESSION_SECRET_CURRENT is missing or too short.
 */
export function parseEnv(rawEnv: NodeJS.ProcessEnv = process.env): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const data = parsed.data;
  if (data.NODE_ENV === 'production') {
    if (!data.SESSION_SECRET_CURRENT || data.SESSION_SECRET_CURRENT.length < 32) {
      throw new Error('SESSION_SECRET_CURRENT (>= 32 chars) is required in production');
    }
  } else if (!data.SESSION_SECRET_CURRENT) {
    data.SESSION_SECRET_CURRENT = ephemeralDevSecret;
  }

  return data;
}
