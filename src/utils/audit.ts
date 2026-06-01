import { mkdir, appendFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Logger } from './logger.js';

export interface AuditEntry {
  ts: string;
  tool: string;
  mode: string;
  params: Record<string, unknown>;
  result: { ok: boolean; data?: unknown; error?: unknown };
  duration_ms: number;
  request_id: string;
}

export class AuditLog {
  private initialized = false;

  constructor(
    private readonly path: string,
    private readonly logger: Logger
  ) {}

  private async ensureDir(): Promise<void> {
    if (this.initialized) return;
    try {
      await mkdir(dirname(this.path), { recursive: true });
      this.initialized = true;
    } catch (err) {
      this.logger.warn('Failed to create audit log directory', {
        path: this.path,
        err: String(err),
      });
    }
  }

  async write(entry: AuditEntry): Promise<void> {
    await this.ensureDir();
    try {
      await appendFile(this.path, JSON.stringify(entry) + '\n', 'utf-8');
    } catch (err) {
      this.logger.warn('Failed to write audit log entry', { path: this.path, err: String(err) });
    }
  }
}
