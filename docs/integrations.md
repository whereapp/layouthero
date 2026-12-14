# AI, MCP and host integrations

This is a proposed contract; no endpoint or provider is live yet. The canonical expanded contract is [AI-MCP.md](production-plan/AI-MCP.md), including approval binding, CLI/SDK and security. Use it where proposals differ.

## Provider gateway

Define a provider interface for streaming messages, structured output, tool calls and cancellation. Discover capabilities (vision, context, tool calling, output schema) per model and fail explicitly when unsupported. Initially target an OpenAI-compatible endpoint, a native Anthropic or Gemini adapter and a mock provider. Additional providers and local endpoints follow verified compatibility. Keep providers replaceable.

User configuration includes provider type, base URL where applicable, model ID, capability overrides and limits. Secrets must be stored separately from project documents. Show estimated/actual costs only where supported and label estimates. Never imply that a chat subscription automatically includes API access.

## MCP server

Expose versioned, schema-validated tools. Proposed names:

| Tool | Purpose |
| --- | --- |
| get_document | Read scoped project metadata and revision |
| get_selection | Read selected nodes |
| get_node_tree | Read bounded subtree |
| propose_operations | Validate proposed batch and return a preview/diff |
| apply_operations | Apply approved batch against expected revision |
| get_history | Read authorized change history |
| export_design | Export an authorized selection or document |

The server should provide project resources and structured errors. Use the official MCP SDK; remote transport and authentication must follow the supported MCP specification. Local stdio integration requires a trusted local process, not browser execution.

## MCP client

Allow explicitly configured servers with scoped capabilities. List tools before granting access; treat tool output as untrusted. Deny external writes or disclosure by default, require user confirmation where appropriate, and support disconnect/revocation. Use a separately installed local bridge for local tools; bind it to loopback with authenticated sessions and origin checks.

## Example operation (illustrative, not a published schema)

```json
{
  "expectedRevision": 12,
  "operations": [
    {
      "type": "updateNode",
      "nodeId": "frame-1",
      "patch": {"name": "Dashboard"}
    }
  ]
}
```

Validate size, node references, allowed properties and permissions. Return an explicit conflict or validation error rather than partial mutation. Test denial, malformed inputs, replay/conflicts, cancellation and rollback.

## Figma and Penpot

Start with isolated plugin spikes. Record each host's API constraints, authentication, required permissions and supported node types. Import/export adapters must report loss of fidelity and preserve attribution. No full interoperability claims until tested on representative fixtures.
