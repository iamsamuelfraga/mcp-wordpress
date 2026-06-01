#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { loadConfig, ConfigError } from './config.js';
import { WPClient } from './wp-client.js';
import { getAllTools } from './tools/index.js';

function printConfigHelpAndExit(message: string): never {
  process.stderr.write(`\n${message}\n\n`);
  process.stderr.write('Set the required environment variables in your Claude Desktop config:\n');
  process.stderr.write(`{
  "mcpServers": {
    "wordpress": {
      "command": "npx",
      "args": ["-y", "@iamsamuelfraga/mcp-wordpress"],
      "env": {
        "WP_URL": "https://your-site.com",
        "WP_USER": "your_admin_username",
        "WP_APP_PASSWORD": "xxxx xxxx xxxx xxxx xxxx xxxx"
      }
    }
  }
}
`);
  process.stderr.write(
    '\nGet an Application Password from WP Admin → Users → Your Profile → Application Passwords.\n'
  );
  process.exit(1);
}

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) printConfigHelpAndExit(err.message);
    throw err;
  }

  const client = new WPClient(config);
  client.logger.info('mcp-wordpress starting', {
    url: config.wp.url,
    user: config.wp.user,
    mode: config.mode,
    toolsets: Array.from(config.toolsets),
  });

  const tools = getAllTools(client);
  const toolsByName = new Map(tools.map((t) => [t.name, t]));

  const server = new Server(
    { name: 'mcp-wordpress', version: '0.1.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, () => {
    return {
      tools: tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema as unknown as { type: 'object'; [key: string]: unknown },
      })),
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = toolsByName.get(request.params.name);
    if (!tool) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              ok: false,
              error: { code: 'not_found', message: `Unknown tool: ${request.params.name}` },
            }),
          },
        ],
        isError: true,
      };
    }
    const result = await tool.handler(request.params.arguments ?? {});
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      isError: !result.ok,
    };
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  client.logger.info('mcp-wordpress ready', { tools: tools.length });
}

main().catch((err) => {
  process.stderr.write(`Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
