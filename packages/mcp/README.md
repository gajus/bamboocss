# @bamboocss/mcp

MCP server for [Bamboo CSS](https://bamboocss.com). Exposes your project's design system — tokens, recipes, patterns,
conditions and usage reports — to AI assistants that speak the
[Model Context Protocol](https://modelcontextprotocol.io/).

## Usage

You do not normally install this. Run `bamboo init-mcp` in your project and it writes a config for your AI client that
starts the server on demand, pinned to the Bamboo version that generated it:

```json
{
  "mcpServers": {
    "bamboo": {
      "command": "npx",
      "args": ["-y", "@bamboocss/mcp@<version>"]
    }
  }
}
```

To run it by hand:

```bash
npx -y @bamboocss/mcp [--config <path>] [--cwd <dir>]
```

It speaks MCP over stdio and loads `bamboo.config.ts` from the working directory.

## Why it is a separate package

The protocol SDK pulls in an HTTP server and a JOSE implementation, roughly 18 MB, so it lives here rather than in
`@bamboocss/dev` and is downloaded only when an AI client asks for it.

## Documentation

[bamboocss.com/docs/ai/mcp-server](https://bamboocss.com/docs/ai/mcp-server)
