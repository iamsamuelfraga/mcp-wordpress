import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { bulkFindReplaceTool } from './find-replace.js';
import { bulkUpdateSeoTool } from './update-seo.js';

export function getBulkTools(client: WPClient): ToolDefinition[] {
  return [bulkFindReplaceTool(client), bulkUpdateSeoTool(client)];
}
