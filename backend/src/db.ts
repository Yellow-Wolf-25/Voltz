import { Pool } from "pg";
import { logSecurityEvent } from "./auth";

/**
 * Lightweight PostgreSQL (Neon.tech) snapshot store.
 * Auto-creates a single-row `voltz_state` table on startup when `DATABASE_URL` is set.
 * Falls back to local `.data/voltz-state.json` when `DATABASE_URL` is omitted.
 */
export class NeonStateStore {
  private pool: Pool;
  private initialized = false;
  private saving = false;
  private pendingSnap: unknown = null;

  constructor(databaseUrl: string) {
    const isLocal =
      databaseUrl.includes("localhost") ||
      databaseUrl.includes("127.0.0.1");
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 3,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS voltz_state (
        id TEXT PRIMARY KEY,
        snapshot JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    this.initialized = true;
  }

  public async loadSnapshot<T>(): Promise<T | null> {
    await this.init();
    const res = await this.pool.query<{ snapshot: T }>(
      "SELECT snapshot FROM voltz_state WHERE id = 'main' LIMIT 1"
    );
    return res.rows[0]?.snapshot ?? null;
  }

  /**
   * Coalesces concurrent saves so at most one write is in-flight to Neon at a time,
   * always persisting the latest snapshot.
   */
  public queueSave(snapshot: unknown): void {
    this.pendingSnap = snapshot;
    if (this.saving) return;
    void this.drainQueue();
  }

  private async drainQueue(): Promise<void> {
    this.saving = true;
    try {
      while (this.pendingSnap !== null) {
        const next = this.pendingSnap;
        this.pendingSnap = null;
        await this.saveSnapshotNow(next);
      }
    } catch (e) {
      logSecurityEvent("NEON_PERSIST_ERROR", { error: (e as Error).message });
    } finally {
      this.saving = false;
    }
  }

  public async saveSnapshotNow(snapshot: unknown): Promise<void> {
    await this.init();
    await this.pool.query(
      `INSERT INTO voltz_state (id, snapshot, updated_at)
       VALUES ('main', $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE
       SET snapshot = EXCLUDED.snapshot, updated_at = NOW()`,
      [JSON.stringify(snapshot)]
    );
  }

  public async close(): Promise<void> {
    if (this.pendingSnap !== null) {
      try {
        await this.drainQueue();
      } catch {
        // best-effort flush on shutdown
      }
    }
    await this.pool.end();
  }
}
