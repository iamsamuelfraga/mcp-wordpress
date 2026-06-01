import { WPError } from './errors.js';
import type { AppConfig } from '../config.js';

export type Tier = 'read' | 'write-safe' | 'publish' | 'delete-trash' | 'hard-delete' | 'bulk';

const TIER_ALLOWED: Record<AppConfig['mode'], Set<Tier>> = {
  'read-only': new Set(['read']),
  safe: new Set(['read', 'write-safe', 'publish', 'delete-trash']),
  full: new Set(['read', 'write-safe', 'publish', 'delete-trash', 'hard-delete', 'bulk']),
};

export class ModeGuard {
  constructor(private readonly mode: AppConfig['mode']) {}

  require(tier: Tier): void {
    if (!TIER_ALLOWED[this.mode].has(tier)) {
      throw new WPError(
        'mode_blocked',
        `Operation requires a less-restrictive mode. Current MODE="${this.mode}", required tier="${tier}". Set MODE=full to enable.`,
        { mode: this.mode, requiredTier: tier }
      );
    }
  }
}
