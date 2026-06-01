// src/tools/index.ts
import type { WPClient } from '../wp-client.js';
import type { ToolDefinition } from './tool.js';
import { getSystemTools } from './system/index.js';
import { getPostsTools } from './posts/index.js';

export function getAllTools(client: WPClient): ToolDefinition[] {
  const allowed = client.config.toolsets;
  const tools: ToolDefinition[] = [];

  if (allowed.has('system')) tools.push(...getSystemTools(client));
  if (allowed.has('posts')) tools.push(...getPostsTools(client));

  return tools;
}
