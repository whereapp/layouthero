// MCP types — M3-07 / C3-05.
// JSON-RPC 2.0 over stdio and remote (HTTP/SSE) transport.
// External client discovers versioned read/propose/apply/reject/undo/render tools;
// scope and auth enforced.
import type { PermissionManager } from "@layouthero/permissions";
export type McpTransport = "stdio" | "http" | "sse";

export interface McpJsonRpcRequest {
  jsonrpc: "2.0";
  id: string | number;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResult {
  jsonrpc: "2.0";
  id: string | number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export type McpToolHandler = (args: Record<string, unknown>, session: McpSession) => Promise<unknown>;

export interface McpTool {
  name: string;
  version?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: McpToolHandler;
  requiredScope: "preview" | "write" | "undo_redo";
}

export interface McpSession {
  id: string;
  transport: McpTransport;
  actorId: string;
  actorKind: string;
  connectedAt: string;
  lastActivityAt: string;
}

export interface McpServerOptions {
  transport: McpTransport;
  port?: number;
  path?: string;
  actorId?: string;
  actorKind?: string;
  permissions?: PermissionManager;
}

export interface McpServer {
  start(): Promise<void>;
  stop(): Promise<void>;
  registerTool(tool: McpTool): void;
  listTools(): McpTool[];
  handleRequest(raw: string): Promise<string | null>;
  isListening(): boolean;
}

export interface McpStdioIo {
  lines: AsyncIterable<string>;
  writeLine: (line: string) => void;
}
