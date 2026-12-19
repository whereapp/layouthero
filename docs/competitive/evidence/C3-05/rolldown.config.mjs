// Build the stdio MCP server bundle used for the C3-05 external client smoke.
// Run from repo root: apps/web/node_modules/.bin/rolldown -c docs/competitive/evidence/C3-05/rolldown.config.mjs
export default {
  input: new URL("../../../../packages/cli/src/index.ts", import.meta.url).pathname,
  platform: "node",
  output: {
    file: new URL("./lh-mcp-server.mjs", import.meta.url).pathname,
    format: "esm",
    codeSplitting: false,
  },
};
