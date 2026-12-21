import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerMovieTools } from './movie-mcp.ts';

const origin = 'http://127.0.0.1:' + Number(process.env.PORT || 4321);
const server = new McpServer({ name: 'whirlpool-movie', version: '1.0.0' });
registerMovieTools(server, async (command) => {
  const response = await fetch(origin + '/api', {
    method: 'POST',
    redirect: 'error',
    headers: { origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Studio unavailable');
  return data;
});
await server.connect(new StdioServerTransport());
