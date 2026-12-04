import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.js';

export { schema };
export * from './schema.js';

export type ArcadeDatabase = NodePgDatabase<typeof schema>;

export interface DbPoolOptions {
  /**
   * SSL configuration for managed PostgreSQL (Neon, Supabase, etc.)
   * over port 5432 from Hostinger Business Web Hosting or similar environments.
   */
  ssl?: boolean | 'require' | 'verify-full' | { rejectUnauthorized?: boolean };
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
}

function resolveSslConfig(
  databaseUrl: string,
  sslOption?: DbPoolOptions['ssl'],
): PoolConfig['ssl'] {
  if (sslOption === false) {
    return false;
  }
  if (typeof sslOption === 'object') {
    return sslOption;
  }
  if (sslOption === 'verify-full') {
    return { rejectUnauthorized: true };
  }
  if (sslOption === true || sslOption === 'require') {
    return { rejectUnauthorized: false };
  }

  // Auto-enable SSL when connecting to Neon/Supabase or when sslmode is present.
  const lowerUrl = databaseUrl.toLowerCase();
  if (
    lowerUrl.includes('neon.tech') ||
    lowerUrl.includes('supabase.co') ||
    lowerUrl.includes('supabase.com') ||
    lowerUrl.includes('sslmode=require')
  ) {
    return { rejectUnauthorized: false };
  }

  return undefined;
}

/**
 * Creates a configured pg.Pool instance with max 20 connections and SSL support.
 */
export function createDbPool(databaseUrl: string, options: DbPoolOptions = {}): Pool {
  if (!databaseUrl) {
    throw new Error('createDbPool requires a non-empty databaseUrl');
  }

  return new Pool({
    connectionString: databaseUrl,
    max: options.max ?? 20,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 10_000,
    ssl: resolveSslConfig(databaseUrl, options.ssl),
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
