import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { discoveryPostTypesTool } from './post-types.js';
import { discoveryTaxonomiesTool } from './taxonomies.js';
import { discoveryStatusesTool } from './statuses.js';
import { discoverySiteCapabilitiesTool } from './site-capabilities.js';

export function getDiscoveryTools(client: WPClient): ToolDefinition[] {
  return [
    discoveryPostTypesTool(client),
    discoveryTaxonomiesTool(client),
    discoveryStatusesTool(client),
    discoverySiteCapabilitiesTool(client),
  ];
}
