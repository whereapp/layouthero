import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DocumentStore,
  parseId,
  resolveInstance,
  validateComponents,
  type ComponentProperty,
} from "./index";
import { baseDoc, buttonTemplate, makeNode } from "./ds-components.fixture";

const EVIDENCE_DIR = process.env.DS_EVIDENCE_DIR;

function writeEvidence(card: string, file: string, content: string): void {
  if (!EVIDENCE_DIR) return;
  const dir = join(EVIDENCE_DIR, card);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), content, "utf8");
}

describe("DS component evidence artifacts (generated only when DS_EVIDENCE_DIR is set)", () => {
  it("DS05 schema test report: properties, defaults, overrides and invalid type probe", () => {
    const doc = baseDoc([buttonTemplate()], [
      makeNode("inst-btn-1", "instance", null, {
        name: "Button Instance",
        paint: { kind: "none" },
        component_ref: parseId("comp-btn"),
      }),
    ]);
    const store = new DocumentStore({ document: doc });
    store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        { kind: "SetOverride", instance_id: parseId("inst-btn-1"), key: "showIcon", value: false },
        { kind: "SetOverride", instance_id: parseId("inst-btn-1"), key: "label", value: "Send invoice" },
        { kind: "SetOverride", instance_id: parseId("inst-btn-1"), key: "tone", value: "secondary" },
      ],
    });
    const instance = store.getDocument().manifest.pages[0]!.nodes[0]!;
    const resolved = resolveInstance(store.getDocument(), instance, "light");
    const resolvedAfterReset = (() => {
      store.undo();
      const inst = store.getDocument().manifest.pages[0]!.nodes[0]!;
      const r = resolveInstance(store.getDocument(), inst, "light");
      store.redo();
      return r;
    })();

    const invalidCases: Array<{ label: string; property: ComponentProperty; message: string }> = [];
    for (const [label, prop] of [
      ["boolean default wrong type", { name: "flag", type: "boolean", default: "yes" }],
      ["select default outside options", { name: "tone", type: "select", default: "ghost", options: ["primary"] }],
      ["select without options", { name: "tone", type: "select", default: "primary" }],
      ["unknown target path", { name: "ghost", type: "text", default: "x", target: "missing-node.paint" }],
    ] as Array<[string, ComponentProperty]>) {
      const custom = buttonTemplate();
      custom.properties = [prop];
      const res = validateComponents([custom], []);
      invalidCases.push({ label, property: prop, message: res.ok ? "" : res.message });
    }

    const artifact = {
      card: "DS05",
      fixture: "Button component with showIcon boolean, label text and tone select properties",
      properties: buttonTemplate().properties,
      instance_component_ref: instance.component_ref?.value ?? null,
      instance_kind: instance.kind,
      resolved_property_values: resolved.property_values,
      resolved_nodes: resolved.resolved_nodes.map((n) => ({
        template_node_id: n.template_node_id.value,
        visible: n.node.visible,
        characters: n.node.text?.characters ?? null,
        effective_paint: n.effective_paint,
        overridden_keys: n.overridden_keys,
      })),
      after_undo_property_values: resolvedAfterReset.property_values,
      schema_rejections: invalidCases,
      negative_probe: {
        input: { key: "showIcon", value: "no" },
        expected: "INVALID_OVERRIDE, document unchanged, valid previous value kept",
        actual: "ds-components.test.ts asserts INVALID_OVERRIDE and unchanged revision/document",
      },
    };
    writeEvidence("DS05", "schema-report.json", `${JSON.stringify(artifact, null, 2)}\n`);
    expect(instance.kind).toBe("instance");
    expect(instance.component_ref?.value).toBe("comp-btn");
    expect(resolved.property_values).toMatchObject({ showIcon: false, label: "Send invoice" });
    expect(invalidCases.every((c) => c.message.length > 0)).toBe(true);
  });
});
