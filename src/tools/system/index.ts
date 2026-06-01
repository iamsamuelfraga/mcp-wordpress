import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { healthCheckTool } from './health-check.js';
import { getSiteInfoTool } from './get-site-info.js';
import { detectPageBuilderTool } from './detect-page-builder.js';

export function getSystemTools(client: WPClient): ToolDefinition[] {
  return [healthCheckTool(client), getSiteInfoTool(client), detectPageBuilderTool(client)];
}
