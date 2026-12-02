/**
 * Vérifie les migrations (et le seed) sur un Postgres embarqué (PGlite),
 * sans Docker ni projet Supabase. Les objets Supabase (auth, rôles) sont simulés.
 *
 *   npx tsx scripts/check-db.ts            → migrations seules
 *   npx tsx scripts/check-db.ts --seed     → migrations + seed + tests fonctionnels
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const root = join(__dirname, "..", "supabase");

const SUPABASE_STUBS = `
  create schema if not exists auth;
  create schema if not exists extensions;
  create table auth.users (id uuid primary key, email text);
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
  end $$;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

async function run(db: PGlite, label: string, sql: string) {
  try {
    await db.exec(sql);
    console.log(`  ✓ ${label}`);
  } catch (e) {
    const err = e as Error & { position?: string };
    const pos = err.position ? Number(err.position) : undefined;
    const context = pos ? sql.slice(Math.max(0, pos - 200), pos + 100) : "";
    console.error(`  ✗ ${label}\n    ${err.message}${context ? `\n    …${context}…` : ""}`);
    process.exit(1);
  }
}

async function main() {
  const withSeed = process.argv.includes("--seed");
  const db = new PGlite({ extensions: { pgcrypto } });
  await run(db, "stubs Supabase", SUPABASE_STUBS);

  console.log("Migrations :");
  const migrations = readdirSync(join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort();
  for (const f of migrations) await run(db, f, readFileSync(join(root, "migrations", f), "utf8"));

  if (withSeed) {
    console.log("Seed :");
    const seedDir = join(root, "seed");
    const seeds = readdirSync(seedDir).filter((f) => f.endsWith(".sql")).sort();
    for (const f of seeds) await run(db, f, readFileSync(join(seedDir, f), "utf8"));

    console.log("Tests fonctionnels :");
    const tests = readFileSync(join(__dirname, "check-db.tests.sql"), "utf8");
    for (const block of tests.split(/^-- TEST: /m).slice(1)) {
      const [title, ...rest] = block.split("\n");
      const sql = rest.join("\n");
      try {
        const results = await db.exec(sql);
        const rows = (results.at(-1)?.rows ?? []) as Record<string, unknown>[];
        console.log(`  ✓ ${title.trim()}`);
        console.table(rows.slice(0, 25));
      } catch (e) {
        console.error(`  ✗ ${title.trim()} : ${(e as Error).message}`);
        process.exitCode = 1;
      }
    }
  }
  await db.close();
}

main();
