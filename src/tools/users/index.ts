import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { usersListTool } from './list.js';
import { usersGetTool } from './get.js';
import { usersGetCurrentTool } from './get-current.js';
import { usersCreateTool } from './create.js';
import { usersUpdateTool } from './update.js';
import { usersDeleteTool } from './delete.js';

export function getUsersTools(client: WPClient): ToolDefinition[] {
  return [
    usersListTool(client),
    usersGetTool(client),
    usersGetCurrentTool(client),
    usersCreateTool(client),
    usersUpdateTool(client),
    usersDeleteTool(client),
  ];
}
