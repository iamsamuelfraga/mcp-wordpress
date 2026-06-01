import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { seoDetectProviderTool } from './detect-provider.js';
import { seoGetMetaTool } from './get-meta.js';
import { seoSetMetaTool } from './set-meta.js';

export function getSeoTools(client: WPClient): ToolDefinition[] {
  return [seoDetectProviderTool(client), seoGetMetaTool(client), seoSetMetaTool(client)];
}
