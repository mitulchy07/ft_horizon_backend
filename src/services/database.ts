import { Pool } from "pg";

export function createDatabase(connectionString: string) {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    max: 10
  });
  pool.on("error", error => {
    const code = "code" in error && typeof error.code === "string" ? error.code : error.name;
    console.error(`Unexpected PostgreSQL pool error (${code})`);
  });
  return pool;
}
