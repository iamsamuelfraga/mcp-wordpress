import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { batchTool } from './batch.js';

export function getBatchTools(client: WPClient): ToolDefinition[] {
  return [batchTool(client)];
}
