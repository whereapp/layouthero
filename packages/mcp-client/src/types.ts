// MCP client types — M3-08.
// JSON-RPC client over stdio/HTTP, connection registry, scoped permissions,
// SSRF controls (allowed hosts), untrusted output handling.
export type McpClientTransport = "stdio" | "http";

export interface McpClientOptions {
  transport: McpClientTransport;
  url?: string;
  allowedHosts?: string[];
}

export interface McpClient {
  connect(): Promise<void>;
  close(): void;
  request(method: string, params?: Record<string, unknown>): Promise<unknown>;
  listTools(): Promise<Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>>;
  callTool(name: string, args?: Record<string, unknown>): Promise<unknown>;
  isConnected(): boolean;
}

export interface Connection {
  id: string;
  transport: McpClientTransport;
  url?: string;
  connectedAt: string;
  connected: boolean;
}

export interface SsrfPolicy {
  allowedHosts: string[];
  blockPrivateRanges: boolean;
}

export interface ConnectionRegistry {
  register(transport: McpClientTransport, url?: string, allowedHosts?: string[]): Connection;
  get(id: string): Connection | undefined;
  list(): Connection[];
  connect(id: string): Promise<McpClient>;
  disconnect(id: string): boolean;
  isAllowedHost(host: string): boolean;
  setSsrfPolicy(policy: SsrfPolicy): void;
  getSsrfPolicy(): SsrfPolicy;
}
