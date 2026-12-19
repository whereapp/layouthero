import * as React from "react";
import {
  buildApplyStyleOperations,
  copyNodeStyle,
  createId,
  importSystemClipboard,
  parseClipboardPayload,
  parseClipboardStyle,
  planClipboardPaste,
  planSystemClipboardPaste,
  serializeClipboard,
  serializeClipboardPayload,
  serializeClipboardStyle,
  type ApplyResult,
  type AssetEntry,
  type ClipboardPayload,
  type ClipboardStyle,
  type CommandResult,
  type ComponentConflict,
  type ComponentConflictChoice,
  type Document,
  type PasteParentChoice,
  type PastePlanMode,
  type SystemClipboardRawItem,
} from "@layouthero/core";
import type { LoadedAsset, ProjectAssetDraft, StorageResult } from "../storage/index.ts";
import { assetDataUrl } from "../canvas/assetLayers.ts";
import type { CanvasBatch } from "../canvas/types.ts";
import { Button } from "../components/Button.tsx";
import { EditorDialog } from "./EditorDialog.tsx";
import {
  getSessionStructureClipboard,
  getSessionStyleClipboard,
  readSystemClipboardItems,
  setSessionStructureClipboard,
  setSessionStyleClipboard,
  writeSystemClipboardText,
} from "./clipboardSession.ts";

export interface ClipboardAssetView {
  id: string;
  sha256: string;
  mime_type: string;
  byte_size: number;
  width?: number;
  height?: number;
  license?: string;
  source?: string;
  url: string;
}

export interface ClipboardAssetPersistence {
  load: () => Promise<StorageResult<{ assets: LoadedAsset[] }>>;
  save: (draft: ProjectAssetDraft) => Promise<StorageResult<LoadedAsset>>;
}

export interface EditorClipboardOptions {
  document: Document | undefined;
  pageId: string | undefined;
  selection: string[];
  setSelection: (ids: string[]) => void;
  onCommand?: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  canEdit: boolean;
  notify: (message: string) => void;
  assets: readonly ClipboardAssetView[];
  assetBytes: Readonly<Record<string, Uint8Array>>;
  assetPersistence?: ClipboardAssetPersistence;
  rememberAsset: (entry: ClipboardAssetView, bytes: Uint8Array) => void;
}

export interface ClipboardCommandActions {
  copy: () => void;
  paste: () => void;
  pasteInPlace: () => void;
  copyStyle: () => void;
  pasteStyle: () => void;
}

export interface EditorClipboardController {
  actions: ClipboardCommandActions;
  dialog: React.ReactNode;
}

interface ParentPromptState {
  payload: ClipboardPayload;
  choices: PasteParentChoice[];
  mode: PastePlanMode;
  componentChoices?: Record<string, ComponentConflictChoice>;
  assetBytes: Record<string, Uint8Array>;
}

interface ComponentPromptState {
  payload: ClipboardPayload;
  conflicts: ComponentConflict[];
  mode: PastePlanMode;
  parentId: string | null;
  assetBytes: Record<string, Uint8Array>;
  choices: Record<string, ComponentConflictChoice>;
}

function manifestFromAssets(assets: readonly ClipboardAssetView[]): Record<string, AssetEntry> {
  const out: Record<string, AssetEntry> = {};
  for (const asset of assets) {
    out[asset.sha256] = {
      sha256: asset.sha256,
      mime_type: asset.mime_type,
      byte_size: asset.byte_size,
      dimensions: { width: asset.width ?? 0, height: asset.height ?? 0 },
      ...(asset.license !== undefined ? { license: asset.license } : {}),
      ...(asset.source !== undefined ? { source: asset.source } : {}),
    };
  }
  return out;
}

function findPageNode(doc: Document, id: string) {
  for (const page of doc.manifest.pages) {
    const node = page.nodes.find((candidate) => candidate.id.value === id);
    if (node) return node;
  }
  return undefined;
}

function resolveTargetParent(
  doc: Document,
  pageId: string,
  selection: readonly string[],
  explicit: string | null | undefined,
): string | null {
  if (explicit !== undefined) return explicit;
  const page = doc.manifest.pages.find((item) => item.id.value === pageId);
  if (!page) return null;
  if (selection.length === 1) {
    const node = page.nodes.find((item) => item.id.value === selection[0]);
    if (node) {
      // A selected frame is the paste target; other selected nodes paste as siblings.
      if (node.kind === "frame") return node.id.value;
      return node.parent_id?.value ?? null;
    }
  }
  return null;
}

function isEditablePasteTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  if (target.closest("[data-inline-editor]")) return true;
  if (target.closest('[role="dialog"]')) return true;
  return false;
}

async function collectPasteEventData(
  data: DataTransfer,
): Promise<{ rawItems: SystemClipboardRawItem[] }> {
  const rawItems: SystemClipboardRawItem[] = [];
  const items = data.items;
  if (items && items.length > 0) {
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]!;
      if (item.kind === "string") {
        const mime = item.type || "text/plain";
        if (mime === "text/plain" || mime === "text" || mime === "image/svg+xml") {
          const text = data.getData(mime);
          if (text) {
            rawItems.push({
              kind: "text",
              mime: mime === "text" ? "text/plain" : mime,
              text,
            });
          }
        }
      } else if (item.kind === "file") {
        const file = typeof item.getAsFile === "function" ? item.getAsFile() : null;
        if (file) {
          const mime = item.type || file.type || "";
          const bytes = new Uint8Array(await file.arrayBuffer());
          rawItems.push({ kind: "file", mime, bytes, ...(file.name ? { name: file.name } : {}) });
        }
      }
    }
  }
  if (rawItems.length === 0 && data.files && data.files.length > 0) {
    for (let i = 0; i < data.files.length; i += 1) {
      const file = data.files[i]!;
      const bytes = new Uint8Array(await file.arrayBuffer());
      rawItems.push({
        kind: "file",
        mime: file.type || "",
        bytes,
        ...(file.name ? { name: file.name } : {}),
      });
    }
  }
  if (rawItems.length === 0 && typeof data.getData === "function") {
    const text = data.getData("text/plain");
    if (text) rawItems.push({ kind: "text", mime: "text/plain", text });
  }
  return { rawItems };
}

function sessionBytesFor(payload: ClipboardPayload): Record<string, Uint8Array> {
  const session = getSessionStructureClipboard();
  const out: Record<string, Uint8Array> = {};
  if (!session) return out;
  for (const hash of Object.keys(payload.assets)) {
    const bytes = session.asset_bytes[hash];
    if (bytes && session.payload.assets[hash]) out[hash] = bytes;
  }
  return out;
}

export function useEditorClipboard(options: EditorClipboardOptions): EditorClipboardController {
  const latest = React.useRef(options);
  latest.current = options;
  const [parentPrompt, setParentPrompt] = React.useState<ParentPromptState | null>(null);
  const [componentPrompt, setComponentPrompt] = React.useState<ComponentPromptState | null>(null);

  const storeAsset = React.useCallback(
    async (entry: AssetEntry, bytes: Uint8Array): Promise<boolean> => {
      const opts = latest.current;
      if (opts.assets.some((asset) => asset.sha256 === entry.sha256)) return true;
      if (opts.assetPersistence) {
        const saved = await opts.assetPersistence.save({
          bytes,
          sha256: entry.sha256,
          mimeType: entry.mime_type,
        });
        if (!saved.ok) {
          opts.notify("Nie udało się zapisać zasobu w lokalnej bazie. Wklejanie przerwane.");
          return false;
        }
        const loaded = saved.value;
        opts.rememberAsset(
          {
            id: `asset-${loaded.sha256.slice(0, 8)}`,
            sha256: loaded.sha256,
            mime_type: loaded.mimeType,
            byte_size: loaded.byteSize,
            width: loaded.width ?? undefined,
            height: loaded.height ?? undefined,
            license: loaded.license ?? undefined,
            source: loaded.source ?? undefined,
            url: assetDataUrl(loaded.mimeType, loaded.bytes),
          },
          loaded.bytes,
        );
        return true;
      }
      opts.rememberAsset(
        {
          id: `asset-${entry.sha256.slice(0, 8)}`,
          sha256: entry.sha256,
          mime_type: entry.mime_type,
          byte_size: bytes.byteLength,
          width: entry.dimensions.width || undefined,
          height: entry.dimensions.height || undefined,
          url: assetDataUrl(entry.mime_type, bytes),
        },
        bytes,
      );
      return true;
    },
    [],
  );

  const executeStructuralPaste = React.useCallback(
    async (
      payload: ClipboardPayload,
      pasteOptions: {
        mode: PastePlanMode;
        parentId?: string | null;
        componentChoices?: Record<string, ComponentConflictChoice>;
        assetBytes?: Record<string, Uint8Array>;
        zoom?: number;
      },
    ): Promise<void> => {
      const opts = latest.current;
      if (!opts.canEdit || !opts.document || !opts.pageId) return;
      const parentId = resolveTargetParent(
        opts.document,
        opts.pageId,
        opts.selection,
        pasteOptions.parentId,
      );
      const plan = planClipboardPaste({
        document: opts.document,
        pageId: opts.pageId,
        payload,
        parentId,
        mode: pasteOptions.mode,
        componentChoices: pasteOptions.componentChoices,
        targetAssetHashes: opts.assets.map((asset) => asset.sha256),
        idFactory: createId,
        ...(pasteOptions.zoom !== undefined ? { zoom: pasteOptions.zoom } : {}),
      });
      if (!plan.ok) {
        if (plan.code === "COMPONENT_CONFLICT") {
          setComponentPrompt({
            payload,
            conflicts: plan.conflicts ?? [],
            mode: pasteOptions.mode,
            parentId,
            assetBytes: pasteOptions.assetBytes ?? {},
            choices: {},
          });
          return;
        }
        if (plan.code === "LOCKED_TARGET") {
          setParentPrompt({
            payload,
            choices: plan.parent_choices ?? [],
            mode: pasteOptions.mode,
            ...(pasteOptions.componentChoices !== undefined
              ? { componentChoices: pasteOptions.componentChoices }
              : {}),
            assetBytes: pasteOptions.assetBytes ?? {},
          });
          return;
        }
        opts.notify(plan.message);
        return;
      }
      const storedHashes = new Set(opts.assets.map((asset) => asset.sha256));
      for (const [hash, entry] of Object.entries(plan.assets)) {
        if (storedHashes.has(hash)) continue;
        const bytes = pasteOptions.assetBytes?.[hash] ?? opts.assetBytes[hash];
        if (!bytes) {
          opts.notify(`Brak bajtów zasobu ${hash.slice(0, 8)} do wklejenia.`);
          return;
        }
        const stored = await storeAsset(entry, bytes);
        if (!stored) return;
        storedHashes.add(hash);
      }
      const current = latest.current;
      if (!current.onCommand) {
        current.notify("Polecenie edycji nie jest podłączone.");
        return;
      }
      const result = current.onCommand({
        expected_revision: current.document?.manifest.revision ?? opts.document.manifest.revision,
        operations: plan.operations,
      });
      if (!result.ok) {
        current.notify(result.error.message);
        return;
      }
      current.setSelection(plan.root_ids.map((id) => id.value));
      current.notify(plan.mode === "in-place" ? "Wklejono w miejscu." : "Wklejono ze schowka.");
    },
    [storeAsset],
  );

  const tryStructuralItems = React.useCallback(
    async (items: readonly SystemClipboardRawItem[]): Promise<boolean> => {
      for (const item of items) {
        if (item.kind !== "text") continue;
        const parsed = parseClipboardPayload(item.text);
        if (parsed.ok) {
          await executeStructuralPaste(parsed.payload, {
            mode: "default",
            assetBytes: sessionBytesFor(parsed.payload),
          });
          return true;
        }
        const style = parseClipboardStyle(item.text);
        if (style) {
          setSessionStyleClipboard(style);
          latest.current.notify("Schowek zawiera styl. Użyj polecenia Wklej styl.");
          return true;
        }
      }
      return false;
    },
    [executeStructuralPaste],
  );

  const importAndPaste = React.useCallback(
    async (items: readonly SystemClipboardRawItem[]): Promise<void> => {
      const opts = latest.current;
      if (!opts.canEdit || !opts.document || !opts.pageId) return;
      if (await tryStructuralItems(items)) return;
      const imported = await importSystemClipboard(items);
      if (imported.accepted.length === 0) {
        const reasons = imported.rejected.map((entry) => entry.reason).join(" ");
        opts.notify(reasons ? `Odrzucono dane ze schowka: ${reasons}` : "Brak obsługiwanych danych w schowku.");
        return;
      }
      const parentId = resolveTargetParent(opts.document, opts.pageId, opts.selection, undefined);
      const plan = planSystemClipboardPaste({
        document: opts.document,
        pageId: opts.pageId,
        entries: imported.accepted,
        ...(parentId !== null ? { parentId } : {}),
        idFactory: createId,
        targetAssetHashes: opts.assets.map((asset) => asset.sha256),
      });
      if (!plan.ok) {
        opts.notify(plan.message);
        return;
      }
      const storedHashes = new Set(opts.assets.map((asset) => asset.sha256));
      for (const [hash, entry] of Object.entries(plan.assets)) {
        if (storedHashes.has(hash)) continue;
        const bytes = plan.asset_bytes[hash];
        if (!bytes) {
          opts.notify(`Brak bajtów zasobu ${hash.slice(0, 8)} do wklejenia.`);
          return;
        }
        const stored = await storeAsset(entry, bytes);
        if (!stored) return;
        storedHashes.add(hash);
      }
      const current = latest.current;
      if (!current.onCommand) {
        current.notify("Polecenie edycji nie jest podłączone.");
        return;
      }
      const result = current.onCommand({
        expected_revision: current.document?.manifest.revision ?? opts.document.manifest.revision,
        operations: plan.operations,
      });
      if (!result.ok) {
        current.notify(result.error.message);
        return;
      }
      current.setSelection(plan.root_ids.map((id) => id.value));
      const labels: Record<string, string> = { text: "tekst", bitmap: "bitmapa", svg: "SVG" };
      let message = `Wklejono z systemowego schowka: ${plan.order.map((kind) => labels[kind]).join(", ")}.`;
      if (imported.rejected.length > 0) {
        message += ` Odrzucono: ${imported.rejected.map((entry) => entry.reason).join(" ")}`;
      }
      current.notify(message);
    },
    [storeAsset, tryStructuralItems],
  );

  const copy = React.useCallback((): void => {
    void (async () => {
      const opts = latest.current;
      if (!opts.canEdit || !opts.document || !opts.pageId) return;
      if (opts.selection.length === 0) {
        opts.notify("Zaznacz warstwę do skopiowania.");
        return;
      }
      try {
        let loaded: LoadedAsset[] | null = null;
        if (opts.assetPersistence) {
          const result = await opts.assetPersistence.load();
          loaded = result.ok ? result.value.assets : [];
        }
        const manifest = manifestFromAssets(opts.assets);
        for (const asset of loaded ?? []) {
          if (manifest[asset.sha256]) continue;
          manifest[asset.sha256] = {
            sha256: asset.sha256,
            mime_type: asset.mimeType,
            byte_size: asset.byteSize,
            dimensions: { width: asset.width ?? 0, height: asset.height ?? 0 },
            ...(asset.license !== null ? { license: asset.license } : {}),
            ...(asset.source !== null ? { source: asset.source } : {}),
          };
        }
        const payload = serializeClipboard(opts.document, opts.pageId, opts.selection, {
          assets: manifest,
        });
        const assetBytes: Record<string, Uint8Array> = {};
        for (const hash of Object.keys(payload.assets)) {
          const bytes: Uint8Array | undefined =
            opts.assetBytes[hash] ?? loaded?.find((asset) => asset.sha256 === hash)?.bytes;
          if (bytes) assetBytes[hash] = bytes;
        }
        setSessionStructureClipboard({ payload, asset_bytes: assetBytes });
        const ok = await writeSystemClipboardText(serializeClipboardPayload(payload));
        opts.notify(
          ok
            ? "Skopiowano do schowka."
            : "Systemowy schowek jest niedostępny. Kopia pozostała w schowku tej sesji.",
        );
      } catch (error) {
        opts.notify(error instanceof Error ? error.message : "Nie udało się skopiować.");
      }
    })();
  }, []);

  const paste = React.useCallback((): void => {
    void (async () => {
      const opts = latest.current;
      if (!opts.canEdit || !opts.document || !opts.pageId) return;
      const items = await readSystemClipboardItems();
      if (items && items.length > 0) {
        if (await tryStructuralItems(items)) return;
        await importAndPaste(items);
        return;
      }
      const session = getSessionStructureClipboard();
      if (session) {
        await executeStructuralPaste(session.payload, {
          mode: "default",
          assetBytes: session.asset_bytes,
        });
        return;
      }
      opts.notify("Schowek jest pusty.");
    })();
  }, [executeStructuralPaste, importAndPaste, tryStructuralItems]);

  const pasteInPlace = React.useCallback((): void => {
    void (async () => {
      const opts = latest.current;
      if (!opts.canEdit || !opts.document || !opts.pageId) return;
      const items = await readSystemClipboardItems();
      if (items) {
        for (const item of items) {
          if (item.kind !== "text") continue;
          const parsed = parseClipboardPayload(item.text);
          if (parsed.ok) {
            await executeStructuralPaste(parsed.payload, {
              mode: "in-place",
              assetBytes: sessionBytesFor(parsed.payload),
            });
            return;
          }
        }
      }
      const session = getSessionStructureClipboard();
      if (session) {
        await executeStructuralPaste(session.payload, {
          mode: "in-place",
          assetBytes: session.asset_bytes,
        });
        return;
      }
      opts.notify("Schowek nie zawiera obiektów do wklejenia w miejscu.");
    })();
  }, [executeStructuralPaste]);

  const copyStyle = React.useCallback((): void => {
    void (async () => {
      const opts = latest.current;
      if (!opts.canEdit || !opts.document) return;
      if (opts.selection.length === 0) {
        opts.notify("Zaznacz warstwę do skopiowania stylu.");
        return;
      }
      const source = findPageNode(opts.document, opts.selection[0]!);
      if (!source) {
        opts.notify("Nie znaleziono zaznaczonej warstwy.");
        return;
      }
      const style: ClipboardStyle = copyNodeStyle(source);
      setSessionStyleClipboard(style);
      const ok = await writeSystemClipboardText(serializeClipboardStyle(style));
      opts.notify(
        ok
          ? "Skopiowano styl."
          : "Systemowy schowek jest niedostępny. Styl pozostał w schowku tej sesji.",
      );
    })();
  }, []);

  const pasteStyle = React.useCallback((): void => {
    void (async () => {
      const opts = latest.current;
      if (!opts.canEdit || !opts.document) return;
      let style = getSessionStyleClipboard();
      if (!style) {
        const items = await readSystemClipboardItems();
        for (const item of items ?? []) {
          if (item.kind !== "text") continue;
          const parsed = parseClipboardStyle(item.text);
          if (parsed) {
            style = parsed;
            setSessionStyleClipboard(parsed);
            break;
          }
        }
      }
      if (!style) {
        opts.notify("Brak skopiowanego stylu.");
        return;
      }
      if (opts.selection.length === 0) {
        opts.notify("Zaznacz warstwę do wklejenia stylu.");
        return;
      }
      const plan = buildApplyStyleOperations(opts.document, style, opts.selection);
      if (!plan.ok) {
        opts.notify(plan.message);
        return;
      }
      if (plan.operations.length === 0) {
        opts.notify("Brak pól stylu do zastosowania.");
        return;
      }
      const result = opts.onCommand?.({
        expected_revision: opts.document.manifest.revision,
        operations: plan.operations,
      });
      if (!result) {
        opts.notify("Polecenie edycji nie jest podłączone.");
        return;
      }
      if (!result.ok) {
        opts.notify(result.error.message);
        return;
      }
      const skipped = [...new Set(plan.applications.flatMap((application) => application.skipped))];
      opts.notify(
        skipped.length > 0
          ? `Wklejono styl. Pominięto pola: ${skipped.join(", ")}.`
          : "Wklejono styl.",
      );
    })();
  }, []);

  React.useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const opts = latest.current;
      if (!opts.canEdit || !opts.document || !opts.pageId) return;
      if (isEditablePasteTarget(event.target)) return;
      const data = event.clipboardData;
      if (!data) return;
      event.preventDefault();
      void (async () => {
        try {
          const collected = await collectPasteEventData(data);
          if (await tryStructuralItems(collected.rawItems)) return;
          if (collected.rawItems.length === 0) {
            const session = getSessionStructureClipboard();
            if (session) {
              await executeStructuralPaste(session.payload, {
                mode: "default",
                assetBytes: session.asset_bytes,
              });
              return;
            }
            latest.current.notify("Schowek jest pusty.");
            return;
          }
          await importAndPaste(collected.rawItems);
        } catch (error) {
          latest.current.notify(
            error instanceof Error ? error.message : "Nie udało się wkleić ze schowka.",
          );
        }
      })();
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [executeStructuralPaste, importAndPaste, tryStructuralItems]);

  const actions = React.useMemo<ClipboardCommandActions>(
    () => ({ copy, paste, pasteInPlace, copyStyle, pasteStyle }),
    [copy, paste, pasteInPlace, copyStyle, pasteStyle],
  );

  const parentDialog = parentPrompt ? (
    <EditorDialog open title="Wybierz rodzica" onClose={() => setParentPrompt(null)}>
      <h2>Wybierz rodzica</h2>
      <p role="status">Cel jest zablokowany. Wybierz, gdzie wkleić.</p>
      <div>
        {parentPrompt.choices.map((choice, index) => (
          <Button
            key={choice.id?.value ?? "page-root"}
            type="button"
            variant="ghost"
            size="compact"
            autoFocus={index === 0}
            onClick={() => {
              const prompt = parentPrompt;
              setParentPrompt(null);
              void executeStructuralPaste(prompt.payload, {
                mode: prompt.mode,
                parentId: choice.id ? choice.id.value : null,
                componentChoices: prompt.componentChoices,
                assetBytes: prompt.assetBytes,
              });
            }}
          >
            {choice.id ? choice.name : "Strona (root)"}
          </Button>
        ))}
        <Button type="button" variant="ghost" size="compact" onClick={() => setParentPrompt(null)}>
          Anuluj
        </Button>
      </div>
    </EditorDialog>
  ) : null;

  const componentDialog = componentPrompt ? (
    <EditorDialog open title="Kolizja komponentów" onClose={() => setComponentPrompt(null)}>
      <h2>Kolizja komponentów</h2>
      <p role="status">
        W projekcie docelowym istnieje komponent o tej nazwie. Nie zostanie nadpisany. Wybierz:
      </p>
      <ul>
        {componentPrompt.conflicts.map((conflict, index) => (
          <li key={conflict.component_id}>
            <p>
              „{conflict.name}” (istniejący: „{conflict.existing_name}”)
              {componentPrompt.choices[conflict.component_id]
                ? ` — wybrano: ${
                    componentPrompt.choices[conflict.component_id] === "use-existing"
                      ? "użyj istniejącego"
                      : "zachowaj obie kopie"
                  }`
                : ""}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="compact"
              autoFocus={index === 0}
              onClick={() => chooseComponent(conflict.component_id, "use-existing")}
            >
              Użyj istniejącego: {conflict.existing_name}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="compact"
              onClick={() => chooseComponent(conflict.component_id, "keep-both")}
            >
              Zachowaj obie kopie: {conflict.name}
            </Button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="ghost" size="compact" onClick={() => setComponentPrompt(null)}>
        Anuluj
      </Button>
    </EditorDialog>
  ) : null;

  function chooseComponent(componentId: string, choice: ComponentConflictChoice): void {
    const prompt = componentPrompt;
    if (!prompt) return;
    const choices = { ...prompt.choices, [componentId]: choice };
    const unresolved = prompt.conflicts.filter((conflict) => !choices[conflict.component_id]);
    if (unresolved.length > 0) {
      setComponentPrompt({ ...prompt, choices });
      return;
    }
    setComponentPrompt(null);
    void executeStructuralPaste(prompt.payload, {
      mode: prompt.mode,
      parentId: prompt.parentId,
      componentChoices: choices,
      assetBytes: prompt.assetBytes,
    });
  }

  return {
    actions,
    dialog: (
      <>
        {parentDialog}
        {componentDialog}
      </>
    ),
  };
}
