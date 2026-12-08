import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { after, before, test } from 'node:test';

let api: ReturnType<typeof createServer>;
let apiUrl: string;
let transport: StdioClientTransport;
let client: Client;
let calls: string[];

before(async () => {
  calls = [];
  api = createServer(async (req, res) => {
    calls.push(`${req.method} ${req.url}`);
    if (req.url === '/api/auth/login/') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ access: 'fake-access', refresh: 'fake-refresh' }));
      return;
    }
    if (req.headers.authorization !== 'Bearer fake-access') {
      res.writeHead(401).end();
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url === '/api/collections/') res.end(JSON.stringify([{ id: 8, name: 'Test collection' }]));
    else if (req.url === '/api/collections/8/') res.end(JSON.stringify({ id: 8, name: 'Test collection', items: [] }));
    else if (req.url === '/api/games/search/?q=Super%20Mario') res.end(JSON.stringify({ results: [{ id: 21, title: 'Super Mario' }] }));
    else if (req.url === '/api/items/' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const parsed = JSON.parse(body);
      assert.equal('estimated_price' in parsed, false);
      res.end(JSON.stringify({ id: 44, ...parsed }));
    } else res.writeHead(404).end();
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  const address = api.address();
  assert(address && typeof address !== 'string');
  apiUrl = `http://127.0.0.1:${address.port}/api`;

  transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx', 'src/index.ts'],
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, RETROTEKA_API_URL: apiUrl, RETROTEKA_USERNAME: 'agent-test', RETROTEKA_PASSWORD: 'fake-password' },
  });
  client = new Client({ name: 'retroteka-mcp-test', version: '1.0.0' });
  await client.connect(transport);
});

after(async () => {
  await client?.close();
  await new Promise<void>((resolve, reject) => api.close(error => error ? reject(error) : resolve()));
});

test('exposes tools and a model context resource; executes multiple calls through MCP', async () => {
  const tools = await client.listTools();
  assert.deepEqual(tools.tools.map(tool => tool.name).sort(), [
    'add_game_to_collection', 'get_my_collection', 'list_my_collections', 'search_games',
  ]);
  const resources = await client.listResources();
  assert.equal(resources.resources[0]?.uri, 'retroteka://data-model/collections');
  const resource = await client.readResource({ uri: 'retroteka://data-model/collections' });
  assert.match(JSON.stringify(resource), /estimated_price/);

  const listed = await client.callTool({ name: 'list_my_collections', arguments: {} });
  assert.match(JSON.stringify(listed), /Test collection/);
  const listText = listed.content.find(block => block.type === 'text');
  assert(listText && listText.type === 'text');
  const collection = (JSON.parse(listText.text) as { id: number; name: string }[])
    .find(item => item.name === 'Test collection');
  assert(collection);
  const details = await client.callTool({ name: 'get_my_collection', arguments: { collection_id: collection.id } });
  assert.match(JSON.stringify(details), /items/);
  assert(calls.includes('GET /api/collections/'));
  assert(calls.includes('GET /api/collections/8/'));
});

test('validates input and keeps computed estimated price out of writes', async () => {
  const invalid = await client.callTool({ name: 'get_my_collection', arguments: { collection_id: 0 } });
  assert.equal(invalid.isError, true);
  const computedPrice = await client.callTool({ name: 'add_game_to_collection', arguments: {
    collection_id: 8,
    game_id: 21,
    platform_id: 2,
    region: 'pal',
    condition: 'cib',
    estimated_price: '99.99',
  } });
  assert.equal(computedPrice.isError, true);
  assert.equal(calls.some(call => call === 'POST /api/items/'), false);
  const result = await client.callTool({ name: 'add_game_to_collection', arguments: {
    collection_id: 8,
    game_id: 21,
    platform_id: 2,
    region: 'pal',
    condition: 'cib',
    purchase_price: '19.99',
  } });
  assert.match(JSON.stringify(result), /44/);
});
