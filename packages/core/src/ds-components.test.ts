import { describe, expect, it } from "vitest";
import {
  DocumentStore,
  parseId,
  resolveInstance,
  toJson,
  parseDocumentJson,
  validateComponents,
  validateOverrideEntry,
  resolveInstanceSlots,
  validateStrict,
  type ComponentProperty,
  type Node,
} from "./index";
import { baseDoc, buttonTemplate, cardTemplate, makeNode } from "./ds-components.fixture";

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


describe("DS06 — Sloty", () => {
  it("validates slot definitions (host node, allowed kinds, count limits)", () => {
    const good = cardTemplate();
    expect(validateComponents([good], []).ok).toBe(true);

    const badHost = cardTemplate();
    badHost.slots = [{ ...badHost.slots![0]!, node_id: parseId("missing-host") }];
    const hostRes = validateComponents([badHost], []);
    expect(hostRes.ok).toBe(false);
    if (!hostRes.ok) expect(hostRes.message).toContain("unknown host node");

    const twoSlots = cardTemplate();
    twoSlots.slots = [
      { ...twoSlots.slots![0]! },
      { ...twoSlots.slots![0]!, name: "secondary" },
    ];
    const twoRes = validateComponents([twoSlots], []);
    expect(twoRes.ok).toBe(false);
    if (!twoRes.ok) expect(twoRes.message).toContain("at most one content slot");

    const badBounds = cardTemplate();
    badBounds.slots = [{ ...badBounds.slots![0]!, min: 3, max: 1 }];
    const boundsRes = validateComponents([badBounds], []);
    expect(boundsRes.ok).toBe(false);
    if (!boundsRes.ok) expect(boundsRes.message).toContain("min cannot exceed max");
  });

  it("Odbiór: replaces card content with a form, resets to the fallback example, keeps tree and undo/redo", () => {
    const cardInst = makeNode("inst-card-1", "instance", null, {
      name: "Card Instance",
      paint: { kind: "none" },
      component_ref: parseId("comp-card"),
    });
    const doc = baseDoc([buttonTemplate(), cardTemplate()], [cardInst]);
    expect(validateStrict(doc).ok).toBe(true);
    const store = new DocumentStore({ document: doc });

    const initial = resolveInstanceSlots(store.getDocument(), cardInst);
    expect(initial.slots).toHaveLength(1);
    expect(initial.slots[0]!.using_fallback).toBe(true);
    expect(initial.slots[0]!.fallback_template_node_ids.map((i) => i.value)).toEqual([
      "card-default-title",
      "card-default-text",
    ]);
    expect(initial.slots[0]!.effective_node_ids.map((i) => i.value)).toEqual([
      "card-default-title",
      "card-default-text",
    ]);

    // Replace content with a form subtree under the instance.
    const replace = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        {
          kind: "CreateNode",
          node: makeNode("form-root", "frame", "inst-card-1", {
            name: "Form",
            paint: { kind: "solid", r: 250, g: 250, b: 252, a: 255 },
          }),
        },
        {
          kind: "CreateNode",
          node: makeNode("form-field", "text", "form-root", {
            name: "Email",
            text: { characters: "Email", font_size: 13, font_id: "inter-regular-4.0" },
          }),
        },
      ],
    });
    expect(replace.ok).toBe(true);

    const filledInstance = store.getDocument().manifest.pages[0]!.nodes.find(
      (n) => n.id.value === "inst-card-1"
    )!;
    expect(filledInstance.kind).toBe("instance");
    expect(filledInstance.component_ref?.value).toBe("comp-card");
    expect(filledInstance.children.map((c) => c.value)).toEqual(["form-root"]);
    const formRoot = store.getDocument().manifest.pages[0]!.nodes.find(
      (n) => n.id.value === "form-root"
    )!;
    expect(formRoot.parent_id?.value).toBe("inst-card-1");
    const formField = store.getDocument().manifest.pages[0]!.nodes.find(
      (n) => n.id.value === "form-field"
    )!;
    expect(formField.parent_id?.value).toBe("form-root");
    expect(
      store
        .getDocument()
        .manifest.pages[0]!.nodes.filter((n) => n.parent_id?.value === "inst-card-1")
        .map((n) => n.id.value)
    ).toEqual(["form-root"]);

    const afterFill = resolveInstanceSlots(store.getDocument(), filledInstance);
    expect(afterFill.diagnostics).toEqual([]);
    expect(afterFill.slots[0]!.using_fallback).toBe(false);
    expect(afterFill.slots[0]!.fill_node_ids.map((i) => i.value)).toEqual(["form-root"]);
    expect(afterFill.slots[0]!.effective_node_ids.map((i) => i.value)).toEqual(["form-root"]);
    expect(validateStrict(store.getDocument()).ok).toBe(true);

    // Undo/redo keeps the instance tree consistent.
    expect(store.undo().ok).toBe(true);
    const undoneInstance = store.getDocument().manifest.pages[0]!.nodes.find(
      (n) => n.id.value === "inst-card-1"
    )!;
    expect(undoneInstance.children).toEqual([]);
    expect(resolveInstanceSlots(store.getDocument(), undoneInstance).slots[0]!.using_fallback).toBe(true);
    expect(store.redo().ok).toBe(true);
    expect(
      store.getDocument().manifest.pages[0]!.nodes.find((n) => n.id.value === "inst-card-1")!.children
        .length
    ).toBe(1);

    // Reset to the fallback example by deleting the fill subtree.
    const reset = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [{ kind: "DeleteNode", id: parseId("form-root") }],
    });
    expect(reset.ok).toBe(true);
    const resetInstance = store.getDocument().manifest.pages[0]!.nodes.find(
      (n) => n.id.value === "inst-card-1"
    )!;
    expect(resetInstance.children).toEqual([]);
    const resetSlots = resolveInstanceSlots(store.getDocument(), resetInstance);
    expect(resetSlots.slots[0]!.using_fallback).toBe(true);
    expect(resetSlots.slots[0]!.effective_node_ids.map((i) => i.value)).toEqual([
      "card-default-title",
      "card-default-text",
    ]);
    expect(validateStrict(store.getDocument()).ok).toBe(true);
  });

  it("Próba negatywna: inserting its own parent is rejected before save with the full chain", () => {
    const inst = makeNode("inst-card-1", "instance", "card-host", {
      name: "Card Instance",
      paint: { kind: "none" },
      component_ref: parseId("comp-card"),
    });
    const host = makeNode("card-host", "frame", null, {
      name: "Card Host",
      children: [parseId("inst-card-1")],
    });
    const doc = baseDoc([buttonTemplate(), cardTemplate()], [host, inst]);
    expect(validateStrict(doc).ok).toBe(true);
    const store = new DocumentStore({ document: doc });
    const revisionBefore = store.getRevision();
    const snapshot = JSON.stringify(store.getDocument());

    const move = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [{ kind: "MoveNode", id: parseId("card-host"), parent_id: parseId("inst-card-1") }],
    });
    expect(move.ok).toBe(false);
    if (!move.ok) {
      expect(move.error.code).toBe("SLOT_VIOLATION");
      expect(move.error.message).toContain("Cannot insert own ancestor card-host");
      expect(move.error.message).toContain("chain: card-host -> inst-card-1");
      expect((move.error.details as { chain?: string[] }).chain).toEqual([
        "card-host",
        "inst-card-1",
      ]);
    }
    expect(store.getRevision()).toBe(revisionBefore);
    expect(JSON.stringify(store.getDocument())).toBe(snapshot);

    // Preview also rejects before anything is saved.
    const preview = store.previewBatch({
      expected_revision: store.getRevision(),
      operations: [{ kind: "MoveNode", id: parseId("card-host"), parent_id: parseId("inst-card-1") }],
    });
    expect(preview.ok).toBe(false);
  });

  it("Próba negatywna: disallowed kind, too many children and disallowed component are rejected", () => {
    const cardInst = makeNode("inst-card-1", "instance", null, {
      name: "Card Instance",
      paint: { kind: "none" },
      component_ref: parseId("comp-card"),
    });
    const navRoot = makeNode("nav-root", "frame", null, { name: "Nav Root" });
    const doc = baseDoc([buttonTemplate(), cardTemplate()], [cardInst]);
    doc.components.push({
      id: parseId("comp-nav"),
      name: "Nav",
      root_node_id: parseId("nav-root"),
      nodes: [navRoot],
      overrides_whitelist: [],
    });
    const store = new DocumentStore({ document: doc });

    // Wrong kind (image not in allowed_kinds).
    const wrongKind = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        {
          kind: "CreateNode",
          node: makeNode("slot-image", "image", "inst-card-1"),
        },
      ],
    });
    expect(wrongKind.ok).toBe(false);
    if (!wrongKind.ok) {
      expect(wrongKind.error.code).toBe("SLOT_VIOLATION");
      expect(wrongKind.error.message).toContain("does not allow kind 'image'");
    }

    // Disallowed component instance in the slot.
    const wrongComponent = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        {
          kind: "CreateInstance",
          id: parseId("slot-nav-inst"),
          component_id: parseId("comp-nav"),
          parent_id: parseId("inst-card-1"),
        },
      ],
    });
    expect(wrongComponent.ok).toBe(false);
    if (!wrongComponent.ok) {
      expect(wrongComponent.error.code).toBe("SLOT_VIOLATION");
      expect(wrongComponent.error.message).toContain("does not allow component 'comp-nav'");
    }

    // Count limit max=2: a batch adding 3 nodes is rejected atomically.
    const before = JSON.stringify(store.getDocument());
    const tooMany = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [1, 2, 3].map((i) => ({
        kind: "CreateNode" as const,
        node: makeNode(`slot-frame-${i}`, "frame", "inst-card-1"),
      })),
    });
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) {
      expect(tooMany.error.code).toBe("SLOT_VIOLATION");
      expect(tooMany.error.message).toContain("accepts at most 2 child node(s)");
    }
    expect(JSON.stringify(store.getDocument())).toBe(before);

    // Allowed fill (button instance is in allowed_components) still succeeds.
    const allowed = store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        {
          kind: "CreateInstance",
          id: parseId("slot-btn-inst"),
          component_id: parseId("comp-btn"),
          parent_id: parseId("inst-card-1"),
        },
      ],
    });
    expect(allowed.ok).toBe(true);
  });
});
