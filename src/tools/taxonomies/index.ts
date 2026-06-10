import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { listCategoriesTool } from './list-categories.js';
import { createCategoryTool } from './create-category.js';
import { listTagsTool } from './list-tags.js';
import { createTagTool } from './create-tag.js';
import { assignToPostTool } from './assign-to-post.js';
import { getCategoryTool } from './get-category.js';
import { updateCategoryTool } from './update-category.js';
import { deleteCategoryTool } from './delete-category.js';
import { getTagTool } from './get-tag.js';
import { updateTagTool } from './update-tag.js';
import { deleteTagTool } from './delete-tag.js';

export function getTaxonomiesTools(client: WPClient): ToolDefinition[] {
  return [
    listCategoriesTool(client),
    getCategoryTool(client),
    createCategoryTool(client),
    updateCategoryTool(client),
    deleteCategoryTool(client),
    listTagsTool(client),
    getTagTool(client),
    createTagTool(client),
    updateTagTool(client),
    deleteTagTool(client),
    assignToPostTool(client),
  ];
}
