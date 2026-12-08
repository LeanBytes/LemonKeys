import { attachDatabasePool } from "@vercel/functions";
import { Pool, types, type PoolClient } from "pg";
import { sslFor } from "../db/ssl.mjs";

// int8 (bigserial ids, count(*)) as JS numbers instead of strings; ids stay far below 2^53.
types.setTypeParser(20, Number);

function createPool() {
  const url = process.env.DATABASE_URL;
  const pool = new Pool({ connectionString: url, ssl: sslFor(url), max: 5, idleTimeoutMillis: 5_000 });
  pool.on("error", (e) => console.error("idle database connection lost:", e.message)); // unhandled, it ends the process
  attachDatabasePool(pool); // Vercel: closes idle connections before a function is suspended. No effect elsewhere.
  return pool;
}

const g = globalThis as unknown as { pool?: Pool };
export const pool = (g.pool ??= createPool());

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function q<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, params)).rows as T[];
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    const result = await fn(c);
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
