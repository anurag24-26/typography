// Claude connector (remote MCP server). Create-only: it cannot read, edit or delete notes.
const crypto = require('crypto');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');

const sha = (s) => crypto.createHash('sha256').update(s).digest();

module.exports = function mountMcp(app, FileModel, secret) {
  if (!secret || secret.length < 32) {
    console.warn('MCP disabled: set MCP_SECRET (at least 32 characters)');
    return;
  }

  function buildServer() {
    const server = new McpServer({ name: 'my-cloud', version: '1.0.0' });
    server.registerTool(
      'create_note',
      {
        title: 'Create note',
        description: "Save a new text note to the user's My Cloud.",
        inputSchema: {
          name: z.string().trim().min(1).max(200).describe('Note title or file name'),
          content: z.string().min(1).max(500000).describe('Full text of the note'),
          tag: z.string().trim().max(20).optional().describe('Short tag, default NOTE'),
          pinned: z.boolean().optional().describe('Pin to the top'),
        },
      },
      async ({ name, content, tag, pinned }) => {
        const file = await FileModel.create({ name, content, tag: tag || 'NOTE', pinned: !!pinned });
        return { content: [{ type: 'text', text: `Saved "${file.name}" [${file.tag}]` }] };
      }
    );
    return server;
  }

  app.all('/mcp/:key', async (req, res) => {
    if (!crypto.timingSafeEqual(sha(req.params.key), sha(secret))) return res.sendStatus(404);
    if (req.method !== 'POST') return res.sendStatus(405); // stateless server
    try {
      const server = buildServer();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on('close', () => { transport.close(); server.close(); });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('MCP error:', err);
      if (!res.headersSent) res.sendStatus(500);
    }
  });
};
