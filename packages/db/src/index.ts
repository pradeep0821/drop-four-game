import { readFileSync } from 'node:fs';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.js';

export { schema };
export * from './schema.js';

export type ArcadeDatabase = NodePgDatabase<typeof schema>;

export interface DbPoolOptions {
  /**
   * SSL configuration for PostgreSQL. Prefer 'verify-full' with a CA bundle
   * (`PGSSLROOTCERT` file path or `DATABASE_CA_CERT` inline PEM).
   */
  ssl?: boolean | 'require' | 'verify-full' | { rejectUnauthorized?: boolean; ca?: string | Buffer };
  /** File path to CA certificate bundle (e.g. process.env.PGSSLROOTCERT). */
  sslRootCertPath?: string;
  /** Inline PEM CA certificate contents (e.g. process.env.DATABASE_CA_CERT). */
  caCertPem?: string;
  /** Environment name; defaults to process.env.NODE_ENV. Production fails closed without valid TLS. */
  nodeEnv?: string;
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
}

const SSL_QUERY_PARAMS = ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'sslpassword'];

/**
 * Removes conflicting SSL query parameters from a PostgreSQL connection string
 * so explicit `PoolConfig.ssl` options are never overridden by `pg-connection-string`.
 */
export function stripConflictingSslParams(databaseUrl: string): string {
  try {
    const parsed = new URL(databaseUrl);
    for (const key of SSL_QUERY_PARAMS) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return databaseUrl;
  }
}

function loadCaPem(options: DbPoolOptions): string | undefined {
  if (options.caCertPem && options.caCertPem.trim().length > 0) {
    return options.caCertPem;
  }
  const certPath = options.sslRootCertPath?.trim() || process.env.PGSSLROOTCERT?.trim();
  if (certPath) {
    const content = readFileSync(certPath, 'utf8');
    if (!content.trim()) {
      throw new Error(`PGSSLROOTCERT file "${certPath}" is empty`);
    }
    return content;
  }
  return undefined;
}

export function resolveSslConfig(
  databaseUrl: string,
  options: DbPoolOptions = {},
): { connectionString: string; ssl: PoolConfig['ssl'] } {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';
  const sslOption = options.ssl;

  if (sslOption === false) {
    if (isProduction) {
      throw new Error('Refusing to disable PostgreSQL TLS in production');
    }
    return { connectionString: stripConflictingSslParams(databaseUrl), ssl: false };
  }

  const ca = loadCaPem(options);

  if (typeof sslOption === 'object') {
    if (isProduction && sslOption.rejectUnauthorized === false) {
      throw new Error('Refusing rejectUnauthorized: false for PostgreSQL TLS in production');
    }
    const effectiveCa = sslOption.ca ?? ca;
    if (isProduction && !effectiveCa) {
      throw new Error('PostgreSQL TLS in production requires a valid CA certificate (PGSSLROOTCERT or DATABASE_CA_CERT)');
    }
    return {
      connectionString: stripConflictingSslParams(databaseUrl),
      ssl: effectiveCa ? { ...sslOption, ca: effectiveCa } : sslOption,
    };
  }

  if (sslOption === 'verify-full' || isProduction || Boolean(ca)) {
    if (isProduction && !ca) {
      throw new Error('PostgreSQL TLS verify-full in production requires PGSSLROOTCERT or DATABASE_CA_CERT');
    }
    return {
      connectionString: stripConflictingSslParams(databaseUrl),
      ssl: ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true },
    };
  }

  if (sslOption === true || sslOption === 'require') {
    return {
      connectionString: stripConflictingSslParams(databaseUrl),
      ssl: { rejectUnauthorized: false },
    };
  }

  // Non-production local development without explicit SSL or CA
  return { connectionString: databaseUrl, ssl: undefined };
}

/**
 * Creates a configured pg.Pool instance with max 20 connections and fail-closed SSL support.
 */
export function createDbPool(databaseUrl: string, options: DbPoolOptions = {}): Pool {
  if (!databaseUrl) {
    throw new Error('createDbPool requires a non-empty databaseUrl');
  }

  const { connectionString, ssl } = resolveSslConfig(databaseUrl, options);

  return new Pool({
    connectionString,
    max: options.max ?? 20,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 10_000,
    ssl,
  });
}

/**
 * Creates a Drizzle ORM instance bound to the arcade schema and pg.Pool.
 */
export function createDb(
  databaseUrl: string,
  options: DbPoolOptions = {},
): { db: ArcadeDatabase; pool: Pool } {
  const pool = createDbPool(databaseUrl, options);
  const db = drizzle(pool, { schema });
  return { db, pool };
}
