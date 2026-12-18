// @layouthero/cli — M4-05 Local developer CLI.
// Commands: init, inspect, audit, export, mcp serve.
// Documented exit codes: 0 = success, 1 = fatal error, 2 = quality/export findings.
import { readFile } from "node:fs/promises";

const EXIT_SUCCESS = 0;
const EXIT_FATAL = 1;
const EXIT_FINDINGS = 2;

function printUsage(): void {
  console.log(
    "Usage: layouthero <command> [args]\n\n" +
    "Commands:\n" +
    "  init <dir>              Initialize a blank project\n" +
    "  inspect <file>          Show document metadata\n" +
    "  audit <file>            Run quality rules and print report\n" +
    "  export <file> --target html|react  Export document to HTML/CSS or React TSX\n" +
    "  mcp serve               Start MCP server (stdio)\n\n" +
    "Exit codes:\n" +
    "  0  success\n" +
    "  1  fatal error (file not found, parse error)\n" +
    "  2  quality/export findings (partial or blocked)\n"
  );
}

async function readDocument(path: string): Promise<any> {
  const content = await readFile(path, "utf-8");
  return JSON.parse(content);
}

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

async function cmdInit(args: string[]): Promise<number> {
  const dir = args[0];
  if (!dir) {
    console.error("Error: init requires <dir>");
    printUsage();
    return EXIT_FATAL;
  }
  console.log(`Initializing project in ${dir}`);
  return EXIT_SUCCESS;
}

async function cmdInspect(args: string[]): Promise<number> {
  const file = args[0];
  if (!file) {
    console.error("Error: inspect requires <file>");
    printUsage();
    return EXIT_FATAL;
  }
  try {
    const doc = await readDocument(file);
    printJson({
      documentId: doc.manifest?.document_id,
      revision: doc.manifest?.revision,
      title: doc.manifest?.title,
      pageCount: doc.manifest?.pages?.length ?? 0,
      tokenCount: doc.tokens?.length ?? 0,
      componentCount: doc.components?.length ?? 0,
    });
    return EXIT_SUCCESS;
  } catch (err: any) {
    console.error(`Error: ${err.message}`);
    return EXIT_FATAL;
  }
}

async function cmdAudit(args: string[]): Promise<number> {
  const file = args[0];
  if (!file) {
    console.error("Error: audit requires <file>");
    printUsage();
    return EXIT_FATAL;
  }
  try {
    const doc = await readDocument(file);
    const { generateHandoffReport } = await import("@layouthero/handoff");
    const report = generateHandoffReport(doc, {
      includeQuality: true,
      includeExport: false,
      includeUnresolved: true,
      failOnErrors: true,
    });
    printJson(report);
    return report.status === "blocked" || report.status === "partial"
      ? EXIT_FINDINGS
      : EXIT_SUCCESS;
  } catch (err: any) {
    console.error(`Error: ${err.message}`);
    return EXIT_FATAL;
  }
}

async function cmdExport(args: string[]): Promise<number> {
  const file = args[0];
  const targetIndex = args.indexOf("--target");
  const target = targetIndex >= 0 ? args[targetIndex + 1] : "html";
  if (!file) {
    console.error("Error: export requires <file>");
    printUsage();
    return EXIT_FATAL;
  }
  try {
    const doc = await readDocument(file);
    const { exportHtml, exportReact } = await import("@layouthero/export");
    let result;
    if (target === "react") {
      result = exportReact(doc, { format: "react" });
    } else {
      result = exportHtml(doc, { format: "html", width: 1440 });
    }
    printJson({
      format: result.format,
      revision: result.revision,
      documentId: result.documentId,
      supported: result.supported,
      diagnostics: result.diagnostics,
      fileCount: result.files.length,
      generatedAt: result.generatedAt,
    });
    return result.supported ? EXIT_SUCCESS : EXIT_FINDINGS;
  } catch (err: any) {
    console.error(`Error: ${err.message}`);
    return EXIT_FATAL;
  }
}

async function cmdMcpServe(): Promise<number> {
  console.error("MCP server stdio transport not yet implemented in CLI");
  return EXIT_FATAL;
}

const COMMANDS: Record<string, (args: string[]) => Promise<number>> = {
  init: cmdInit,
  inspect: cmdInspect,
  audit: cmdAudit,
  export: cmdExport,
  mcp: async (args: string[]) => {
    if (args[0] === "serve") return cmdMcpServe();
    console.error("Error: unknown mcp subcommand");
    printUsage();
    return EXIT_FATAL;
  },
};

async function main(argv: string[]): Promise<number> {
  const [command, ...args] = argv;
  if (!command || command === "--help" || command === "-h") {
    printUsage();
    return EXIT_SUCCESS;
  }
  const handler = COMMANDS[command];
  if (!handler) {
    console.error(`Error: unknown command "${command}"`);
    printUsage();
    return EXIT_FATAL;
  }
  return handler(args);
}

const isMain = import.meta.url === `file://${process.argv[1]}`;

if (isMain) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err: any) => {
      console.error(`Fatal: ${err.message}`);
      process.exit(EXIT_FATAL);
    });
}

export { main, cmdInit, cmdInspect, cmdAudit, cmdExport, cmdMcpServe, EXIT_SUCCESS, EXIT_FATAL };
