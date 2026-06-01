// src/utils/request-id.ts
import { randomUUID } from 'node:crypto';

export function newRequestId(): string {
  return `r_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}
