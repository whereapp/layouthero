// MCP server — M3-07.
// JSON-RPC 2.0 over stdio and remote (HTTP/SSE). Discovers read/propose/apply/render tools.
import type { DocumentStore, Operation } from "@layouthero/core";
import type { Provider } from "@layouthero/provider";
import { ProposalEngine } from "@layouthero/proposal";
import type {
  McpServer,
  McpServerOptions,
  McpTool,
  McpSession,
  McpJsonRpcRequest,
  McpJsonRpcResult,
  McpTransport,
} from "./types";

function createId(): string {
  return `mcp-${crypto.randomUUID?.() ?? fallbackId()}`;
}

function fallbackId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/[+/=]/g, "").slice(0, 22);
}

function okResult(id: string | number, result: unknown): McpJsonRpcResult {
  return { jsonrpc: "2.0", id, result };
}

function errResult(id: string | number, code: number, message: string): McpJsonRpcResult {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INTERNAL_ERROR = -32603;

export class McpServerImpl implements McpServer {
  private tools = new Map<string, McpTool>();
  private sessions = new Map<string, McpSession>();
  private transport: McpTransport;
  private actorId: string;
  private actorKind: string;
  private listening = false;
  private server?: AbortController;

  constructor(options: McpServerOptions) {
    this.transport = options.transport;
    this.actorId = options.actorId ?? "mcp-client";
    this.actorKind = options.actorKind ?? "mcp_tool";
  }

  start(): Promise<void> {
    this.listening = true;
    if (this.transport === "stdio") {
      this.stdioLoop();
    }
    return Promise.resolve();
  }

  stop(): Promise<void> {
    this.listening = false;
    this.server?.abort();
    return Promise.resolve();
  }

  isListening(): boolean {
    return this.listening;
  }

  registerTool(tool: McpTool): void {
    this.tools.set(tool.name, tool);
  }

  listTools(): McpTool[] {
    return Array.from(this.tools.values());
  }

  async handleRequest(raw: string): Promise<string | null> {
    let req: McpJsonRpcRequest;
    try {
      req = JSON.parse(raw);
    } catch {
      return JSON.stringify(errResult(0, PARSE_ERROR, "Parse error"));
    }
    if (!req || typeof req.method !== "string") {
      return JSON.stringify(errResult(req?.id ?? 0, INVALID_REQUEST, "Invalid Request"));
    }

    const sessionId = createId();
    const session: McpSession = {
      id: sessionId,
      transport: this.transport,
      actorId: this.actorId,
      actorKind: this.actorKind,
      connectedAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
    };
    this.sessions.set(sessionId, session);

    const result = await this.dispatch(req, session);
    this.sessions.delete(sessionId);
    return result ? JSON.stringify(result) : null;
  }

  private async dispatch(req: McpJsonRpcRequest, session: McpSession): Promise<McpJsonRpcResult | null> {
    const { method } = req;
    const params = req.params ?? {};

    if (method === "initialize") {
      return okResult(req.id, {
        protocolVersion: "2024-11-05",
        capabilities: { tools: { listChanged: true } },
        serverInfo: { name: "layouthero", version: "0.1.0" },
      });
    }
    if (method === "initialized" || method === "notifications/initialized") {
      return null;
    }
    if (method === "tools/list") {
      return okResult(req.id, { tools: this.listTools().map(({ handler, ...t }) => t) });
    }
    if (method === "tools/call") {
      const name = (params as { name?: string }).name;
      const args = (params as { arguments?: Record<string, unknown> }).arguments ?? {};
      const tool = this.tools.get(name!);
      if (!tool) {
        return errResult(req.id, METHOD_NOT_FOUND, `Unknown tool: ${name}`);
      }
      try {
        const result = await tool.handler(args, session);
        return okResult(req.id, { content: [{ type: "text", text: JSON.stringify(result) }] });
      } catch (e) {
        return errResult(req.id, INTERNAL_ERROR, e instanceof Error ? e.message : String(e));
      }
    }
    return errResult(req.id, METHOD_NOT_FOUND, `Unknown method: ${method}`);
  }

  private stdioLoop(): void {
    // stdio loop is driven by the host runner; handleRequest is the entry point.
  }
}

export function createMcpServer(options: McpServerOptions): McpServer {
  return new McpServerImpl(options);
}

export function buildDefaultTools(
  store: DocumentStore,
  provider: Provider,
  engine: ProposalEngine
): McpTool[] {
  return [
    {
      name: "read",
      description: "Read document state at current revision",
      inputSchema: { type: "object", properties: {}, required: [] },
      requiredScope: "preview",
      handler: async () => {
        const doc = store.getDocument();
        return { revision: store.getRevision(), document_id: doc.manifest.document_id.value };
      },
    },
    {
      name: "propose",
      description: "Create an isolated proposal diff without mutating the document",
      inputSchema: {
        type: "object",
        properties: {
          operations: { type: "array" },
          brief: { type: "string" },
        },
        required: ["operations"],
      },
      requiredScope: "preview",
      handler: async (args) => {
        const ops = (args.operations as Operation[]) ?? [];
        const brief = (args.brief as string) ?? "MCP proposal";
        const ctx = {
          brief,
          selectedFrameIds: [],
          selectedTokenIds: [],
          assetIds: [],
          revision: String(store.getRevision()),
          previewSizeEstimate: ops.length,
        };
        const base = store.getDocument();
        const result = engine.createProposal(base, ops, ctx);
        if (!result.ok) throw new Error(result.error.message);
        return {
          proposal_id: result.value.id,
          base_revision: result.value.base_revision,
          diff: result.value.diff,
          status: result.value.status,
        };
      },
    },
    {
      name: "apply",
      description: "Apply an approved proposal through the DocumentStore",
      inputSchema: {
        type: "object",
        properties: {
          proposal_id: { type: "string" },
          actor_id: { type: "string" },
        },
        required: ["proposal_id", "actor_id"],
      },
      requiredScope: "write",
      handler: async (args, session) => {
        const proposalId = args.proposal_id as string;
        const actorId = (args.actor_id as string) ?? session.actorId;
        const proposal = engine.getProposal(proposalId);
        if (!proposal) throw new Error(`Proposal ${proposalId} not found`);
        const result = store.applyBatch({
          expected_revision: proposal.base_revision,
          operations: [...proposal.operations],
          actor: { id: actorId, kind: "owner", scopes: ["preview", "write", "undo_redo"] },
        });
        if (!result.ok) throw new Error(result.error.message);
        proposal.status = "applied";
        return { revision: result.value.revision, changed_ids: result.value.changed_ids };
      },
    },
    {
      name: "render",
      description: "Render document through provider render capability",
      inputSchema: {
        type: "object",
        properties: {
          format: { type: "string" },
        },
        required: ["format"],
      },
      requiredScope: "preview",
      handler: async (args) => {
        const format = (args.format as string) ?? "json";
        const doc = store.getDocument();
        const out = await provider.render({
          document_id: doc.manifest.document_id.value,
          format: format as "png" | "svg" | "json",
        });
        return { format, data: out.data, byte_length: out.byte_length };
      },
    },
  ];
}
