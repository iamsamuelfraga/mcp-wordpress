import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { cptListTool } from './list.js';
import { cptGetTool } from './get.js';
import { cptCreateTool } from './create.js';
import { cptUpdateTool } from './update.js';
import { cptDeleteTool } from './delete.js';

export function getCptTools(client: WPClient): ToolDefinition[] {
  return [
    cptListTool(client),
    cptGetTool(client),
    cptCreateTool(client),
    cptUpdateTool(client),
    cptDeleteTool(client),
  ];
}
