// Public barrel exports — @layouthero/mcp (M3-07).
export type {
  McpTransport,
  McpJsonRpcRequest,
  McpJsonRpcResult,
  McpTool,
  McpSession,
  McpServerOptions,
  McpServer,
} from "./types";
export { McpServerImpl, createMcpServer, buildDefaultTools } from "./server";
