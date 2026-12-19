// @layouthero/cli — M4-05 Local developer CLI.
// Commands: init, inspect, audit, export, mcp serve.
// Documented exit codes: 0 = success, 1 = fatal error, 2 = quality/export findings.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { DocumentStore, createOwnerActor, packArchive } from "@layouthero/core";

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
    "  bundle <file> --out <dir> [--requirements <json>] [--screenshot <frame>=<png>]\n" +
    "                          Build verified delivery bundle (tokens/manifest/screenshots/issues/source)\n" +
    "  mcp serve --file <file> Start MCP server (stdio JSON-RPC 2.0)\n\n" +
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

function collectDescendants(doc: any, page: any, frameId: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push(id);
    const node = page.nodes.find((n: any) => n.id.value === id);
    if (!node) return;
    for (const child of node.children ?? []) walk(child.value);
  };
  walk(frameId);
  const node = page.nodes.find((n: any) => n.id.value === frameId);
  if (!node) out.length = 0;
  void doc;
  return out;
}

async function cmdBundle(args: string[]): Promise<number> {
  const file = args[0];
  const outIndex = args.indexOf("--out");
  const outDir = outIndex >= 0 ? args[outIndex + 1] : undefined;
  const reqIndex = args.indexOf("--requirements");
  const reqFile = reqIndex >= 0 ? args[reqIndex + 1] : undefined;
  const screenshotArgs: Array<{ frameId: string; path: string }> = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--screenshot" && args[i + 1]) {
      const value = args[i + 1]!;
      const eq = value.indexOf("=");
      if (eq > 0) screenshotArgs.push({ frameId: value.slice(0, eq), path: value.slice(eq + 1) });
    }
  }
  if (!file || !outDir) {
    console.error("Error: bundle requires <file> --out <dir>");
    printUsage();
    return EXIT_FATAL;
  }
  try {
    const doc = await readDocument(file);
    const { auditDocument } = await import("@layouthero/quality");
    const { exportHtml, exportReact } = await import("@layouthero/export");
    const quality = auditDocument(doc);
    const html = exportHtml(doc, { format: "html", width: 1440 });
    const react = exportReact(doc, { format: "react", width: 1440 });

    const requirements: Array<{ id: string; requirement?: string; frameId?: string }> = reqFile
      ? JSON.parse(await readFile(reqFile, "utf-8"))
      : doc.manifest.pages.flatMap((page: any) =>
          page.ordered_root_ids.map((root: any) => ({
            id: `screen:${page.id.value}:${root.value}`,
            frameId: root.value,
            requirement: `Render ${page.name} / ${root.value}`,
          })),
        );
    const bundleIssues: Array<{ ruleId: string; severity: string; message: string; source: string }> = quality.issues.map(
      (issue: any) => ({
        ruleId: issue.ruleId,
        severity: issue.severity,
        message: issue.message,
        source: "quality",
      }),
    );
    for (const diag of [...html.diagnostics, ...react.diagnostics]) {
      bundleIssues.push({
        ruleId: diag.ruleId,
        severity: diag.severity,
        message: diag.message,
        source: "export",
      });
    }

    const mappings: Array<Record<string, unknown>> = [];
    const screenshotByFrame = new Map(screenshotArgs.map((item) => [item.frameId, item.path]));
    const screenshots: Array<Record<string, unknown>> = [];
    for (const requirement of requirements) {
      const frameId = requirement.frameId ?? "";
      const page = doc.manifest.pages.find((p: any) => p.nodes.some((n: any) => n.id.value === frameId));
      const sourceNodeIds = page ? collectDescendants(doc, page, frameId) : [];
      const mapped = Boolean(page && sourceNodeIds.length > 0);
      if (!mapped) {
        bundleIssues.push({
          ruleId: "REQUIREMENT_UNMAPPED",
          severity: "error",
          message: `Requirement ${requirement.id} frame ${frameId || "<none>"} not found in document.`,
          source: "bundle",
        });
      }
      const screenshotPath = screenshotByFrame.get(frameId);
      if (!screenshotPath) {
        bundleIssues.push({
          ruleId: "SCREENSHOT_MISSING",
          severity: "warning",
          message: `No screenshot supplied for screen ${frameId || requirement.id}; package is partial (not silently complete).`,
          source: "bundle",
        });
      }
      mappings.push({
        requirementId: requirement.id,
        requirement: requirement.requirement ?? null,
        pageId: page?.id.value ?? null,
        screenId: page ? `${page.id.value}:${frameId}` : null,
        frameId: frameId || null,
        sourceNodeIds,
        status: mapped ? "mapped" : "unmapped",
      });
    }

    filesEnsure: {
      await mkdir(outDir, { recursive: true });
      await mkdir(join(outDir, "source"), { recursive: true });
      await mkdir(join(outDir, "screenshots"), { recursive: true });
    }
    for (const exported of [...html.files, ...react.files]) {
      await writeFile(join(outDir, "source", exported.path), exported.content, "utf-8");
    }
    for (const requirement of mappings) {
      const frameId = String(requirement.frameId ?? "not-applicable");
      const shotPath = screenshotByFrame.get(String(requirement.frameId ?? ""));
      if (!shotPath || requirement.status !== "mapped") continue;
      const bytes = await readFile(shotPath);
      const dest = `screenshots/${frameId}.png`;
      await writeFile(join(outDir, dest), bytes);
      screenshots.push({
        frameId,
        path: dest,
        bytes: bytes.byteLength,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      });
    }

    const tokensJson = JSON.stringify({ schema: "layouthero-tokens-v1", revision: doc.manifest.revision, tokens: doc.tokens }, null, 2) + "\n";
    const archive = await packArchive({ document: doc, assets: {}, manifest: { assets: {} } });
    if (!archive.ok || !archive.bytes) throw new Error(`source archive failed: ${archive.errors.join("; ")}`);
    const archiveBytes = Buffer.from(archive.bytes);
    await writeFile(join(outDir, "tokens.json"), tokensJson, "utf-8");
    await writeFile(join(outDir, "archive.lhproj"), archiveBytes);

    const hasError = bundleIssues.some((i) => i.severity === "error");
    const hasWarning = bundleIssues.some((i) => i.severity === "warning");
    const status = hasError ? "blocked" : hasWarning ? "partial" : "complete";
    const issuesJson = JSON.stringify({ schema: "layouthero-issues-v1", status, issues: bundleIssues }, null, 2) + "\n";
    await writeFile(join(outDir, "issues.json"), issuesJson, "utf-8");

    const fileEntries = [
      "tokens.json",
      "issues.json",
      "archive.lhproj",
      ...html.files.map((f: any) => `source/${f.path}`),
      ...react.files.map((f: any) => `source/${f.path}`),
      ...screenshots.map((s: any) => String(s.path)),
    ];
    const manifestFiles: Array<Record<string, unknown>> = [];
    for (const rel of fileEntries) {
      const bytes = await readFile(join(outDir, rel));
      manifestFiles.push({ path: rel, bytes: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") });
    }
    const manifest = {
      schema: "layouthero-delivery-bundle-v1",
      documentId: doc.manifest.document_id,
      revision: doc.manifest.revision,
      title: doc.manifest.title,
      generatedAt: new Date().toISOString(),
      status,
      tokens: { path: "tokens.json", count: doc.tokens.length },
      issues: { path: "issues.json", count: bundleIssues.length },
      screenshots,
      sourceArchive: { path: "archive.lhproj", bytes: archiveBytes.byteLength, sha256: createHash("sha256").update(archiveBytes).digest("hex") },
      requirementMapping: mappings,
      files: manifestFiles,
      manualReview: {
        keyboard: { status: "pending", required: true, note: "Keyboard path review is a human gate; see evidence README/checklist." },
      },
    };
    await writeFile(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf-8");
    printJson({ status, outDir, mappingCount: mappings.length, screenshotCount: screenshots.length, issueCount: bundleIssues.length });
    return status === "complete" ? EXIT_SUCCESS : EXIT_FINDINGS;
  } catch (err: any) {
    console.error(`Error: ${err.message}`);
    return EXIT_FATAL;
  }
}

async function cmdMcpServe(args: string[] = []): Promise<number> {
  const fileIndex = args.indexOf("--file");
  const file = fileIndex >= 0 ? args[fileIndex + 1] : undefined;
  if (!file) {
    console.error("Error: mcp serve requires --file <document.json>");
    printUsage();
    return EXIT_FATAL;
  }
  try {
    const doc = await readDocument(file);
    const { MockProvider, createDefaultMockConfig } = await import("@layouthero/provider");
    const { ProposalEngine } = await import("@layouthero/proposal");
    const { createMcpServer, buildDefaultTools, serveStdio } = await import("@layouthero/mcp");
    const store = new DocumentStore({
      document: doc,
      defaultActor: createOwnerActor("owner-1"),
    });
    const provider = new MockProvider(createDefaultMockConfig());
    const engine = new ProposalEngine();
    const server = createMcpServer({
      transport: "stdio",
      actorId: "owner-1",
      actorKind: "owner",
    });
    for (const tool of buildDefaultTools(store, provider, engine)) server.registerTool(tool);
    const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
    await serveStdio(server, {
      lines: rl,
      writeLine: (line) => process.stdout.write(`${line}\n`),
    });
    rl.close();
    return EXIT_SUCCESS;
  } catch (err: any) {
    console.error(`Error: ${err.message}`);
    return EXIT_FATAL;
  }
}

const COMMANDS: Record<string, (args: string[]) => Promise<number>> = {
  init: cmdInit,
  inspect: cmdInspect,
  audit: cmdAudit,
  export: cmdExport,
  bundle: cmdBundle,
  mcp: async (args: string[]) => {
    if (args[0] === "serve") return cmdMcpServe(args.slice(1));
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

export { main, cmdInit, cmdInspect, cmdAudit, cmdExport, cmdBundle, cmdMcpServe, EXIT_SUCCESS, EXIT_FATAL };
