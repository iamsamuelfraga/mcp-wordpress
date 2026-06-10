import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { blocksListTool } from './list.js';
import { blocksGetTool } from './get.js';
import { blocksCreateTool } from './create.js';
import { blocksUpdateTool } from './update.js';
import { blocksDeleteTool } from './delete.js';

export function getBlocksTools(client: WPClient): ToolDefinition[] {
  return [
    blocksListTool(client),
    blocksGetTool(client),
    blocksCreateTool(client),
    blocksUpdateTool(client),
    blocksDeleteTool(client),
  ];
}
