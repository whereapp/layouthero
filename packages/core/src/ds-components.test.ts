import { describe, expect, it } from "vitest";
import {
  DocumentStore,
  parseId,
  resolveInstance,
  toJson,
  parseDocumentJson,
  validateComponents,
  validateOverrideEntry,
  validateStrict,
  type ComponentProperty,
  type Node,
} from "./index";
import { baseDoc, buttonTemplate, makeNode } from "./ds-components.fixture";

function makeButtonInstance(id: string): Node {
  return makeNode(id, "instance", null, {
    name: "Button Instance",
    paint: { kind: "none" },
    component_ref: parseId("comp-btn"),
  });
}

describe("DS05 — Właściwości komponentów", () => {
  it("schema validates boolean, text and select properties with defaults and rejects malformed definitions", () => {
    const doc = baseDoc([buttonTemplate()], [makeButtonInstance("inst-btn-1")]);
    const valid = validateStrict(doc);
    expect(valid.ok).toBe(true);

    // Roundtrip preserves properties through canonical JSON.
    const json = toJson(doc);
    const parsed = parseDocumentJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.components[0]!.properties).toEqual(buttonTemplate().properties);
    }

    const cases: Array<[string, ComponentProperty, string]> = [
      [
        "boolean default wrong type",
        { name: "flag", type: "boolean", default: "yes" },
        "default",
      ],
      [
        "select default outside options",
        { name: "tone", type: "select", default: "ghost", options: ["primary"] },
        "not one of",
      ],
      [
        "select without options",
        { name: "tone", type: "select", default: "primary" },
        "non-empty options",
      ],
      [
        "unknown target path",
        { name: "ghost", type: "text", default: "x", target: "missing-node.paint" },
        "unknown template node",
      ],
      [
        "duplicate property name",
        { name: "showIcon", type: "boolean", default: false },
        "duplicate property",
      ],
      [
        "invalid name",
        { name: "bad name", type: "text", default: "x" },
        "invalid name",
      ],
    ];
    for (const [label, prop, expected] of cases) {
      const custom = buttonTemplate();
      if (label === "duplicate property name") {
        custom.properties = [...(custom.properties ?? []), prop];
      } else {
        custom.properties = [prop];
      }
      const res = validateComponents([custom], []);
      expect(res.ok, label).toBe(false);
      if (!res.ok) expect(res.message, label).toContain(expected);
    }
  });

  it("Odbiór: hides the icon and changes the label without detaching from the source", () => {
    const doc = baseDoc([buttonTemplate()], [makeButtonInstance("inst-btn-1")]);
    expect(validateStrict(doc).ok).toBe(true);
    const store = new DocumentStore({ document: doc });

    const applied = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        { kind: "SetOverride", instance_id: parseId("inst-btn-1"), key: "showIcon", value: false },
        { kind: "SetOverride", instance_id: parseId("inst-btn-1"), key: "label", value: "Send invoice" },
        { kind: "SetOverride", instance_id: parseId("inst-btn-1"), key: "tone", value: "secondary" },
      ],
    });
    expect(applied.ok).toBe(true);

    const instance = store.getDocument().manifest.pages[0]!.nodes.find((n) => n.id.value === "inst-btn-1")!;
    expect(instance.kind).toBe("instance");
    expect(instance.component_ref?.value).toBe("comp-btn");
    expect(instance.overrides).toEqual({ showIcon: false, label: "Send invoice", tone: "secondary" });

    const resolved = resolveInstance(store.getDocument(), instance, "light");
    expect(resolved.diagnostics).toEqual([]);
    expect(resolved.property_values).toEqual({
      showIcon: false,
      label: "Send invoice",
      tone: "secondary",
    });
    expect(resolved.component_id?.value).toBe("comp-btn");
    const icon = resolved.resolved_nodes.find((n) => n.template_node_id.value === "btn-icon")!;
    expect(icon.node.visible).toBe(false);
    const label = resolved.resolved_nodes.find((n) => n.template_node_id.value === "btn-label")!;
    expect(label.node.text?.characters).toBe("Send invoice");
    // Select property tone targets root paint (secondary variant paint applied after? property target wins).
    const root = resolved.resolved_nodes.find((n) => n.template_node_id.value === "btn-root")!;
    expect(root.node.overrides.paint ?? root.effective_paint).toBeTruthy();

    // Undo restores defaults and redo reapplies without detaching.
    expect(store.undo().ok).toBe(true);
    const afterUndo = resolveInstance(
      store.getDocument(),
      store.getDocument().manifest.pages[0]!.nodes.find((n) => n.id.value === "inst-btn-1")!,
      "light"
    );
    expect(afterUndo.property_values).toEqual({
      showIcon: true,
      label: "Continue",
      tone: "primary",
    });
    expect(afterUndo.resolved_nodes.find((n) => n.template_node_id.value === "btn-icon")!.node.visible).toBe(true);
    expect(store.redo().ok).toBe(true);
    expect(store.getDocument().manifest.pages[0]!.nodes[0]!.component_ref?.value).toBe("comp-btn");
  });

  it("Próba negatywna: an invalid type does not overwrite an existing valid value", () => {
    const doc = baseDoc([buttonTemplate()], [makeButtonInstance("inst-btn-1")]);
    const store = new DocumentStore({ document: doc });
    const first = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        { kind: "SetOverride", instance_id: parseId("inst-btn-1"), key: "showIcon", value: false },
        { kind: "SetOverride", instance_id: parseId("inst-btn-1"), key: "label", value: "Send" },
      ],
    });
    expect(first.ok).toBe(true);
    const revisionBefore = store.getRevision();
    const snapshot = JSON.stringify(store.getDocument());

    const badType = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        { kind: "SetOverride", instance_id: parseId("inst-btn-1"), key: "showIcon", value: "no" },
      ],
    });
    expect(badType.ok).toBe(false);
    if (!badType.ok) {
      expect(badType.error.code).toBe("INVALID_OVERRIDE");
      expect(badType.error.message).toContain("expects boolean");
    }
    expect(store.getRevision()).toBe(revisionBefore);
    expect(JSON.stringify(store.getDocument())).toBe(snapshot);

    const badSelect = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        { kind: "SetOverride", instance_id: parseId("inst-btn-1"), key: "tone", value: "ghost" },
      ],
    });
    expect(badSelect.ok).toBe(false);
    if (!badSelect.ok) expect(badSelect.error.code).toBe("INVALID_OVERRIDE");

    // CreateInstance with invalid property value is rejected before writing.
    const badCreate = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        {
          kind: "CreateInstance",
          id: parseId("inst-btn-bad"),
          component_id: parseId("comp-btn"),
          overrides: { label: 42 },
        },
      ],
    });
    expect(badCreate.ok).toBe(false);

    // Existing valid values remain in force.
    const resolved = resolveInstance(
      store.getDocument(),
      store.getDocument().manifest.pages[0]!.nodes[0]!,
      "light"
    );
    expect(resolved.property_values.showIcon).toBe(false);
    expect(resolved.property_values.label).toBe("Send");
    expect(resolved.property_values.tone).toBe("primary");
    expect(validateOverrideEntry(buttonTemplate(), "showIcon", "no", []).ok).toBe(false);
  });
});
