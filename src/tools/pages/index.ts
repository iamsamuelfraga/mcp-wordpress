import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { pagesListTool } from './list.js';
import { pagesGetTool } from './get.js';
import { pagesCreateTool } from './create.js';
import { pagesUpdateTool } from './update.js';
import { pagesDeleteTool } from './delete.js';
import { pagesGetRevisionsTool } from './get-revisions.js';
import { pagesGetRevisionTool } from './get-revision.js';
import { pagesRestoreRevisionTool } from './restore-revision.js';

export function getPagesTools(client: WPClient): ToolDefinition[] {
  return [
    pagesListTool(client),
    pagesGetTool(client),
    pagesCreateTool(client),
    pagesUpdateTool(client),
    pagesDeleteTool(client),
    pagesGetRevisionsTool(client),
    pagesGetRevisionTool(client),
    pagesRestoreRevisionTool(client),
  ];
}
