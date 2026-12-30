# Retroteka MCP server

This local MCP server gives an agent access to the existing Retroteka REST API. It uses the official MCP TypeScript SDK and the existing username/password login endpoint; it does not add a backend key, endpoint, model, migration, or dependency to the Django or React applications.

## Requirements and startup

Use Node.js 20 or later. Start Retroteka first with `docker compose up --build` from the repository root, then install and run this isolated MCP package:

```powershell
cd mcp-server
npm install
$env:RETROTEKA_API_URL = 'http://localhost:8000/api'
$env:RETROTEKA_USERNAME = 'your-dedicated-agent-account'
$env:RETROTEKA_PASSWORD = 'password-set-outside-the-repository'
npm start
```

The server reads credentials only from its process environment. Create a separate ordinary Collector account for the agent through the existing application registration flow. Do not put credentials in this repository, `.env`, or Codex configuration. The API URL defaults to `http://localhost:8000/api`.

Codex CLI reads project MCP servers from `.codex/config.toml`. Add this section to the existing file (keep its current settings):

```toml
[mcp_servers.retroteka]
command = "node"
args = ["mcp-server/node_modules/tsx/dist/cli.mjs", "mcp-server/src/index.ts"]
env_vars = ["RETROTEKA_API_URL", "RETROTEKA_USERNAME", "RETROTEKA_PASSWORD"]
```

Set those environment variables in the shell that launches Codex, then restart Codex and verify with `codex mcp list`. The MCP server uses stdio; its protocol output is reserved for MCP messages.

## Tools

| Tool | Purpose | Writes data? |
|---|---|---|
| `list_my_collections` | Lists collections visible to the configured user. | No |
| `get_my_collection` | Reads one owned collection and its items. | No |
| `search_games` | Searches game titles through the existing API. | No |
| `add_game_to_collection` | Adds a game copy to an owned collection; validates identifiers, model choice codes, price format, and notes length. The backend may perform its existing price lookup. | Yes |

All collection and item access is authenticated with the dedicated account and remains subject to backend ownership permissions. The write tool does not accept `estimated_price`, which is calculated by the backend. The MCP schemas reject invalid IDs, unsupported region/condition codes, malformed prices, short search terms, and overlong notes before making API calls.

## Resource

`retroteka://data-model/collections` describes collections, item ownership, supported region and condition codes, and the distinction between purchase and backend-computed estimated prices.

## Example agent use

Ask the agent: “Use Retroteka MCP to list my collections, then open the collection named Test collection and report its item count.” The expected flow calls `list_my_collections`, identifies its numeric ID, then calls `get_my_collection`. The automated MCP integration test demonstrates those two tool calls against an isolated fake API, so it needs no real credentials and does not change application data.

## Tests

From `mcp-server/`, run:

```powershell
npm run typecheck
npm test
```

Tests start the MCP server as a child process, connect with the official MCP client SDK, and use an in-memory fake HTTP API. They verify discovery of tools/resources, multiple tool calls, input validation, and omission of `estimated_price` from writes.
