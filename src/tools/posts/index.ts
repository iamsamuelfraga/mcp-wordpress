import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { postsListTool } from './list.js';
import { postsGetTool } from './get.js';
import { postsCreateTool } from './create.js';
import { postsUpdateTool } from './update.js';
import { postsPublishTool } from './publish.js';
import { postsScheduleTool } from './schedule.js';
import { postsDeleteTool } from './delete.js';
import { postsRevisionsTool } from './revisions.js';
import { postsGetRevisionTool } from './get-revision.js';
import { postsRestoreRevisionTool } from './restore-revision.js';

export function getPostsTools(client: WPClient): ToolDefinition[] {
  return [
    postsListTool(client),
    postsGetTool(client),
    postsCreateTool(client),
    postsUpdateTool(client),
    postsPublishTool(client),
    postsScheduleTool(client),
    postsDeleteTool(client),
    postsRevisionsTool(client),
    postsGetRevisionTool(client),
    postsRestoreRevisionTool(client),
  ];
}
