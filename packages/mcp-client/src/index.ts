// Public barrel exports — @layouthero/mcp-client (M3-08).
export type {
  McpClientTransport,
  McpClientOptions,
  McpClient,
  Connection,
  SsrfPolicy,
  ConnectionRegistry,
} from "./types";
export { McpClientImpl } from "./client";
export { ConnectionRegistryImpl, createConnectionRegistry } from "./registry";
