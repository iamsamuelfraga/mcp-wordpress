import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { mediaListTool } from './list.js';
import { mediaUploadTool } from './upload.js';
import { mediaSetAltTextTool } from './set-alt-text.js';
import { mediaDeleteTool } from './delete.js';
import { mediaGetTool } from './get.js';
import { mediaUpdateTool } from './update.js';

export function getMediaTools(client: WPClient): ToolDefinition[] {
  return [
    mediaListTool(client),
    mediaUploadTool(client),
    mediaSetAltTextTool(client),
    mediaDeleteTool(client),
    mediaGetTool(client),
    mediaUpdateTool(client),
  ];
}
