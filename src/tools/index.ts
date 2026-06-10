import type { WPClient } from '../wp-client.js';
import type { ToolDefinition } from './tool.js';
import { getSystemTools } from './system/index.js';
import { getPostsTools } from './posts/index.js';
import { getPagesTools } from './pages/index.js';
import { getMediaTools } from './media/index.js';
import { getTaxonomiesTools } from './taxonomies/index.js';
import { getSearchTools } from './search/index.js';
import { getSeoTools } from './seo/index.js';
import { getBulkTools } from './bulk/index.js';
import { getCommentsTools } from './comments/index.js';
import { getUsersTools } from './users/index.js';
import { getDiscoveryTools } from './discovery/index.js';
import { getCptTools } from './cpt/index.js';
import { getBlocksTools } from './blocks/index.js';
import { getBatchTools } from './batch/index.js';

export function getAllTools(client: WPClient): ToolDefinition[] {
  const allowed = client.config.toolsets;
  const tools: ToolDefinition[] = [];

  if (allowed.has('system')) tools.push(...getSystemTools(client));
  if (allowed.has('posts')) tools.push(...getPostsTools(client));
  if (allowed.has('pages')) tools.push(...getPagesTools(client));
  if (allowed.has('media')) tools.push(...getMediaTools(client));
  if (allowed.has('taxonomies')) tools.push(...getTaxonomiesTools(client));
  if (allowed.has('search')) tools.push(...getSearchTools(client));
  if (allowed.has('seo')) tools.push(...getSeoTools(client));
  if (allowed.has('bulk')) tools.push(...getBulkTools(client));
  if (allowed.has('comments')) tools.push(...getCommentsTools(client));
  if (allowed.has('users')) tools.push(...getUsersTools(client));
  if (allowed.has('discovery')) tools.push(...getDiscoveryTools(client));
  if (allowed.has('cpt')) tools.push(...getCptTools(client));
  if (allowed.has('blocks')) tools.push(...getBlocksTools(client));
  if (allowed.has('batch')) tools.push(...getBatchTools(client));

  return tools;
}
