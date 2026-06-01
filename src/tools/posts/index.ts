import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { postsListTool } from './list.js';

export function getPostsTools(client: WPClient): ToolDefinition[] {
  return [postsListTool(client)];
}
