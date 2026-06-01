import { createHash } from 'node:crypto';

function sha256Short(input: string): string {
  return createHash('sha256').update(input).digest('hex').slice(0, 8);
}

function canonicalJSON(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return '[' + obj.map(canonicalJSON).join(',') + ']';
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  return (
    '{' +
    keys
      .map((k) => JSON.stringify(k) + ':' + canonicalJSON((obj as Record<string, unknown>)[k]))
      .join(',') +
    '}'
  );
}

export function confirmTokenForFindReplace(find: string): string {
  return `BULK_FIND_REPLACE_${sha256Short(find)}`;
}

export function confirmTokenForBulkSeo(filter: Record<string, unknown>): string {
  return `BULK_UPDATE_SEO_${sha256Short(canonicalJSON(filter))}`;
}
