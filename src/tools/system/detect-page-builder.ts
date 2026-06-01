import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z.object({}).strict();

interface PluginInfo {
  file: string;
  name: string;
  version: string;
}

interface PluginsResponse {
  active: PluginInfo[];
}

interface BuilderSignature {
  name: string;
  /** Match against plugin file path (case-insensitive substring). */
  file_patterns: string[];
  /** Match against plugin display name (case-insensitive substring). */
  name_patterns: string[];
  impact: string;
}

const SIGNATURES: BuilderSignature[] = [
  {
    name: 'Elementor',
    file_patterns: ['elementor/', 'elementor-pro/'],
    name_patterns: ['elementor'],
    impact:
      'Elementor stores content in _elementor_data post meta — post_content is empty or contains shortcodes. The MCP cannot edit Elementor content via posts tools.',
  },
  {
    name: 'Divi Builder',
    file_patterns: ['divi-builder/', 'divi/'],
    name_patterns: ['divi'],
    impact:
      'Divi stores its layouts in _et_pb_use_builder + shortcodes inside post_content. Editing via wp_posts_update may strip or break the layout.',
  },
  {
    name: 'Beaver Builder',
    file_patterns: ['beaver-builder-lite-version/', 'bb-plugin/'],
    name_patterns: ['beaver builder'],
    impact:
      'Beaver Builder stores layouts in _fl_builder_data post meta. The MCP cannot edit Beaver content via posts tools.',
  },
  {
    name: 'WPBakery',
    file_patterns: ['js_composer/', 'wpbakery-page-builder/'],
    name_patterns: ['wpbakery', 'js_composer', 'visual composer'],
    impact:
      'WPBakery (formerly Visual Composer) stores layouts as shortcodes inside post_content. Editing may break complex layouts.',
  },
];

export function detectPageBuilderTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_detect_page_builder',
    description:
      'Detect whether Elementor, Divi, Beaver Builder, or WPBakery (visual page builders) are active. These store content outside of post_content, which limits what the MCP can edit. Requires the mcp-wordpress-bridge companion plugin to enumerate plugins.',
    toolset: 'system',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');

      let plugins: PluginsResponse;
      try {
        plugins = await client.request<PluginsResponse>('/mcp/v1/plugins');
      } catch (err) {
        if (err instanceof WPError && (err.code === 'not_found' || err.httpStatus === 404)) {
          return {
            bridge_required: true,
            message:
              'The mcp-wordpress-bridge companion plugin is required to enumerate active plugins. Install it from https://github.com/iamsamuelfraga/mcp-wordpress/releases and try again.',
            builders: SIGNATURES.map((s) => ({
              name: s.name,
              active: false,
              version: null,
              impact: s.impact,
            })),
            any_active: false,
            warning: null,
          };
        }
        throw err;
      }

      const active = plugins.active ?? [];
      const builders = SIGNATURES.map((sig) => {
        const match = active.find((p) => {
          const fileLower = p.file.toLowerCase();
          const nameLower = (p.name ?? '').toLowerCase();
          return (
            sig.file_patterns.some((pat) => fileLower.includes(pat.toLowerCase())) ||
            sig.name_patterns.some((pat) => nameLower.includes(pat.toLowerCase()))
          );
        });
        return {
          name: sig.name,
          active: Boolean(match),
          version: match?.version ?? null,
          impact: sig.impact,
        };
      });

      const activeBuilders = builders.filter((b) => b.active);
      const warning =
        activeBuilders.length > 0
          ? `Detected active page builder(s): ${activeBuilders.map((b) => b.name).join(', ')}. Content editing via wp_posts_update / wp_pages_update may not work as expected. SEO meta tools still work.`
          : null;

      return {
        bridge_required: false,
        builders,
        any_active: activeBuilders.length > 0,
        warning,
      };
    },
  });
}
