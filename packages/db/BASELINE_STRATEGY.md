# `@arcade/db` Migration & Existing-Database Baseline Strategy

**Installed Tooling Verified:** `drizzle-orm@^0.45.4`, `drizzle-kit@^0.31.11`  
**Initial Migration File:** `packages/db/drizzle/0000_living_firebird.sql`  
**Verified Journal `when` Timestamp (`_journal.json`):** `1796419842812`  
**Verified SHA-256 Hash (`shasum -a 256`):** `3750b32bf588416141b615f604d822deb121f93dd45fadbc5b5091bf623f1c08`

---

## 1. Fresh Databases (`drizzle-kit migrate`)
Use `drizzle-kit migrate` **only** when provisioning a brand-new, empty database that has none of the application tables yet:
```bash
npm --workspace=@arcade/db run db:migrate
```
Never run `drizzle-kit push` against production.

---

## 2. Existing Pre-Migration Databases (Baseline Adoption)
If a target database **already contains** the base tables (`users`, `sessions`, `user_progression`, `games`, etc.) created before `packages/db/drizzle/0000_living_firebird.sql` existed:
1. **Do NOT drop or recreate tables**, and do **not** run `0000_living_firebird.sql` directly (it issues `CREATE TABLE` without `IF NOT EXISTS` and will fail or risk partial state).
2. Take a verified `pg_dump -Fc` backup first.
3. **Verify existing columns, types, and constraints** via `information_schema.columns` / `information_schema.table_constraints` and run `npx drizzle-kit check` where applicable. **Never** treat `IF NOT EXISTS` as proof that an existing column has the correct data type, nullability, or constraint.
4. Create Drizzle's exact migration tracking table (matching `drizzle-orm@0.45.4` `pg-core/migrator`) and insert the verified baseline record:

```sql
CREATE SCHEMA IF NOT EXISTS "drizzle";

CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
  id SERIAL PRIMARY KEY,
  hash text NOT NULL,
  created_at bigint
);

INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at")
VALUES (
  '3750b32bf588416141b615f604d822deb121f93dd45fadbc5b5091bf623f1c08',
  1796419842812
);
```

5. After recording the baseline, apply only verified expand-and-contract incremental migrations (e.g. `users.recovery_token_hash`, `sessions.key_version`, `sessions.revoked_at`, `sessions.last_seen_at`, and new indexes).
6. **Note:** Never run baseline adoption against production or an existing user database without an explicit pre-migration backup and maintenance window.
