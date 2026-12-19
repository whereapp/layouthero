import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DocumentStore,
  parseId,
  resolveInstance,
  resolveInstanceSlots,
  validateComponents,
  type ComponentProperty,
} from "./index";
import { baseDoc, buttonTemplate, cardTemplate, makeNode } from "./ds-components.fixture";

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

  it("DS06 instance-tree report: fallback, form fill, reset and rejected own-parent insertion", () => {
    const cardInst = makeNode("inst-card-1", "instance", null, {
      name: "Card Instance",
      paint: { kind: "none" },
      component_ref: parseId("comp-card"),
    });
    const doc = baseDoc([buttonTemplate(), cardTemplate()], [cardInst]);
    const store = new DocumentStore({ document: doc });
    const treeOf = (docNow: ReturnType<DocumentStore["getDocument"]>) =>
      docNow.manifest.pages[0]!.nodes
        .filter((n) => n.id.value === "inst-card-1" || n.parent_id?.value === "inst-card-1" || n.parent_id?.value === "form-root")
        .map((n) => ({
          id: n.id.value,
          kind: n.kind,
          name: n.name,
          parent_id: n.parent_id?.value ?? null,
          children: n.children.map((c) => c.value),
        }));
    const snapshot = (label: string) => {
      const inst = store.getDocument().manifest.pages[0]!.nodes.find((n) => n.id.value === "inst-card-1")!;
      const slots = resolveInstanceSlots(store.getDocument(), inst);
      return {
        label,
        instance_tree: treeOf(store.getDocument()),
        slot: slots.slots[0]
          ? {
              name: slots.slots[0]!.name,
              host_node_id: slots.slots[0]!.host_node_id.value,
              fallback_template_node_ids: slots.slots[0]!.fallback_template_node_ids.map((i) => i.value),
              fill_node_ids: slots.slots[0]!.fill_node_ids.map((i) => i.value),
              effective_node_ids: slots.slots[0]!.effective_node_ids.map((i) => i.value),
              using_fallback: slots.slots[0]!.using_fallback,
            }
          : null,
      };
    };
    const states = [snapshot("fallback example")];
    store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [
        {
          kind: "CreateNode",
          node: makeNode("form-root", "frame", "inst-card-1", { name: "Form" }),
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
    states.push(snapshot("filled with form"));
    store.applyBatch({
      expected_revision: store.getRevision(),
      operations: [{ kind: "DeleteNode", id: parseId("form-root") }],
    });
    states.push(snapshot("reset to fallback example"));

    // Negative probe: own parent insertion.
    const hostInst = makeNode("inst-card-2", "instance", "card-host", {
      paint: { kind: "none" },
      component_ref: parseId("comp-card"),
    });
    const host = makeNode("card-host", "frame", null, {
      children: [parseId("inst-card-2")],
    });
    const hostDoc = baseDoc([buttonTemplate(), cardTemplate()], [host, hostInst]);
    const hostStore = new DocumentStore({ document: hostDoc });
    const move = hostStore.applyBatch({
      expected_revision: hostStore.getRevision(),
      operations: [{ kind: "MoveNode", id: parseId("card-host"), parent_id: parseId("inst-card-2") }],
    });
    const artifact = {
      card: "DS06",
      fixture: "Card slot 'content' with fallback example title/text; form fill created via CreateNode",
      slot_definition: cardTemplate().slots,
      states,
      negative_probe: {
        input: { kind: "MoveNode", id: "card-host", parent_id: "inst-card-2" },
        expected: "SLOT_VIOLATION with full chain, document unchanged",
        actual: move.ok
          ? { ok: true }
          : {
              ok: false,
              code: move.error.code,
              message: move.error.message,
              details: move.error.details,
              revision_unchanged: hostStore.getRevision() === hostDoc.manifest.revision,
            },
      },
    };
    writeEvidence("DS06", "instance-tree.json", `${JSON.stringify(artifact, null, 2)}\n`);
    expect(states[0]!.slot?.using_fallback).toBe(true);
    expect(states[1]!.slot?.using_fallback).toBe(false);
    expect(states[2]!.slot?.using_fallback).toBe(true);
    expect(move.ok).toBe(false);
  });
});
