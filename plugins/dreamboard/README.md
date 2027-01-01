# Dreamboard plugin

Turn a game idea into a playable prototype with Codex, Claude Code, Antigravity, ChatGPT, or Claude and
[Dreamboard Studio](https://dreamboard.games). Choose a template, create and review
cards, write rules, set up a playtest table, and print a test deck. For custom game
rules and interfaces, develop the code, run checks, verify the build and playtest
the result.

Dreamboard is free to start. Create an account and sync a project to work on it
with your agent, or connect an existing project. Current allowances and plan
details are available in Studio, [pricing.md](https://dreamboard.games/pricing.md),
and the [service terms](https://dreamboard.games/paid-services).

## The Dreamboard MCP server

Tabletop designers can use an AI assistant to edit the same saved cards, reusable layouts,
rulebook and table setup they open in Studio. Start with a handful of cards, inspect the
rendered faces, then decide whether to print a deck, play with friends, or implement
rules in game code. The server is published on the
[Official MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=games.dreamboard/studio)
(`games.dreamboard/studio`) and [Glama](https://glama.ai/mcp/connectors/games.dreamboard/studio).
Start with the [Dreamboard MCP guide](https://dreamboard.games/mcp), the
[six prototype workflows](examples.md), or the [tool reference](tools.md) for prompts
and expected outputs.

## Install

For ChatGPT, find Dreamboard in the [app directory](https://chatgpt.com/apps) and connect your Dreamboard account.
See the [ChatGPT guide](https://dreamboard.games/connect/chatgpt) or the
[Claude connector guide](https://dreamboard.games/connect/claude) for setup in chat.

### Codex

Add this repository as a marketplace, then install Dreamboard from that marketplace:

```sh
codex plugin marketplace add dreamboard-games/dreamboard-sdk
codex plugin add dreamboard@dreamboard-games
```

The repo catalog lives in `.agents/plugins/marketplace.json`; Codex reads the
portable `plugins/dreamboard/plugin.json` manifest. The desktop app can also use
the repo marketplace through its Plugins directory.

### Claude Code

In Claude Code v2.1.275 or later, run:

```text
/plugin install dreamboard --marketplace dreamboard-games/dreamboard-sdk
```

Review the plugin and choose its installation scope. Older clients can run
`/plugin marketplace add dreamboard-games/dreamboard-sdk`, then
`/plugin install dreamboard@dreamboard-games`.

Claude uses `.claude-plugin/marketplace.json` and the plugin's Claude manifest.

### Antigravity

Install the plugin directly with the Antigravity CLI:

```sh
agy plugin install https://github.com/dreamboard-games/board-game-design-mcp
```

Or add only the remote server to `~/.gemini/config/mcp_config.json` (or inspect active
servers via **Additional Options (...) > MCP Servers**):

```json
{
  "mcpServers": {
    "dreamboard": {
      "url": "https://api.dreamboard.games/mcp"
    }
  }
}
```

To install from a local copy of this repository instead, place `plugins/dreamboard/`
under `.agents/plugins/dreamboard/` (workspace) or `~/.gemini/config/plugins/dreamboard/`
(global). It includes `.antigravity-plugin/plugin.json`, `mcp_config.json`,
`assets/icon.png`, and `skills/dreamboard/SKILL.md`. If you only want the skill alongside
a global MCP entry, place [SKILL.md](skills/dreamboard/SKILL.md) at
`.agents/skills/dreamboard/SKILL.md` or `~/.gemini/config/skills/dreamboard/SKILL.md`.
Do not add API keys or tokens to the configuration. Complete the browser OAuth sign-in
when prompted.

### Gemini CLI and VS Code

For Gemini CLI, merge this entry into `~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "dreamboard": { "httpUrl": "https://api.dreamboard.games/mcp" }
  }
}
```

For Copilot Chat in VS Code, run **MCP: Add Server**, choose **HTTP**, enter
`https://api.dreamboard.games/mcp`, and name it `dreamboard`. The workspace
configuration in `.vscode/mcp.json` has this shape:

```json
{
  "servers": {
    "dreamboard": { "type": "http", "url": "https://api.dreamboard.games/mcp" }
  }
}
```

These configurations follow the clients’ documented Streamable HTTP and OAuth
support. See [Gemini CLI MCP](https://geminicli.com/docs/tools/mcp-server/) and
[VS Code MCP](https://code.visualstudio.com/docs/copilot/customization/mcp-servers).

### Check the connection

Complete the browser sign-in and consent, then ask “Which saved Dreamboard projects
can I work on?” An empty list can be a successful connection. Check that you used
the same account in Studio and enabled cloud sync for the project. If the client
asks for an API key, check the URL and select remote HTTP with OAuth. If access
was revoked in Studio, reconnect and grant consent again.

## Use

Try “Help me make a two-player card game,” “Show me my cards,” or “Implement and
test this game's scoring.” Start with a few cards, try the core loop, then use
playtest feedback to refine the rules and expand the deck.

Only actively synced projects are available to the plugin. Device-only projects
still work in Studio. Use Studio's cloud project settings to choose which project
to connect; the agent can check your current sync allowance.

Reading uses the latest saved cloud revision. Card edits are validated and saved
directly to the synced project, even while Studio is closed. Concurrent changes
are checked against the saved revision. Each edit has a seven-day recovery receipt;
reverting writes a new revision and requires confirmation to replace subsequent edits.
This recovery is separate from the editor's local Undo.
Game code uses a private project repository and temporary, repository-scoped Git
credentials. Credentials expire after one hour and must be renewed through the
connection tool. Never paste a token into a remote URL or commit it.

Access can be revoked in Studio's Settings → MCP. Disabling project sync
stops new remote authoring access; already issued Git credentials expire at their
normal expiry.

## Maintainer checks

Validate a proposed registry record from this directory with
`mcp-publisher validate server.json` using the
[official publisher](https://github.com/modelcontextprotocol/registry/releases).
The hosted server listing is versioned independently of the SDK packages.

The plugin shares one skill and remote MCP endpoint across the three hosts. The
portable configuration uses `streamable-http`; Claude and Cursor's native
configuration uses their `http` spelling. It contains no credentials or local
server. The hosted endpoint and OAuth integration must be deployed before sign-in
works. Shipping these files does not deploy the service or publish the plugin to
a host's public directory.

```sh
claude plugin validate plugins/dreamboard
claude plugin validate .claude-plugin/marketplace.json
```

Validate `plugin.json` against its declared Agent Plugins schema. For `mcp.json`,
the generic 1.0.0 schema rejects the per-server `extensions` field that OpenAI
uses for OAuth. Verify its DCR settings in the OpenAI connection panel.
Before releasing changes to the skill or MCP, run the backend's
`mcpDocsReleaseCheck` Gradle task with `-PmcpSkillFile=<absolute path to this plugin’s skills/dreamboard/SKILL.md>`.
It checks this candidate and the bundled guides against the backend's advertised tools.
Label JSON call examples with the tool name after `json` on the opening fence.

Check all three catalog paths, then test sign-in and tool use in each
host against a deployed test backend before release. Local manifest validation
does not prove OAuth or Git permissions.

Format references: [Codex plugins](https://developers.openai.com/plugins/build/plugins),
[Claude plugins](https://code.claude.com/docs/en/discover-plugins).
