import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { commentsListTool } from './list.js';
import { commentsGetTool } from './get.js';
import { commentsCreateTool } from './create.js';
import { commentsUpdateTool } from './update.js';
import { commentsDeleteTool } from './delete.js';

export function getCommentsTools(client: WPClient): ToolDefinition[] {
  return [
    commentsListTool(client),
    commentsGetTool(client),
    commentsCreateTool(client),
    commentsUpdateTool(client),
    commentsDeleteTool(client),
  ];
}
