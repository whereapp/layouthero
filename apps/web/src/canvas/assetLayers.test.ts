import { describe, expect, it } from "vitest";
import type { Node, Page } from "@layouthero/core";
import { assetDataUrl, collectImageLayers } from "./assetLayers.ts";

function node(
  id: string,
  kind: Node["kind"],
  extra: Partial<Node> = {},
): Node {
  return {
    id: { value: id },
    kind,
    name: extra.name ?? id,
    parent_id: extra.parent_id ?? null,
    children: extra.children ?? [],
    visible: extra.visible ?? true,
    locked: false,
    geometry: extra.geometry ?? { x: 0, y: 0, width: 10, height: 10, rotation: 0 },
    layout: { kind: "none" },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [1000, 1000],
    paint: { kind: "none" },
    asset_ref: extra.asset_ref ?? null,
    component_ref: null,
    overrides: {},
    semantic_role: null,
  };
}

describe("PF20 image layer resolution", () => {
  it("collects visible image layers with projected scene boxes and skips hidden layers", () => {
    const frame = node("frame", "frame", {
      name: "Frame",
      children: [{ value: "logo" }, { value: "hidden-image" }],
      geometry: { x: 10, y: 20, width: 200, height: 100, rotation: 0 },
    });
    const image = node("logo", "image", {
      name: "Logo",
      parent_id: { value: "frame" },
      asset_ref: "a".repeat(64),
      geometry: { x: 0, y: 0, width: 96, height: 32, rotation: 0 },
    });
    const hidden = node("hidden-image", "image", {
      name: "Hidden",
      parent_id: { value: "frame" },
      visible: false,
      asset_ref: "b".repeat(64),
    });
    const page: Page = {
      id: { value: "page" },
      name: "Page",
      nodes: [frame, image, hidden],
      ordered_root_ids: [{ value: "frame" }],
    };
    const layers = collectImageLayers(page, [
      { id: "frame", kind: "frame", x: 10, y: 20, width: 200, height: 100, painted: true },
      { id: "logo", kind: "image", x: 22, y: 34, width: 96, height: 32, painted: false },
      { id: "hidden-image", kind: "image", x: 0, y: 0, width: 10, height: 10, painted: false },
    ]);
    expect(layers).toEqual([
      {
        nodeId: "logo",
        name: "Logo",
        sha256: "a".repeat(64),
        x: 22,
        y: 34,
        width: 96,
        height: 32,
      },
    ]);
  });

  it("builds safe data URLs from stored asset bytes", () => {
    const url = assetDataUrl("image/svg+xml", new TextEncoder().encode("<svg/>"));
    expect(url.startsWith("data:image/svg+xml;base64,")).toBe(true);
    expect(atob(url.split(",")[1]!)).toBe("<svg/>");
  });
});
