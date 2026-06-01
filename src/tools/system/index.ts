import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { healthCheckTool } from './health-check.js';

export function getSystemTools(client: WPClient): ToolDefinition[] {
  return [healthCheckTool(client)];
}
