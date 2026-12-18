import { describe, it, expect } from "vitest";
import {
  DocumentStore,
  parseId,
  FORMAT_VERSION,
  createOwnerActor,
  type Document,
} from "@layouthero/core";
import { MockProvider, createDefaultMockConfig } from "@layouthero/provider";
import { ProposalEngine } from "@layouthero/proposal";
import { createMcpServer, buildDefaultTools } from "@layouthero/mcp";
import { createConnectionRegistry, McpClientImpl } from "./index";

function makeStore(): DocumentStore {
  const page = {
    id: parseId("page-1"),
    name: "page-1",
    nodes: [{
      id: parseId("n-1"), kind: "rect", name: "n-1", parent_id: null, children: [],
      visible: true, locked: false,
      geometry: { x: 0, y: 0, width: 10, height: 10, rotation: 0 },
      layout: { kind: "none" }, size_mode: ["fixed", "fixed"], min: [0, 0], max: [100, 100],
      paint: { kind: "none" }, asset_ref: null, component_ref: null, overrides: {}, semantic_role: null,
    }],
    ordered_root_ids: [parseId("n-1")],
  };
  return new DocumentStore({
    document: {
      manifest: {
        format_version: FORMAT_VERSION, document_id: parseId("doc-1"), project_id: parseId("proj-1"),
        title: "T", created_at: "2026-12-17T00:00:00Z", updated_at: "2026-12-17T00:00:00Z",
        pages: [page], active_branch: null, revision: 1,
      },
      tokens: [], components: [],
    } as unknown as Document,
    defaultActor: createOwnerActor("owner-1"),
  });
}

describe("MCP client registry", () => {
  it("register/list/get connections", () => {
    const registry = createConnectionRegistry();
    const c1 = registry.register("stdio");
    const c2 = registry.register("http", "http://example.com/mcp");
    expect(registry.list()).toHaveLength(2);
    expect(registry.get(c1.id)?.id).toBe(c1.id);
    expect(registry.get(c2.id)?.url).toBe("http://example.com/mcp");
    expect(registry.get("missing")).toBeUndefined();
  });

  it("SSRF allows listed host and blocks private", () => {
    const registry = createConnectionRegistry();
    registry.setSsrfPolicy({ allowedHosts: ["api.example.com"], blockPrivateRanges: true });
    expect(registry.isAllowedHost("api.example.com")).toBe(true);
    expect(registry.isAllowedHost("localhost")).toBe(false);
    expect(registry.isAllowedHost("127.0.0.1")).toBe(false);
    expect(registry.isAllowedHost("10.0.0.1")).toBe(false);
    expect(registry.isAllowedHost("192.168.1.1")).toBe(false);
    expect(registry.isAllowedHost("unknown.com")).toBe(false);
  });

  it("connect to unallowed host throws", async () => {
    const registry = createConnectionRegistry();
    registry.setSsrfPolicy({ allowedHosts: ["api.example.com"], blockPrivateRanges: true });
    registry.register("http", "http://localhost/mcp");
    await expect(registry.connect("conn-localhost")).rejects.toThrow();
    // register returns connection with id; use actual id
    const conns = registry.list();
    const localhostConn = conns.find((c) => c.url?.includes("localhost"));
    await expect(registry.connect(localhostConn!.id)).rejects.toThrow();
  });

  it("disconnect sets connected false", async () => {
    const registry = createConnectionRegistry();
    const conn = registry.register("stdio");
    const client = await registry.connect(conn.id);
    expect(client.isConnected()).toBe(true);
    expect(registry.disconnect(conn.id)).toBe(true);
    expect(client.isConnected()).toBe(false);
  });
});

describe("MCP client over in-memory server", () => {
  it("connects, lists tools, calls read", async () => {
    const store = makeStore();
    const provider = new MockProvider(createDefaultMockConfig());
    const engine = new ProposalEngine();
    const server = createMcpServer({ transport: "stdio" });
    for (const t of buildDefaultTools(store, provider, engine)) server.registerTool(t);
    const client = new McpClientImpl({ transport: "stdio" });
    client.bindServer(server);
    await client.connect();
    const tools = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toContain("read");
    expect(names).toContain("propose");
    expect(names).toContain("apply");
    expect(names).toContain("render");
    const res = await client.callTool("read", {});
    expect(JSON.stringify(res)).toContain("1");
    client.close();
  });

  it("unknown method throws", async () => {
    const server = createMcpServer({ transport: "stdio" });
    const client = new McpClientImpl({ transport: "stdio" });
    client.bindServer(server);
    await client.connect();
    await expect(client.request("not/a/method")).rejects.toThrow();
    client.close();
  });
});
