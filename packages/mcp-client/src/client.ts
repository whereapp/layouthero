// MCP client — M3-08.
// JSON-RPC 2.0 client over in-memory (McpServer) and HTTP (fetch) transport.
import type { McpServer } from "@layouthero/mcp";
import type { McpClient, McpClientOptions, McpClientTransport } from "./types";

let requestId = 0;

function nextId(): string {
  return `client-${++requestId}`;
}

export class McpClientImpl implements McpClient {
  private transport: McpClientTransport;
  private url?: string;
  private server?: McpServer;
  private connected = false;

  constructor(options: McpClientOptions) {
    this.transport = options.transport;
    this.url = options.url;
  }

  bindServer(server: McpServer): void {
    this.server = server;
  }

  async connect(): Promise<void> {
    if (this.transport === "http" && !this.url) {
      throw new Error("HTTP transport requires a url");
    }
    this.connected = true;
  }

  close(): void {
    this.connected = false;
    this.server = undefined;
  }

  isConnected(): boolean {
    return this.connected;
  }

  private async jsonRpc(method: string, params?: Record<string, unknown>): Promise<unknown> {
    if (this.transport === "http" && this.url) {
      const res = await fetch(this.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: nextId(), method, params }),
      });
      const body = await res.json();
      if (body.error) throw new Error(body.error.message || `RPC error ${body.error.code}`);
      return body.result;
    }
    if (this.server) {
      const raw = await this.server.handleRequest(
        JSON.stringify({ jsonrpc: "2.0", id: nextId(), method, params })
      );
      if (!raw) throw new Error(`No response for method ${method}`);
      const parsed = JSON.parse(raw);
      if (parsed.error) throw new Error(parsed.error.message || `RPC error ${parsed.error.code}`);
      return parsed.result;
    }
    throw new Error("No transport bound");
  }

  async request(method: string, params?: Record<string, unknown>): Promise<unknown> {
    if (!this.connected) throw new Error("Client not connected");
    return this.jsonRpc(method, params);
  }

  async listTools(): Promise<Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>> {
    const res = await this.request("tools/list");
    return (res as { tools: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }> }).tools;
  }

  async callTool(name: string, args?: Record<string, unknown>): Promise<unknown> {
    const res = await this.request("tools/call", { name, arguments: args ?? {} });
    return res;
  }
}
