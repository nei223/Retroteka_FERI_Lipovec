import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as z from 'zod/v4';

const apiRoot = (process.env.RETROTEKA_API_URL || 'http://localhost:8000/api').replace(/\/+$/, '');
const username = process.env.RETROTEKA_USERNAME;
const password = process.env.RETROTEKA_PASSWORD;

type Session = { access: string; refresh: string };
let session: Session | undefined;

class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

async function request(path: string, init: RequestInit = {}, authenticated = true): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');

  if (authenticated) {
    const token = await getAccessToken();
    headers.set('authorization', `Bearer ${token}`);
  }

  let response = await fetch(`${apiRoot}${path}`, { ...init, headers });
  if (response.status === 401 && authenticated) {
    session = undefined;
    headers.set('authorization', `Bearer ${await getAccessToken()}`);
    response = await fetch(`${apiRoot}${path}`, { ...init, headers });
  }
  if (!response.ok) {
    const detail = await response.text();
    throw new ApiError(`Retroteka API returned ${response.status}${detail ? `: ${detail.slice(0, 400)}` : ''}`, response.status);
  }
  return response;
}

async function getAccessToken(): Promise<string> {
  if (session?.access) return session.access;
  if (!username || !password) throw new ApiError('Set RETROTEKA_USERNAME and RETROTEKA_PASSWORD in the server environment.');

  const response = await request('/auth/login/', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  }, false);
  session = await response.json() as Session;
  return session.access;
}

async function json(path: string, init?: RequestInit): Promise<unknown> {
  return (await request(path, init)).json();
}

function textResult(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

export function createServer() {
  const server = new McpServer({ name: 'retroteka', version: '1.0.0' });

  server.registerResource(
    'collection-data-model',
    'retroteka://data-model/collections',
    { title: 'Retroteka collection data model', description: 'Collection and collection item fields, ownership, and supported codes.', mimeType: 'text/markdown' },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: 'text/markdown',
        text: [
          '# Retroteka collection data model',
          '- A collection belongs to one authenticated user and has name, description, visibility, and items.',
          '- A collection item references a game and a supported platform release.',
          '- Region codes: `pal`, `ntsc_u`, `ntsc_j`.',
          '- Condition codes: `loose`, `cib`, `new`.',
          '- `purchase_price` is nullable and non-negative. `estimated_price` is computed by the backend and cannot be set by API clients.',
          '- Duplicate collection items are allowed; each item is a separate owned copy.',
          '- Collection and item endpoints enforce ownership using the authenticated account.',
        ].join('\n'),
      }],
    }),
  );

  server.registerTool('list_my_collections', {
    description: 'Read collections belonging to the configured Retroteka account. Does not expose other users\' private collections.',
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true },
  }, async () => textResult(await json('/collections/')));

  server.registerTool('get_my_collection', {
    description: 'Read one of the configured account\'s collections, including its games. The backend checks collection ownership.',
    inputSchema: z.object({ collection_id: z.number().int().positive() }).strict(),
    annotations: { readOnlyHint: true },
  }, async ({ collection_id }) => textResult(await json(`/collections/${collection_id}/`)));

  server.registerTool('search_games', {
    description: 'Search Retroteka games by a title query of at least three characters. This may also use the backend\'s configured game provider.',
    inputSchema: z.object({ query: z.string().trim().min(3).max(200) }).strict(),
    annotations: { readOnlyHint: true },
  }, async ({ query }) => textResult(await json(`/games/search/?q=${encodeURIComponent(query)}`)));

  server.registerTool('add_game_to_collection', {
    description: 'Add a game copy to a collection owned by the configured account. This writes data and can trigger backend price lookup. estimated_price is intentionally not accepted.',
    inputSchema: z.object({
      collection_id: z.number().int().positive(),
      game_id: z.number().int().positive(),
      platform_id: z.number().int().positive(),
      region: z.enum(['pal', 'ntsc_u', 'ntsc_j']),
      condition: z.enum(['loose', 'cib', 'new']),
      purchase_price: z.string().regex(/^\d{1,6}(\.\d{1,2})?$/).nullable().optional(),
      notes: z.string().max(1000).optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ collection_id, game_id, platform_id, region, condition, purchase_price, notes }) => {
    const result = await json('/items/', {
      method: 'POST',
      body: JSON.stringify({
        collection: collection_id,
        game: game_id,
        platform: platform_id,
        region,
        condition,
        purchase_price: purchase_price ?? null,
        notes: notes ?? '',
      }),
    });
    return textResult(result);
  });

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  serveStdio(createServer);
}
