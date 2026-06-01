import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { listCategoriesTool } from './list-categories.js';
import { createCategoryTool } from './create-category.js';
import { listTagsTool } from './list-tags.js';
import { createTagTool } from './create-tag.js';
import { assignToPostTool } from './assign-to-post.js';

export function getTaxonomiesTools(client: WPClient): ToolDefinition[] {
  return [
    listCategoriesTool(client),
    createCategoryTool(client),
    listTagsTool(client),
    createTagTool(client),
    assignToPostTool(client),
  ];
}
