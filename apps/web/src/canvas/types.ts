import type { Operation } from "@layouthero/core";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export type CanvasTool = "select" | "frame" | "rect" | "ellipse" | "text" | "hand";

/** Batch passed to the session owner. `expected_revision` is the document revision at build time. */
export interface CanvasBatch {
  expected_revision: number;
  operations: Operation[];
  idempotency_key?: string;
}

export interface SceneBox {
  id: string;
  kind?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  painted: boolean;
}
