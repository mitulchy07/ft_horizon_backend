import type { Pool, PoolClient, QueryResultRow } from "pg";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export type Account = {
  id: number;
  username: string;
  email: string | null;
  displayName: string;
  passwordSalt: Buffer | null;
  passwordHash: Buffer | null;
  address: string | null;
  phone: string | null;
  intraId: number | null;
  intraLogin: string | null;
  emailVerifiedAt: Date | null;
  authVersion: number;
  verified42Role: "student" | "staff" | null;
};

type AccountRow = QueryResultRow & {
  id: number;
  username: string;
  email: string | null;
  display_name: string;
  password_salt: Buffer | null;
  password_hash: Buffer | null;
  address: string | null;
  phone: string | null;
  intra_id: string | null;
  intra_login: string | null;
  email_verified_at: Date | null;
  auth_version: number;
  verified_42_role: "student" | "staff" | null;
};

function fromRow(row: AccountRow): Account {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    passwordSalt: row.password_salt,
    passwordHash: row.password_hash,
    address: row.address,
    phone: row.phone,
    intraId: row.intra_id === null ? null : Number(row.intra_id),
    intraLogin: row.intra_login,
    emailVerifiedAt: row.email_verified_at,
    authVersion: row.auth_version,
    verified42Role: row.verified_42_role
  };
}

const accountColumns = `id, username, email, display_name, password_salt,
  password_hash, address, phone, intra_id, intra_login, email_verified_at,
  auth_version, verified_42_role`;

export function createAccountStore(pool: Pool) {
  return {
    async findById(id: number) {
      const result = await pool.query<AccountRow>(
        `SELECT ${accountColumns} FROM accounts WHERE id = $1`, [id]
      );
      return result.rows[0] ? fromRow(result.rows[0]) : undefined;
    },

    async createPasswordAccount(input: {
      username: string;
      email: string;
      passwordSalt: Buffer;
      passwordHash: Buffer;
    }) {
      const result = await pool.query<AccountRow>(
        `INSERT INTO accounts (username, email, display_name, password_salt, password_hash)
         VALUES ($1, $2, $1, $3, $4) RETURNING ${accountColumns}`,
        [input.username, input.email, input.passwordSalt, input.passwordHash]
      );
      return fromRow(result.rows[0]);
    },

    async findByEmail(email: string) {
      const result = await pool.query<AccountRow>(
        `SELECT ${accountColumns} FROM accounts WHERE lower(email) = $1`, [email]
      );
      return result.rows[0] ? fromRow(result.rows[0]) : undefined;
    },

    async updatePasswordHash(id: number, passwordSalt: Buffer, passwordHash: Buffer) {
      await pool.query(
        `UPDATE accounts SET password_salt = $2, password_hash = $3, updated_at = now()
         WHERE id = $1`, [id, passwordSalt, passwordHash]
      );
    },

    async replaceActionToken(accountId: number, purpose: "verify_email" | "reset_password", tokenHash: Buffer, expiresAt: Date) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock($1::int, hashtext($2))", [accountId, purpose]);
        await client.query("DELETE FROM account_action_tokens WHERE account_id = $1 AND purpose = $2", [accountId, purpose]);
        await client.query(
          "INSERT INTO account_action_tokens (token_hash, account_id, purpose, expires_at) VALUES ($1, $2, $3, $4)",
          [tokenHash, accountId, purpose, expiresAt]
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally { client.release(); }
    },

    async consumeActionToken(tokenHash: Buffer, purpose: "verify_email" | "reset_password") {
      const result = await pool.query<{ account_id: number }>(
        `UPDATE account_action_tokens SET consumed_at = now()
         WHERE token_hash = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > now()
         RETURNING account_id`, [tokenHash, purpose]
      );
      return result.rows[0]?.account_id;
    },

    async consumeVerificationToken(tokenHash: Buffer) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await client.query<{ account_id: number }>(
          `UPDATE account_action_tokens SET consumed_at = now()
           WHERE token_hash = $1 AND purpose = 'verify_email' AND consumed_at IS NULL AND expires_at > now()
           RETURNING account_id`, [tokenHash]
        );
        const accountId = result.rows[0]?.account_id;
        if (accountId) await client.query("UPDATE accounts SET email_verified_at = now(), updated_at = now() WHERE id = $1", [accountId]);
        await client.query("COMMIT");
        return accountId;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally { client.release(); }
    },

    async consumeResetToken(tokenHash: Buffer, passwordSalt: Buffer, passwordHash: Buffer) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await client.query<{ account_id: number }>(
          `UPDATE account_action_tokens SET consumed_at = now()
           WHERE token_hash = $1 AND purpose = 'reset_password' AND consumed_at IS NULL AND expires_at > now()
           RETURNING account_id`, [tokenHash]
        );
        const accountId = result.rows[0]?.account_id;
        if (accountId) {
          await client.query(
            `UPDATE accounts SET password_salt = $2, password_hash = $3,
             auth_version = auth_version + 1, updated_at = now() WHERE id = $1`,
            [accountId, passwordSalt, passwordHash]
          );
          await client.query("DELETE FROM account_action_tokens WHERE account_id = $1", [accountId]);
        }
        await client.query("COMMIT");
        return accountId;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally { client.release(); }
    },

    async verifyEmail(accountId: number) {
      await pool.query("UPDATE accounts SET email_verified_at = now(), updated_at = now() WHERE id = $1", [accountId]);
    },

    async resetPassword(accountId: number, passwordSalt: Buffer, passwordHash: Buffer) {
      await pool.query(
        `UPDATE accounts SET password_salt = $2, password_hash = $3,
         auth_version = auth_version + 1, updated_at = now() WHERE id = $1`,
        [accountId, passwordSalt, passwordHash]
      );
      await pool.query("DELETE FROM account_action_tokens WHERE account_id = $1", [accountId]);
    },

    async deleteAccount(accountId: number) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("INSERT INTO account_deletion_tombstones (account_id) VALUES ($1) ON CONFLICT (account_id) DO UPDATE SET deleted_at = now()", [accountId]);
        const result = await client.query("DELETE FROM accounts WHERE id = $1", [accountId]);
        await client.query("COMMIT");
        return result.rowCount === 1;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally { client.release(); }
    },

    async findByIntraId(intraId: number) {
      const result = await pool.query<AccountRow>(
        `SELECT ${accountColumns} FROM accounts WHERE intra_id = $1`, [intraId]
      );
      return result.rows[0] ? fromRow(result.rows[0]) : undefined;
    },

    async updateVerified42Role(id: number, role: "student" | "staff" | null) {
      await pool.query(
        "UPDATE accounts SET verified_42_role = $2, updated_at = now() WHERE intra_id = $1",
        [id, role]
      );
    },

    async create42Account(input: { id: number; login: string; name: string; role?: "student" | "staff" | null }) {
      const base = input.login.toLowerCase();
      const upsert = (username: string, useBaseIfAvailable = false) => pool.query<AccountRow>(
        `INSERT INTO accounts (username, display_name, intra_id, intra_login, verified_42_role)
         VALUES (
           ${useBaseIfAvailable
             ? "CASE WHEN EXISTS (SELECT 1 FROM accounts WHERE lower(username) = $1) THEN left($1, 30) || '-42-' || ($2::bigint)::text ELSE $1 END"
             : "$1"},
           $3, $2, $4, $5
         )
         ON CONFLICT (intra_id) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               intra_login = EXCLUDED.intra_login,
               verified_42_role = EXCLUDED.verified_42_role,
               updated_at = now()
         RETURNING ${accountColumns}`,
        [username, input.id, input.name, base, input.role ?? null]
      );
      try {
        const result = await upsert(base, true);
        return fromRow(result.rows[0]);
      } catch (error) {
        if (!error || typeof error !== "object" || !("code" in error) || error.code !== "23505") {
          throw error;
        }
        const uniqueHandle = `${base.slice(0, 30)}-42-${input.id}`;
        const result = await upsert(uniqueHandle);
        return fromRow(result.rows[0]);
      }
    },

    async updateContact(id: number, input: { address: string | null; phone: string | null }) {
      const result = await pool.query<AccountRow>(
        `UPDATE accounts SET address = $2, phone = $3, updated_at = now()
         WHERE id = $1 RETURNING ${accountColumns}`,
        [id, input.address, input.phone]
      );
      return result.rows[0] ? fromRow(result.rows[0]) : undefined;
    }
  };
}

export type AccountStore = ReturnType<typeof createAccountStore>;

export async function reapplyAccountDeletionTombstones(pool: Pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM accounts USING account_deletion_tombstones WHERE accounts.id = account_deletion_tombstones.account_id");
    await client.query("DELETE FROM account_deletion_tombstones WHERE deleted_at < now() - interval '8 days'");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export async function migrateAccounts(pool: Pool) {
  const client: PoolClient = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(4242, 1)");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    for (const version of [1, 2]) {
      const found = await client.query("SELECT 1 FROM schema_migrations WHERE version = $1", [version]);
      if (found.rowCount) continue;
      const filename = version === 1 ? "001_accounts.sql" : "002_account_security.sql";
      const migration = await readFile(resolve(__dirname, `../../migrations/${filename}`), "utf8");
      await client.query(migration);
      await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [version]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
