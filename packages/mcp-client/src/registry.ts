// Connection registry — M3-08.
// Register/connect/disconnect MCP connections with SSRF controls (allowed hosts).
import type { McpClientTransport, Connection, SsrfPolicy, ConnectionRegistry } from "./types";
import { McpClientImpl } from "./client";
import { createMcpServer } from "@layouthero/mcp";
import type { McpServer } from "@layouthero/mcp";

function createId(): string {
  return `conn-${crypto.randomUUID?.() ?? fallbackId()}`;
}

function fallbackId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/[+/=]/g, "").slice(0, 22);
}

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "::1") return true;
  if (h.startsWith("10.")) return true;
  if (h.startsWith("172.")) {
    const parts = h.split(".");
    const second = Number(parts[1]);
    if (!Number.isNaN(second) && second >= 16 && second <= 31) return true;
  }
  if (h.startsWith("192.168.")) return true;
  return false;
}

export class ConnectionRegistryImpl implements ConnectionRegistry {
  private connections = new Map<string, Connection>();
  private clients = new Map<string, McpClientImpl>();
  private servers = new Map<string, { server: McpServer }>();
  private policy: SsrfPolicy = { allowedHosts: [], blockPrivateRanges: true };

  register(transport: McpClientTransport, url?: string, allowedHosts?: string[]): Connection {
    const id = createId();
    const conn: Connection = {
      id,
      transport,
      url,
      connectedAt: new Date().toISOString(),
      connected: false,
    };
    this.connections.set(id, conn);
    if (allowedHosts) {
      this.policy = { ...this.policy, allowedHosts };
    }
    return conn;
  }

  get(id: string): Connection | undefined {
    return this.connections.get(id);
  }

  list(): Connection[] {
    return Array.from(this.connections.values());
  }

  async connect(id: string): Promise<McpClientImpl> {
    const conn = this.connections.get(id);
    if (!conn) throw new Error(`Connection ${id} not found`);
    if (conn.connected) return this.clients.get(id)!;

    const host = conn.url ? new URL(conn.url).hostname : "";
    if (!this.isAllowedHost(host)) {
      throw new Error(`Host '${host}' not allowed by SSRF policy`);
    }

    const client = new McpClientImpl({ transport: conn.transport, url: conn.url });
    if (conn.transport === "stdio") {
      const server = createMcpServer({ transport: "stdio" });
      client.bindServer(server);
      this.servers.set(id, { server });
    }
    await client.connect();
    conn.connected = true;
    this.clients.set(id, client);
    return client;
  }

  disconnect(id: string): boolean {
    const conn = this.connections.get(id);
    if (!conn) return false;
    const client = this.clients.get(id);
    if (client) client.close();
    this.clients.delete(id);
    this.servers.delete(id);
    conn.connected = false;
    return true;
  }

  isAllowedHost(host: string): boolean {
    if (!host) return true;
    if (this.policy.allowedHosts.length > 0 && !this.policy.allowedHosts.includes(host)) return false;
    if (this.policy.blockPrivateRanges && isPrivateHost(host)) return false;
    return true;
  }

  setSsrfPolicy(policy: SsrfPolicy): void {
    this.policy = policy;
  }

  getSsrfPolicy(): SsrfPolicy {
    return { ...this.policy };
  }
}

export function createConnectionRegistry(): ConnectionRegistry {
  return new ConnectionRegistryImpl();
}
