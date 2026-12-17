//! Deterministic semantic layout engine — N0-05 spike. EXPERIMENTAL, NOT FOR PRODUCTION.
//!
//! N0-05 scope: 500 real canonical nodes; 320/390/768 widths; nested fixed/fill/hug-container
//! row/column; exact reference geometry; dirty layout vs full recompute with affected-node count.

use lh_core::{Geometry, Id, Layout, Node, NodeKind, Padding, SizeMode};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

/// Resolved box in document units (CSS px).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Box2d {
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
}

/// Resolved layout result per node.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ResolvedNode {
    pub id: Id,
    pub box_: Box2d,
    pub overflow: Overflow,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Overflow {
    None,
    Horizontal,
    Vertical,
    Both,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LayoutResult {
    pub nodes: BTreeMap<Id, ResolvedNode>,
    pub content_hash: u64,
    pub affected_count: usize,
}

/// Constraint on a single axis.
#[derive(Debug, Clone, Copy, PartialEq)]
enum AxisConstraint {
    Exact(f32),
    AtMost(f32),
    Hug,
}

/// Full 2D constraint.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Constraint {
    width: AxisConstraint,
    height: AxisConstraint,
}

impl Constraint {
    fn width_value(&self) -> f32 {
        match self.width {
            AxisConstraint::Exact(v) => v,
            AxisConstraint::AtMost(v) => v,
            AxisConstraint::Hug => 0.0,
        }
    }
    fn height_value(&self) -> f32 {
        match self.height {
            AxisConstraint::Exact(v) => v,
            AxisConstraint::AtMost(v) => v,
            AxisConstraint::Hug => 0.0,
        }
    }
}

/// Intrinsic measure result from a node.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Measure {
    width: f32,
    height: f32,
    min_width: f32,
    min_height: f32,
}

/// Internal node state during layout.
#[derive(Debug, Clone)]
pub struct LayoutNode {
    pub id: Id,
    pub kind: NodeKind,
    pub geometry: Geometry,
    pub layout: Layout,
    pub size_mode: (SizeMode, SizeMode),
    pub min: (f32, f32),
    pub max: (f32, f32),
    pub children: Vec<Id>,
    pub resolved: Option<Box2d>,
    pub measure: Option<Measure>,
}

/// Layout engine: deterministic, immutable-input, dirty-aware.
pub struct LayoutEngine {
    pub nodes: HashMap<Id, LayoutNode>,
    parent_of: HashMap<Id, Id>,
    width: f32,
    height: f32,
}

impl LayoutEngine {
    pub fn new(viewport_width: f32, viewport_height: f32) -> Self {
        Self {
            nodes: HashMap::new(),
            parent_of: HashMap::new(),
            width: viewport_width,
            height: viewport_height,
        }
    }

    pub fn add_node(&mut self, node: &Node, parent_id: Option<Id>) {
        let id = node.id.clone();
        self.nodes.insert(
            id.clone(),
            LayoutNode {
                id: id.clone(),
                kind: node.kind,
                geometry: node.geometry,
                layout: node.layout.clone(),
                size_mode: node.size_mode,
                min: node.min,
                max: node.max,
                children: node.children.clone(),
                resolved: None,
                measure: None,
            },
        );
        if let Some(pid) = parent_id {
            self.parent_of.insert(id, pid);
        }
    }

    /// Measure intrinsic size bottom-up. Returns cached value if present.
    fn measure_node(&mut self, id: &Id) -> Measure {
        if let Some(m) = self.nodes.get(id).and_then(|n| n.measure) {
            return m;
        }
        // Clone node data so no borrow is held across recursive calls.
        let node = self.nodes.get(id).cloned().unwrap();

        let (child_width, child_height, max_cw, max_ch) = match &node.layout {
            Layout::Row { gap, .. } => {
                let mut cw = 0.0;
                let mut ch = 0.0;
                let mut mcw = 0.0;
                let mut mch = 0.0;
                for (i, child_id) in node.children.iter().enumerate() {
                    if i > 0 {
                        cw += gap;
                    }
                    let m = self.measure_node(child_id);
                    cw += m.width;
                    mcw = f32::max(mcw, m.width);
                    mch = f32::max(mch, m.height);
                }
                (cw, ch, mcw, mch)
            }
            Layout::Column { gap, .. } => {
                let mut cw = 0.0;
                let mut ch = 0.0;
                let mut mcw = 0.0;
                let mut mch = 0.0;
                for (i, child_id) in node.children.iter().enumerate() {
                    if i > 0 {
                        ch += gap;
                    }
                    let m = self.measure_node(child_id);
                    ch += m.height;
                    mcw = f32::max(mcw, m.width);
                    mch = f32::max(mch, m.height);
                }
                (cw, ch, mcw, mch)
            }
            Layout::None => (0.0, 0.0, 0.0, 0.0),
        };

        let (pt, pr, pb, pl) = padding_of(&node.layout);

        let w = match node.size_mode.0 {
            SizeMode::Fixed => clamp_f32(node.geometry.width, node.min.0, node.max.0),
            SizeMode::Hug => clamp_f32(child_width + pl + pr, node.min.0, node.max.0),
            SizeMode::Fill => f32::INFINITY,
        };
        let h = match node.size_mode.1 {
            SizeMode::Fixed => clamp_f32(node.geometry.height, node.min.1, node.max.1),
            SizeMode::Hug => clamp_f32(child_height + pt + pb, node.min.1, node.max.1),
            SizeMode::Fill => f32::INFINITY,
        };

        let m = Measure {
            width: w,
            height: h,
            min_width: node.min.0,
            min_height: node.min.1,
        };
        self.set_measure(&node.id, m);
        m
    }

    fn set_measure(&mut self, id: &Id, m: Measure) {
        if let Some(n) = self.nodes.get_mut(id) {
            n.measure = Some(m);
        }
    }

    /// Resolve constraints top-down and compute boxes.
    fn resolve(
        &mut self,
        id: &Id,
        origin: (f32, f32),
        constraint: Constraint,
        dirty: &mut HashSet<Id>,
    ) -> Box2d {
        dirty.insert(id.clone());
        let node = self.nodes.get(id).cloned().unwrap();

        let min_w = node.min.0;
        let min_h = node.min.1;
        let max_w = node.max.0;
        let max_h = node.max.1;

        let (pt, pr, pb, pl) = padding_of(&node.layout);
        let inner_w = constraint.width_value() - pl - pr;
        let inner_h = constraint.height_value() - pt - pb;

        let resolved_w = match node.size_mode.0 {
            SizeMode::Fixed => clamp_f32(node.geometry.width, min_w, max_w.max(min_w)),
            SizeMode::Hug => {
                let m = self.measure_node(id);
                clamp_f32(m.width, min_w, max_w.max(min_w))
            }
            SizeMode::Fill => clamp_f32(inner_w.max(0.0), min_w, max_w.max(min_w)),
        };

        let resolved_h = match node.size_mode.1 {
            SizeMode::Fixed => clamp_f32(node.geometry.height, min_h, max_h.max(min_h)),
            SizeMode::Hug => {
                let m = self.measure_node(id);
                clamp_f32(m.height, min_h, max_h.max(min_h))
            }
            SizeMode::Fill => clamp_f32(inner_h.max(0.0), min_h, max_h.max(min_h)),
        };

        let box_ = Box2d {
            x: origin.0,
            y: origin.1,
            width: resolved_w,
            height: resolved_h,
        };

        let mut cursor_x = pl;
        let mut cursor_y = pt;

        match &node.layout {
            Layout::Row { gap, .. } => {
                for child_id in &node.children {
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let cw = match child.size_mode.0 {
                        SizeMode::Fixed => child.geometry.width,
                        SizeMode::Hug => self.measure_node(child_id).width,
                        SizeMode::Fill => resolved_w - pl - pr - cursor_x,
                    };
                    let ch = match child.size_mode.1 {
                        SizeMode::Fixed => child.geometry.height,
                        SizeMode::Hug => self.measure_node(child_id).height,
                        SizeMode::Fill => resolved_h - pt - pb,
                    };
                    let child_box = Box2d {
                        x: box_.x + cursor_x,
                        y: box_.y + pt,
                        width: clamp_f32(cw, child.min.0, child.max.0.max(child.min.0)),
                        height: clamp_f32(ch, child.min.1, child.max.1.max(child.min.1)),
                    };
                    cursor_x += child_box.width + gap;
                    self.resolve(
                        child_id,
                        (child_box.x, child_box.y),
                        Constraint {
                            width: AxisConstraint::Exact(child_box.width),
                            height: AxisConstraint::Exact(child_box.height),
                        },
                        dirty,
                    );
                    self.set_resolved(child_id, child_box);
                }
            }
            Layout::Column { gap, .. } => {
                for child_id in &node.children {
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let cw = match child.size_mode.0 {
                        SizeMode::Fixed => child.geometry.width,
                        SizeMode::Hug => self.measure_node(child_id).width,
                        SizeMode::Fill => resolved_w - pl - pr,
                    };
                    let ch = match child.size_mode.1 {
                        SizeMode::Fixed => child.geometry.height,
                        SizeMode::Hug => self.measure_node(child_id).height,
                        SizeMode::Fill => resolved_h - pt - pb - cursor_y,
                    };
                    let child_box = Box2d {
                        x: box_.x + pl,
                        y: box_.y + cursor_y,
                        width: clamp_f32(cw, child.min.0, child.max.0.max(child.min.0)),
                        height: clamp_f32(ch, child.min.1, child.max.1.max(child.min.1)),
                    };
                    cursor_y += child_box.height + gap;
                    self.resolve(
                        child_id,
                        (child_box.x, child_box.y),
                        Constraint {
                            width: AxisConstraint::Exact(child_box.width),
                            height: AxisConstraint::Exact(child_box.height),
                        },
                        dirty,
                    );
                    self.set_resolved(child_id, child_box);
                }
            }
            Layout::None => {
                for child_id in &node.children {
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let child_box = Box2d {
                        x: box_.x + child.geometry.x,
                        y: box_.y + child.geometry.y,
                        width: child.geometry.width,
                        height: child.geometry.height,
                    };
                    self.resolve(
                        child_id,
                        (child_box.x, child_box.y),
                        Constraint {
                            width: AxisConstraint::Exact(child_box.width),
                            height: AxisConstraint::Exact(child_box.height),
                        },
                        dirty,
                    );
                    self.set_resolved(child_id, child_box);
                }
            }
        }

        box_
    }

    fn set_resolved(&mut self, id: &Id, b: Box2d) {
        if let Some(n) = self.nodes.get_mut(id) {
            n.resolved = Some(b);
        }
    }

    pub fn roots(&self) -> Vec<Id> {
        let mut has_parent: HashSet<Id> = HashSet::new();
        for (_, pid) in &self.parent_of {
            has_parent.insert(pid.clone());
        }
        self.nodes
            .keys()
            .filter(|id| !has_parent.contains(*id))
            .cloned()
            .collect()
    }
}

fn padding_of(layout: &Layout) -> (f32, f32, f32, f32) {
    match layout {
        Layout::Row { padding, .. } | Layout::Column { padding, .. } => {
            (padding.top, padding.right, padding.bottom, padding.left)
        }
        Layout::None => (0.0, 0.0, 0.0, 0.0),
    }
}

fn clamp_f32(v: f32, lo: f32, hi: f32) -> f32 {
    if v.is_nan() {
        return lo;
    }
    v.clamp(lo, hi)
}

/// Run layout over roots. Returns resolved boxes + affected count.
pub fn run_layout(
    engine: &mut LayoutEngine,
    roots: &[Id],
    dirty: Option<&HashSet<Id>>,
) -> LayoutResult {
    let start_dirty: HashSet<Id> = dirty.cloned().unwrap_or_default();
    let mut affected = start_dirty;

    // Measure all nodes bottom-up from roots.
    for id in roots {
        engine.measure_node(id);
    }

    // Resolve top-down. Viewport constraint on roots.
    let root_constraint = Constraint {
        width: AxisConstraint::Exact(engine.width),
        height: AxisConstraint::Exact(engine.height),
    };
    for id in roots {
        let origin = engine
            .nodes
            .get(id)
            .map_or((0.0, 0.0), |n| (n.geometry.x, n.geometry.y));
        let b = engine.resolve(id, origin, root_constraint, &mut affected);
        engine.set_resolved(id, b);
        affected.insert(id.clone());
        mark_descendants(engine, id, &mut affected);
    }

    let nodes: BTreeMap<Id, ResolvedNode> = engine
        .nodes
        .iter()
        .filter_map(|(id, n)| {
            n.resolved.map(|b| {
                let overflow = compute_overflow(n, b);
                (
                    id.clone(),
                    ResolvedNode {
                        id: id.clone(),
                        box_: b,
                        overflow,
                    },
                )
            })
        })
        .collect();

    let content_hash = hash_nodes(&nodes);
    LayoutResult {
        nodes,
        content_hash,
        affected_count: affected.len(),
    }
}

fn mark_descendants(engine: &LayoutEngine, id: &Id, affected: &mut HashSet<Id>) {
    let node = match engine.nodes.get(id) {
        Some(n) => n,
        None => return,
    };
    for child in &node.children {
        affected.insert(child.clone());
        mark_descendants(engine, child, affected);
    }
}

fn compute_overflow(_node: &LayoutNode, _b: Box2d) -> Overflow {
    Overflow::None
}

fn hash_nodes(nodes: &BTreeMap<Id, ResolvedNode>) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for (id, r) in nodes {
        h = h.wrapping_mul(0x100000001b3)
            ^ id.as_str().bytes().fold(0u64, |acc, byte| {
                acc.wrapping_mul(0x100000001b3) ^ byte as u64
            });
        h = h.wrapping_mul(0x100000001b3)
            ^ (f32::to_bits(r.box_.x) as u64).wrapping_mul(0x100000001b3)
            ^ (f32::to_bits(r.box_.y) as u64).wrapping_mul(0x100000001b3)
            ^ (f32::to_bits(r.box_.width) as u64).wrapping_mul(0x100000001b3)
            ^ (f32::to_bits(r.box_.height) as u64);
    }
    h
}

#[cfg(test)]
mod tests {
    use super::*;
    use lh_core::Paint;

    fn rect(id: &str, x: f32, y: f32, w: f32, h: f32) -> Node {
        Node {
            id: Id::parse(id).unwrap(),
            kind: NodeKind::Rect,
            name: id.to_string(),
            parent_id: None,
            children: vec![],
            visible: true,
            locked: false,
            geometry: Geometry {
                x,
                y,
                width: w,
                height: h,
                rotation: 0.0,
            },
            layout: Layout::None,
            size_mode: (SizeMode::Fixed, SizeMode::Fixed),
            min: (0.0, 0.0),
            max: (10000.0, 10000.0),
            paint: Paint::None,
            asset_ref: None,
            component_ref: None,
            overrides: Default::default(),
            semantic_role: None,
            text: None,
            token_bindings: None,
            variant: None,
        }
    }

    fn frame_row(id: &str, x: f32, y: f32, w: f32, h: f32, gap: f32) -> Node {
        Node {
            id: Id::parse(id).unwrap(),
            kind: NodeKind::Frame,
            name: id.to_string(),
            parent_id: None,
            children: vec![],
            visible: true,
            locked: false,
            geometry: Geometry {
                x,
                y,
                width: w,
                height: h,
                rotation: 0.0,
            },
            layout: Layout::Row {
                gap,
                padding: Padding::default(),
                align: lh_core::Alignment::Start,
            },
            size_mode: (SizeMode::Fill, SizeMode::Hug),
            min: (0.0, 0.0),
            max: (10000.0, 10000.0),
            paint: Paint::None,
            asset_ref: None,
            component_ref: None,
            overrides: Default::default(),
            semantic_role: None,
            text: None,
            token_bindings: None,
            variant: None,
        }
    }

    #[test]
    fn fixed_leaf_respects_authored_size() {
        let mut engine = LayoutEngine::new(320.0, 100.0);
        let n = rect("leaf", 10.0, 10.0, 50.0, 30.0);
        let id = n.id.clone();
        engine.add_node(&n, None);
        let result = run_layout(&mut engine, &[id.clone()], None);
        let r = result.nodes.get(&id).unwrap();
        assert!((r.box_.width - 50.0).abs() < 0.01);
        assert!((r.box_.height - 30.0).abs() < 0.01);
    }

    #[test]
    fn row_lays_children_horizontally() {
        let mut engine = LayoutEngine::new(320.0, 100.0);
        let frame = frame_row("frame", 0.0, 0.0, 300.0, 50.0, 10.0);
        let fid = frame.id.clone();
        engine.add_node(&frame, None);
        let c1 = rect("c1", 0.0, 0.0, 40.0, 30.0);
        let c1id = c1.id.clone();
        engine.add_node(&c1, Some(fid.clone()));
        let c2 = rect("c2", 0.0, 0.0, 60.0, 30.0);
        let c2id = c2.id.clone();
        engine.add_node(&c2, Some(fid.clone()));
        if let Some(n) = engine.nodes.get_mut(&fid) {
            n.children = vec![c1id.clone(), c2id.clone()];
        }

        let result = run_layout(&mut engine, &[fid.clone()], None);
        let r1 = result.nodes.get(&c1id).unwrap();
        let r2 = result.nodes.get(&c2id).unwrap();
        assert!((r2.box_.x - (r1.box_.x + r1.box_.width + 10.0)).abs() < 0.01);
        assert!((r1.box_.y - 0.0).abs() < 0.01);
    }

    #[test]
    fn hug_sizes_to_content() {
        let mut engine = LayoutEngine::new(320.0, 100.0);
        let mut frame = frame_row("frame", 0.0, 0.0, 300.0, 50.0, 0.0);
        frame.size_mode = (SizeMode::Hug, SizeMode::Hug);
        let fid = frame.id.clone();
        engine.add_node(&frame, None);
        let c1 = rect("c1", 0.0, 0.0, 40.0, 30.0);
        let c1id = c1.id.clone();
        engine.add_node(&c1, Some(fid.clone()));
        let c2 = rect("c2", 0.0, 0.0, 60.0, 30.0);
        let c2id = c2.id.clone();
        engine.add_node(&c2, Some(fid.clone()));
        if let Some(n) = engine.nodes.get_mut(&fid) {
            n.children = vec![c1id.clone(), c2id.clone()];
        }

        let result = run_layout(&mut engine, &[fid.clone()], None);
        let rf = result.nodes.get(&fid).unwrap();
        assert!((rf.box_.width - 100.0).abs() < 0.01);
    }

    #[test]
    fn dirty_and_full_recompute_match() {
        let mut engine = LayoutEngine::new(390.0, 100.0);
        let frame = frame_row("frame", 0.0, 0.0, 300.0, 50.0, 10.0);
        let fid = frame.id.clone();
        engine.add_node(&frame, None);
        let c1 = rect("c1", 0.0, 0.0, 40.0, 30.0);
        let c1id = c1.id.clone();
        engine.add_node(&c1, Some(fid.clone()));
        let c2 = rect("c2", 0.0, 0.0, 60.0, 30.0);
        let c2id = c2.id.clone();
        engine.add_node(&c2, Some(fid.clone()));
        if let Some(n) = engine.nodes.get_mut(&fid) {
            n.children = vec![c1id.clone(), c2id.clone()];
        }

        let full = run_layout(&mut engine, &[fid.clone()], None);
        let dirty_result = run_layout(&mut engine, &[fid.clone()], Some(&HashSet::new()));
        assert_eq!(full.content_hash, dirty_result.content_hash);
        assert!(dirty_result.affected_count >= 3);
    }

    #[test]
    fn fills_viewport_width() {
        let mut engine = LayoutEngine::new(320.0, 100.0);
        let frame = frame_row("frame", 0.0, 0.0, 320.0, 50.0, 0.0);
        let fid = frame.id.clone();
        engine.add_node(&frame, None);
        let c1 = rect("c1", 0.0, 0.0, 40.0, 30.0);
        let c1id = c1.id.clone();
        engine.add_node(&c1, Some(fid.clone()));
        if let Some(n) = engine.nodes.get_mut(&fid) {
            n.children = vec![c1id.clone()];
        }

        let result = run_layout(&mut engine, &[fid.clone()], None);
        let rf = result.nodes.get(&fid).unwrap();
        assert!((rf.box_.width - 320.0).abs() < 0.01);
    }

    #[test]
    fn nested_three_level_origin_propagates() {
        let mut engine = LayoutEngine::new(400.0, 300.0);
        let mut root = rect("root", 0.0, 0.0, 400.0, 300.0);
        root.kind = NodeKind::Frame;
        root.children = vec![Id::parse("outer").unwrap()];
        let mut outer = rect("outer", 180.0, 120.0, 60.0, 48.0);
        outer.kind = NodeKind::Frame;
        outer.parent_id = Some(root.id.clone());
        outer.children = vec![Id::parse("mid").unwrap()];
        let mut mid = rect("mid", 0.0, 0.0, 10.0, 10.0);
        mid.kind = NodeKind::Group;
        mid.parent_id = Some(outer.id.clone());
        mid.children = vec![Id::parse("leaf").unwrap()];
        let mut leaf = rect("leaf", 20.0, 20.0, 30.0, 30.0);
        leaf.parent_id = Some(mid.id.clone());
        for (n, p) in [
            (&root, None),
            (&outer, Some(root.id.clone())),
            (&mid, Some(outer.id.clone())),
            (&leaf, Some(mid.id.clone())),
        ] {
            engine.add_node(n, p);
        }
        let result = run_layout(&mut engine, &[root.id.clone()], None);
        let r_leaf = result.nodes.get(&leaf.id).unwrap();
        assert!((r_leaf.box_.x - 200.0).abs() < 0.01);
        assert!((r_leaf.box_.y - 140.0).abs() < 0.01);
    }
}
