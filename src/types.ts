// src/types.ts
import type { ErrorCode } from './utils/errors.js';

export interface ToolMeta {
  request_id: string;
  duration_ms: number;
  cached?: boolean;
  warnings?: string[];
}

export interface ToolError {
  code: ErrorCode;
  message: string;
  details?: unknown;
  request_id: string;
}

export type ToolResponse<T> =
  | { ok: true; data: T; meta: ToolMeta }
  | { ok: false; error: ToolError };

export type Toolset =
  | 'posts'
  | 'pages'
  | 'media'
  | 'taxonomies'
  | 'search'
  | 'seo'
  | 'bulk'
  | 'system'
  | 'comments'
  | 'users'
  | 'discovery'
  | 'cpt'
  | 'blocks'
  | 'batch';
