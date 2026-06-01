import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { searchPostsTool } from './posts.js';

export function getSearchTools(client: WPClient): ToolDefinition[] {
  return [searchPostsTool(client)];
}
