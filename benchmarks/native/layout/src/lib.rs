//! Deterministic semantic layout engine — N0-05 & M2-01/C2-01.
//!
//! Supports nested Row/Column/None containers, padding/gap, Start/Center/End/Justify alignment,
//! Fixed/Fill/Hug sizing with min/max clamping (including water-filling among Fill children),
//! explicit overflow diagnostics (Horizontal/Vertical/Both), and true incremental dirty-node
//! recompute matching full recompute deterministically across 320/390/768/1440 widths.

use lh_core::{Alignment, Geometry, Id, Layout, Node, NodeKind, SizeMode};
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
#[allow(dead_code)]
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
    measure: Option<Measure>,
    last_input: Option<(f32, f32, Constraint)>,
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
                last_input: None,
            },
        );
        if let Some(pid) = parent_id {
            self.parent_of.insert(id, pid);
        } else {
            self.parent_of.remove(&id);
        }
    }

    /// Update an existing node in place while preserving cached resolved boxes on clean subtrees.
    pub fn update_node(&mut self, node: &Node, parent_id: Option<Id>) {
        let id = node.id.clone();
        let existing_resolved = self.nodes.get(&id).and_then(|n| n.resolved);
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
                resolved: existing_resolved,
                measure: None,
                last_input: None,
            },
        );
        if let Some(pid) = parent_id {
            self.parent_of.insert(id.clone(), pid);
        } else {
            self.parent_of.remove(&id);
        }
        self.invalidate_ancestors(&id);
    }

    fn invalidate_ancestors(&mut self, id: &Id) {
        let mut cursor = Some(id.clone());
        while let Some(current) = cursor {
            if let Some(n) = self.nodes.get_mut(&current) {
                n.measure = None;
            }
            cursor = self.parent_of.get(&current).cloned();
        }
    }

    fn collect_ancestors(&self, id: &Id, out: &mut HashSet<Id>) {
        let mut cursor = self.parent_of.get(id).cloned();
        while let Some(current) = cursor {
            if !out.insert(current.clone()) {
                break;
            }
            cursor = self.parent_of.get(&current).cloned();
        }
    }

    fn collect_descendants(&self, id: &Id, out: &mut HashSet<Id>) {
        if let Some(node) = self.nodes.get(id) {
            for child in &node.children {
                if out.insert(child.clone()) {
                    self.collect_descendants(child, out);
                }
            }
        }
    }

    /// Measure intrinsic size bottom-up. Returns cached value if present.
    fn measure_node(&mut self, id: &Id) -> Measure {
        if let Some(m) = self.nodes.get(id).and_then(|n| n.measure) {
            return m;
        }
        let node = match self.nodes.get(id).cloned() {
            Some(n) => n,
            None => {
                return Measure {
                    width: 0.0,
                    height: 0.0,
                    min_width: 0.0,
                    min_height: 0.0,
                };
            }
        };

        let (child_width, child_height) = match &node.layout {
            Layout::Row { gap, .. } => {
                let mut cw = 0.0;
                let mut ch = 0.0;
                for (i, child_id) in node.children.iter().enumerate() {
                    if i > 0 {
                        cw += gap;
                    }
                    let m = self.measure_node(child_id);
                    cw += m.width;
                    ch = f32::max(ch, m.height);
                }
                (cw, ch)
            }
            Layout::Column { gap, .. } => {
                let mut cw = 0.0;
                let mut ch = 0.0;
                for (i, child_id) in node.children.iter().enumerate() {
                    if i > 0 {
                        ch += gap;
                    }
                    let m = self.measure_node(child_id);
                    cw = f32::max(cw, m.width);
                    ch += m.height;
                }
                (cw, ch)
            }
            Layout::None => (0.0, 0.0),
        };

        let (pt, pr, pb, pl) = padding_of(&node.layout);
        let max_w = node.max.0.max(node.min.0);
        let max_h = node.max.1.max(node.min.1);

        // Inside a Hug parent, a Fill child contributes its minimum bound (not infinity).
        let w = match node.size_mode.0 {
            SizeMode::Fixed => clamp_f32(node.geometry.width, node.min.0, max_w),
            SizeMode::Hug => clamp_f32(child_width + pl + pr, node.min.0, max_w),
            SizeMode::Fill => clamp_f32(node.min.0, node.min.0, max_w),
        };
        let h = match node.size_mode.1 {
            SizeMode::Fixed => clamp_f32(node.geometry.height, node.min.1, max_h),
            SizeMode::Hug => clamp_f32(child_height + pt + pb, node.min.1, max_h),
            SizeMode::Fill => clamp_f32(node.min.1, node.min.1, max_h),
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
    /// When `must_visit` is `Some(set)`, clean nodes whose resolved box and input constraint
    /// match their cached values are skipped without re-resolving descendants.
    fn resolve(
        &mut self,
        id: &Id,
        origin: (f32, f32),
        constraint: Constraint,
        must_visit: Option<&HashSet<Id>>,
        affected: &mut HashSet<Id>,
    ) -> Box2d {
        let node = self.nodes.get(id).cloned().unwrap();

        if let Some(dirty_scope) = must_visit
            && !dirty_scope.contains(id)
            && let (Some(cached_box), Some(cached_input)) = (node.resolved, node.last_input)
            && cached_input == (origin.0, origin.1, constraint)
        {
            return cached_box;
        }

        affected.insert(id.clone());

        let min_w = node.min.0;
        let min_h = node.min.1;
        let max_w = node.max.0.max(min_w);
        let max_h = node.max.1.max(min_h);

        let (pt, pr, pb, pl) = padding_of(&node.layout);
        let fill_w = (constraint.width_value() - pl - pr).max(0.0);
        let fill_h = (constraint.height_value() - pt - pb).max(0.0);

        let resolved_w = match node.size_mode.0 {
            SizeMode::Fixed => clamp_f32(node.geometry.width, min_w, max_w),
            SizeMode::Hug => {
                let m = self.measure_node(id);
                clamp_f32(m.width, min_w, max_w)
            }
            SizeMode::Fill => clamp_f32(fill_w, min_w, max_w),
        };

        let resolved_h = match node.size_mode.1 {
            SizeMode::Fixed => clamp_f32(node.geometry.height, min_h, max_h),
            SizeMode::Hug => {
                let m = self.measure_node(id);
                clamp_f32(m.height, min_h, max_h)
            }
            SizeMode::Fill => clamp_f32(fill_h, min_h, max_h),
        };

        let box_ = Box2d {
            x: origin.0,
            y: origin.1,
            width: resolved_w,
            height: resolved_h,
        };
        if let Some(n) = self.nodes.get_mut(id) {
            n.resolved = Some(box_);
            n.last_input = Some((origin.0, origin.1, constraint));
        }

        let inner_w = (resolved_w - pl - pr).max(0.0);
        let inner_h = (resolved_h - pt - pb).max(0.0);

        match &node.layout {
            Layout::Row { gap, align, .. } => {
                let count = node.children.len();
                let gap_total = gap * (count.saturating_sub(1) as f32);

                let mut child_widths = vec![0.0f32; count];
                let mut child_heights = vec![0.0f32; count];
                let mut is_fill_w = vec![false; count];
                let mut fill_bounds: Vec<(f32, f32)> = vec![(0.0, 0.0); count];
                let mut non_fill_sum = 0.0f32;

                for (i, child_id) in node.children.iter().enumerate() {
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let c_max_w = child.max.0.max(child.min.0);
                    let c_max_h = child.max.1.max(child.min.1);

                    match child.size_mode.0 {
                        SizeMode::Fixed => {
                            let w = clamp_f32(child.geometry.width, child.min.0, c_max_w);
                            child_widths[i] = w;
                            non_fill_sum += w;
                        }
                        SizeMode::Hug => {
                            let mw = self.measure_node(child_id).width;
                            let w = clamp_f32(mw, child.min.0, c_max_w);
                            child_widths[i] = w;
                            non_fill_sum += w;
                        }
                        SizeMode::Fill => {
                            is_fill_w[i] = true;
                            fill_bounds[i] = (child.min.0, c_max_w);
                        }
                    }

                    child_heights[i] = match child.size_mode.1 {
                        SizeMode::Fixed => clamp_f32(child.geometry.height, child.min.1, c_max_h),
                        SizeMode::Hug => {
                            let mh = self.measure_node(child_id).height;
                            clamp_f32(mh, child.min.1, c_max_h)
                        }
                        SizeMode::Fill => clamp_f32(inner_h, child.min.1, c_max_h),
                    };
                }

                // Distribute remaining horizontal space across Fill children with min/max water-filling.
                distribute_fill(
                    (inner_w - non_fill_sum - gap_total).max(0.0),
                    &is_fill_w,
                    &fill_bounds,
                    &mut child_widths,
                );

                let total_child_width = child_widths.iter().sum::<f32>() + gap_total;
                let leftover = (inner_w - total_child_width).max(0.0);
                let space_per_gap = if matches!(align, Alignment::Justify) && count > 1 {
                    leftover / (count - 1) as f32
                } else {
                    0.0
                };
                let initial_offset = match align {
                    Alignment::Center => leftover / 2.0,
                    Alignment::End => leftover,
                    _ => 0.0,
                };
                let mut cursor_x = pl + initial_offset;

                for (i, child_id) in node.children.iter().enumerate() {
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let cw = child_widths[i];
                    let ch = child_heights[i];
                    let child_y_offset = match child.size_mode.1 {
                        SizeMode::Fill if (ch - inner_h).abs() < 0.001 => 0.0,
                        _ => match align {
                            Alignment::Center => (inner_h - ch).max(0.0) / 2.0,
                            Alignment::End => (inner_h - ch).max(0.0),
                            _ => 0.0,
                        },
                    };

                    let cx = box_.x + cursor_x;
                    let cy = box_.y + pt + child_y_offset;
                    cursor_x += cw + gap + space_per_gap;

                    self.resolve(
                        child_id,
                        (cx, cy),
                        Constraint {
                            width: AxisConstraint::Exact(cw),
                            height: AxisConstraint::Exact(ch),
                        },
                        must_visit,
                        affected,
                    );
                }
            }
            Layout::Column { gap, align, .. } => {
                let count = node.children.len();
                let gap_total = gap * (count.saturating_sub(1) as f32);

                let mut child_widths = vec![0.0f32; count];
                let mut child_heights = vec![0.0f32; count];
                let mut is_fill_h = vec![false; count];
                let mut fill_bounds: Vec<(f32, f32)> = vec![(0.0, 0.0); count];
                let mut non_fill_sum = 0.0f32;

                for (i, child_id) in node.children.iter().enumerate() {
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let c_max_w = child.max.0.max(child.min.0);
                    let c_max_h = child.max.1.max(child.min.1);

                    child_widths[i] = match child.size_mode.0 {
                        SizeMode::Fixed => clamp_f32(child.geometry.width, child.min.0, c_max_w),
                        SizeMode::Hug => {
                            let mw = self.measure_node(child_id).width;
                            clamp_f32(mw, child.min.0, c_max_w)
                        }
                        SizeMode::Fill => clamp_f32(inner_w, child.min.0, c_max_w),
                    };

                    match child.size_mode.1 {
                        SizeMode::Fixed => {
                            let h = clamp_f32(child.geometry.height, child.min.1, c_max_h);
                            child_heights[i] = h;
                            non_fill_sum += h;
                        }
                        SizeMode::Hug => {
                            let mh = self.measure_node(child_id).height;
                            let h = clamp_f32(mh, child.min.1, c_max_h);
                            child_heights[i] = h;
                            non_fill_sum += h;
                        }
                        SizeMode::Fill => {
                            is_fill_h[i] = true;
                            fill_bounds[i] = (child.min.1, c_max_h);
                        }
                    }
                }

                distribute_fill(
                    (inner_h - non_fill_sum - gap_total).max(0.0),
                    &is_fill_h,
                    &fill_bounds,
                    &mut child_heights,
                );

                let total_child_height = child_heights.iter().sum::<f32>() + gap_total;
                let leftover = (inner_h - total_child_height).max(0.0);
                let space_per_gap = if matches!(align, Alignment::Justify) && count > 1 {
                    leftover / (count - 1) as f32
                } else {
                    0.0
                };
                let initial_offset = match align {
                    Alignment::Center => leftover / 2.0,
                    Alignment::End => leftover,
                    _ => 0.0,
                };
                let mut cursor_y = pt + initial_offset;

                for (i, child_id) in node.children.iter().enumerate() {
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let cw = child_widths[i];
                    let ch = child_heights[i];
                    let child_x_offset = match child.size_mode.0 {
                        SizeMode::Fill if (cw - inner_w).abs() < 0.001 => 0.0,
                        _ => match align {
                            Alignment::Center => (inner_w - cw).max(0.0) / 2.0,
                            Alignment::End => (inner_w - cw).max(0.0),
                            _ => 0.0,
                        },
                    };

                    let cx = box_.x + pl + child_x_offset;
                    let cy = box_.y + cursor_y;
                    cursor_y += ch + gap + space_per_gap;

                    self.resolve(
                        child_id,
                        (cx, cy),
                        Constraint {
                            width: AxisConstraint::Exact(cw),
                            height: AxisConstraint::Exact(ch),
                        },
                        must_visit,
                        affected,
                    );
                }
            }
            Layout::None => {
                for child_id in &node.children {
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let c_max_w = child.max.0.max(child.min.0);
                    let c_max_h = child.max.1.max(child.min.1);
                    let cw = clamp_f32(child.geometry.width, child.min.0, c_max_w);
                    let ch = clamp_f32(child.geometry.height, child.min.1, c_max_h);
                    self.resolve(
                        child_id,
                        (box_.x + child.geometry.x, box_.y + child.geometry.y),
                        Constraint {
                            width: AxisConstraint::Exact(cw),
                            height: AxisConstraint::Exact(ch),
                        },
                        must_visit,
                        affected,
                    );
                }
            }
        }

        box_
    }

    pub fn roots(&self) -> Vec<Id> {
        let mut has_parent: HashSet<Id> = HashSet::new();
        for id in self.parent_of.keys() {
            has_parent.insert(id.clone());
        }
        self.nodes
            .keys()
            .filter(|id| !has_parent.contains(*id))
            .cloned()
            .collect()
    }
}

/// Water-filling distribution across Fill children respecting `[min, max]` bounds.
fn distribute_fill(available: f32, is_fill: &[bool], bounds: &[(f32, f32)], out: &mut [f32]) {
    let mut active: Vec<usize> = is_fill
        .iter()
        .enumerate()
        .filter_map(|(i, &flag)| if flag { Some(i) } else { None })
        .collect();
    if active.is_empty() {
        return;
    }

    let mut remaining = available.max(0.0);
    while !active.is_empty() {
        let share = remaining / active.len() as f32;
        let mut clamped_any = false;
        let mut next_active = Vec::with_capacity(active.len());

        for &idx in &active {
            let (lo, hi) = bounds[idx];
            if share < lo {
                out[idx] = lo;
                remaining = (remaining - lo).max(0.0);
                clamped_any = true;
            } else if share > hi {
                out[idx] = hi;
                remaining = (remaining - hi).max(0.0);
                clamped_any = true;
            } else {
                next_active.push(idx);
            }
        }

        if !clamped_any {
            for idx in next_active {
                out[idx] = share;
            }
            break;
        }
        active = next_active;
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
///
/// When `dirty` is `Some(dirty_ids)` and the engine has already been resolved at least once,
/// clean subtrees whose inputs are unchanged are skipped and excluded from `affected_count`,
/// while still guaranteeing exact parity with a full recompute (`dirty = None`).
pub fn run_layout(
    engine: &mut LayoutEngine,
    roots: &[Id],
    dirty: Option<&HashSet<Id>>,
) -> LayoutResult {
    let all_roots_cached = roots
        .iter()
        .all(|id| engine.nodes.get(id).and_then(|n| n.resolved).is_some());

    let must_visit: Option<HashSet<Id>> = match dirty {
        Some(dirty_ids) if all_roots_cached => {
            let mut scope = HashSet::new();
            for id in dirty_ids {
                if engine.nodes.contains_key(id) {
                    scope.insert(id.clone());
                    engine.invalidate_ancestors(id);
                    engine.collect_ancestors(id, &mut scope);
                    engine.collect_descendants(id, &mut scope);
                }
            }
            Some(scope)
        }
        _ => None,
    };

    let mut affected = HashSet::new();

    if must_visit.as_ref().is_some_and(|scope| scope.is_empty()) {
        // Fast path: cached layout with zero dirty nodes.
    } else {
        // Measure all nodes bottom-up from roots (reusing cached measures on clean subtrees).
        for id in roots {
            engine.measure_node(id);
        }

        // Resolve top-down with viewport constraint on roots.
        let root_constraint = Constraint {
            width: AxisConstraint::Exact(engine.width),
            height: AxisConstraint::Exact(engine.height),
        };
        for id in roots {
            let origin = engine
                .nodes
                .get(id)
                .map_or((0.0, 0.0), |n| (n.geometry.x, n.geometry.y));
            engine.resolve(
                id,
                origin,
                root_constraint,
                must_visit.as_ref(),
                &mut affected,
            );
        }
    }

    let nodes: BTreeMap<Id, ResolvedNode> = engine
        .nodes
        .iter()
        .filter_map(|(id, n)| {
            n.resolved.map(|b| {
                let overflow = compute_overflow(n, b, &engine.nodes);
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

fn compute_overflow(node: &LayoutNode, box_: Box2d, nodes: &HashMap<Id, LayoutNode>) -> Overflow {
    let mut horizontal = false;
    let mut vertical = false;

    match &node.layout {
        Layout::Row { gap, .. } => {
            let (pt, pr, pb, pl) = padding_of(&node.layout);
            if pl + pr > box_.width + 0.001 {
                horizontal = true;
            }
            if pt + pb > box_.height + 0.001 {
                vertical = true;
            }
            let inner_w = box_.width - pl - pr;
            let inner_h = box_.height - pt - pb;

            let mut content_w = 0.0;
            let mut max_content_h = 0.0;
            for (i, child_id) in node.children.iter().enumerate() {
                if let Some(child) = nodes.get(child_id) {
                    if i > 0 {
                        content_w += gap;
                    }
                    let (cw, ch) = if let Some(resolved) = child.resolved {
                        (resolved.width, resolved.height)
                    } else {
                        let cw = match child.size_mode.0 {
                            SizeMode::Fixed => child.geometry.width,
                            SizeMode::Hug => child.measure.map(|m| m.width).unwrap_or(0.0),
                            SizeMode::Fill => child.min.0,
                        };
                        let ch = match child.size_mode.1 {
                            SizeMode::Fixed => child.geometry.height,
                            SizeMode::Hug => child.measure.map(|m| m.height).unwrap_or(0.0),
                            SizeMode::Fill => inner_h.max(child.min.1),
                        };
                        (cw, ch)
                    };
                    content_w += cw;
                    max_content_h = f32::max(max_content_h, ch);
                }
            }
            if content_w > inner_w + 0.001 {
                horizontal = true;
            }
            if max_content_h > inner_h + 0.001 {
                vertical = true;
            }
        }
        Layout::Column { gap, .. } => {
            let (pt, pr, pb, pl) = padding_of(&node.layout);
            if pl + pr > box_.width + 0.001 {
                horizontal = true;
            }
            if pt + pb > box_.height + 0.001 {
                vertical = true;
            }
            let inner_w = box_.width - pl - pr;
            let inner_h = box_.height - pt - pb;

            let mut content_h = 0.0;
            let mut max_content_w = 0.0;
            for (i, child_id) in node.children.iter().enumerate() {
                if let Some(child) = nodes.get(child_id) {
                    if i > 0 {
                        content_h += gap;
                    }
                    let (cw, ch) = if let Some(resolved) = child.resolved {
                        (resolved.width, resolved.height)
                    } else {
                        let cw = match child.size_mode.0 {
                            SizeMode::Fixed => child.geometry.width,
                            SizeMode::Hug => child.measure.map(|m| m.width).unwrap_or(0.0),
                            SizeMode::Fill => inner_w.max(child.min.0),
                        };
                        let ch = match child.size_mode.1 {
                            SizeMode::Fixed => child.geometry.height,
                            SizeMode::Hug => child.measure.map(|m| m.height).unwrap_or(0.0),
                            SizeMode::Fill => child.min.1,
                        };
                        (cw, ch)
                    };
                    max_content_w = f32::max(max_content_w, cw);
                    content_h += ch;
                }
            }
            if max_content_w > inner_w + 0.001 {
                horizontal = true;
            }
            if content_h > inner_h + 0.001 {
                vertical = true;
            }
        }
        Layout::None => {
            for child_id in &node.children {
                if let Some(child) = nodes.get(child_id) {
                    let (rel_x, rel_y, cw, ch) = if let Some(resolved) = child.resolved {
                        (
                            resolved.x - box_.x,
                            resolved.y - box_.y,
                            resolved.width,
                            resolved.height,
                        )
                    } else {
                        (
                            child.geometry.x,
                            child.geometry.y,
                            child.geometry.width,
                            child.geometry.height,
                        )
                    };
                    if rel_x < -0.001 || rel_x + cw > box_.width + 0.001 {
                        horizontal = true;
                    }
                    if rel_y < -0.001 || rel_y + ch > box_.height + 0.001 {
                        vertical = true;
                    }
                }
            }
        }
    }

    match (horizontal, vertical) {
        (true, true) => Overflow::Both,
        (true, false) => Overflow::Horizontal,
        (false, true) => Overflow::Vertical,
        (false, false) => Overflow::None,
    }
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
    use lh_core::{Padding, Paint};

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
        let mut node = rect(id, x, y, w, h);
        node.kind = NodeKind::Frame;
        node.layout = Layout::Row {
            gap,
            padding: Padding::default(),
            align: Alignment::Start,
        };
        node.size_mode = (SizeMode::Fill, SizeMode::Hug);
        node
    }

    fn frame_col(id: &str, x: f32, y: f32, w: f32, h: f32, gap: f32) -> Node {
        let mut node = rect(id, x, y, w, h);
        node.kind = NodeKind::Frame;
        node.layout = Layout::Column {
            gap,
            padding: Padding::default(),
            align: Alignment::Start,
        };
        node.size_mode = (SizeMode::Fill, SizeMode::Hug);
        node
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
        assert_eq!(result.affected_count, 1);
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
        engine.nodes.get_mut(&fid).unwrap().children = vec![c1id.clone(), c2id.clone()];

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
        engine.nodes.get_mut(&fid).unwrap().children = vec![c1id.clone(), c2id.clone()];

        let result = run_layout(&mut engine, &[fid.clone()], None);
        let rf = result.nodes.get(&fid).unwrap();
        assert!((rf.box_.width - 100.0).abs() < 0.01);
    }

    #[test]
    fn dirty_and_full_recompute_match_and_skip_clean_subtrees() {
        let mut engine = LayoutEngine::new(390.0, 400.0);
        let mut root = frame_col("root", 0.0, 0.0, 390.0, 400.0, 12.0);
        root.size_mode = (SizeMode::Fixed, SizeMode::Fixed);

        let mut left = frame_col("left", 0.0, 0.0, 200.0, 120.0, 8.0);
        left.size_mode = (SizeMode::Fixed, SizeMode::Fixed);
        let l1 = rect("l1", 0.0, 0.0, 80.0, 30.0);

        let mut right = frame_col("right", 0.0, 0.0, 200.0, 120.0, 8.0);
        right.size_mode = (SizeMode::Fixed, SizeMode::Fixed);
        let r1 = rect("r1", 0.0, 0.0, 90.0, 30.0);

        left.children = vec![l1.id.clone()];
        right.children = vec![r1.id.clone()];
        root.children = vec![left.id.clone(), right.id.clone()];

        engine.add_node(&root, None);
        engine.add_node(&left, Some(root.id.clone()));
        engine.add_node(&l1, Some(left.id.clone()));
        engine.add_node(&right, Some(root.id.clone()));
        engine.add_node(&r1, Some(right.id.clone()));

        let full = run_layout(&mut engine, &[root.id.clone()], None);
        assert_eq!(full.affected_count, 5);

        // Empty dirty set touches zero nodes and preserves exact hash
        let empty_dirty = run_layout(&mut engine, &[root.id.clone()], Some(&HashSet::new()));
        assert_eq!(empty_dirty.content_hash, full.content_hash);
        assert_eq!(empty_dirty.affected_count, 0);

        // Edit only l1 inside fixed left container: right subtree is skipped!
        let mut updated_l1 = l1.clone();
        updated_l1.geometry.width = 120.0;
        engine.update_node(&updated_l1, Some(left.id.clone()));

        let mut dirty = HashSet::new();
        dirty.insert(l1.id.clone());
        let incremental = run_layout(&mut engine, &[root.id.clone()], Some(&dirty));

        let mut fresh_engine = LayoutEngine::new(390.0, 400.0);
        fresh_engine.add_node(&root, None);
        fresh_engine.add_node(&left, Some(root.id.clone()));
        fresh_engine.add_node(&updated_l1, Some(left.id.clone()));
        fresh_engine.add_node(&right, Some(root.id.clone()));
        fresh_engine.add_node(&r1, Some(right.id.clone()));
        let fresh_full = run_layout(&mut fresh_engine, &[root.id.clone()], None);

        assert_eq!(incremental.content_hash, fresh_full.content_hash);
        assert!(incremental.affected_count < fresh_full.affected_count);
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
        engine.nodes.get_mut(&fid).unwrap().children = vec![c1id.clone()];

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

    #[test]
    fn row_center_end_and_justify_alignments() {
        for (align, expected_x2) in [
            (Alignment::Center, 100.0),
            (Alignment::End, 200.0),
            (Alignment::Justify, 250.0),
        ] {
            let mut engine = LayoutEngine::new(320.0, 100.0);
            let mut frame = frame_row("frame", 0.0, 0.0, 300.0, 50.0, 10.0);
            frame.size_mode = (SizeMode::Fixed, SizeMode::Hug);
            frame.layout = Layout::Row {
                gap: 10.0,
                padding: Padding::default(),
                align,
            };
            let fid = frame.id.clone();
            engine.add_node(&frame, None);

            if align == Alignment::Justify {
                let c1 = rect("c1", 0.0, 0.0, 50.0, 30.0);
                let c2 = rect("c2", 0.0, 0.0, 50.0, 30.0);
                engine.add_node(&c1, Some(fid.clone()));
                engine.add_node(&c2, Some(fid.clone()));
                engine.nodes.get_mut(&fid).unwrap().children = vec![c1.id.clone(), c2.id.clone()];
                let result = run_layout(&mut engine, &[fid], None);
                assert!((result.nodes[&c1.id].box_.x - 0.0).abs() < 0.01);
                assert!((result.nodes[&c2.id].box_.x - expected_x2).abs() < 0.01);
            } else {
                let c1 = rect("c1", 0.0, 0.0, 100.0, 30.0);
                engine.add_node(&c1, Some(fid.clone()));
                engine.nodes.get_mut(&fid).unwrap().children = vec![c1.id.clone()];
                let result = run_layout(&mut engine, &[fid], None);
                assert!((result.nodes[&c1.id].box_.x - expected_x2).abs() < 0.01);
            }
        }
    }

    #[test]
    fn column_center_end_and_justify_alignments() {
        for (align, expected_y2) in [
            (Alignment::Center, 110.0),
            (Alignment::End, 220.0),
            (Alignment::Justify, 250.0),
        ] {
            let mut engine = LayoutEngine::new(100.0, 300.0);
            let mut frame = frame_col("frame", 0.0, 0.0, 100.0, 300.0, 10.0);
            frame.size_mode = (SizeMode::Hug, SizeMode::Fixed);
            frame.layout = Layout::Column {
                gap: 10.0,
                padding: Padding::default(),
                align,
            };
            let fid = frame.id.clone();
            engine.add_node(&frame, None);

            if align == Alignment::Justify {
                let c1 = rect("c1", 0.0, 0.0, 50.0, 50.0);
                let c2 = rect("c2", 0.0, 0.0, 50.0, 50.0);
                engine.add_node(&c1, Some(fid.clone()));
                engine.add_node(&c2, Some(fid.clone()));
                engine.nodes.get_mut(&fid).unwrap().children = vec![c1.id.clone(), c2.id.clone()];
                let result = run_layout(&mut engine, &[fid], None);
                assert!((result.nodes[&c1.id].box_.y - 0.0).abs() < 0.01);
                assert!((result.nodes[&c2.id].box_.y - expected_y2).abs() < 0.01);
            } else {
                let c1 = rect("c1", 0.0, 0.0, 50.0, 80.0);
                engine.add_node(&c1, Some(fid.clone()));
                engine.nodes.get_mut(&fid).unwrap().children = vec![c1.id.clone()];
                let result = run_layout(&mut engine, &[fid], None);
                assert!((result.nodes[&c1.id].box_.y - expected_y2).abs() < 0.01);
            }
        }
    }

    #[test]
    fn min_max_clamping_and_water_filling_distribute_remaining_fill() {
        let mut engine = LayoutEngine::new(400.0, 100.0);
        let mut frame = frame_row("frame", 0.0, 0.0, 400.0, 50.0, 0.0);
        frame.size_mode = (SizeMode::Fill, SizeMode::Hug);
        let fid = frame.id.clone();
        engine.add_node(&frame, None);

        let mut c1 = rect("c1", 0.0, 0.0, 50.0, 30.0);
        c1.size_mode = (SizeMode::Fill, SizeMode::Fixed);
        c1.max = (100.0, 10000.0);
        let mut c2 = rect("c2", 0.0, 0.0, 50.0, 30.0);
        c2.size_mode = (SizeMode::Fill, SizeMode::Fixed);

        engine.add_node(&c1, Some(fid.clone()));
        engine.add_node(&c2, Some(fid.clone()));
        engine.nodes.get_mut(&fid).unwrap().children = vec![c1.id.clone(), c2.id.clone()];

        let result = run_layout(&mut engine, &[fid], None);
        // c1 caps at max 100, so c2 expands to the remaining 300.
        assert!((result.nodes[&c1.id].box_.width - 100.0).abs() < 0.01);
        assert!((result.nodes[&c2.id].box_.width - 300.0).abs() < 0.01);
    }

    #[test]
    fn overflow_horizontal_vertical_both_and_none_relative_bounds() {
        let mut engine = LayoutEngine::new(300.0, 200.0);
        let mut root = frame_row("root", 0.0, 0.0, 100.0, 50.0, 0.0);
        root.size_mode = (SizeMode::Fixed, SizeMode::Fixed);
        let c1 = rect("c1", 0.0, 0.0, 80.0, 80.0);
        let c2 = rect("c2", 0.0, 0.0, 80.0, 30.0);
        root.children = vec![c1.id.clone(), c2.id.clone()];
        engine.add_node(&root, None);
        engine.add_node(&c1, Some(root.id.clone()));
        engine.add_node(&c2, Some(root.id.clone()));
        assert_eq!(
            run_layout(&mut engine, &[root.id.clone()], None).nodes[&root.id].overflow,
            Overflow::Both
        );

        // Offset Layout::None parent at x=100, y=50 with child cleanly inside must NOT overflow!
        let mut abs_engine = LayoutEngine::new(300.0, 200.0);
        let mut abs_parent = rect("abs", 100.0, 50.0, 80.0, 60.0);
        abs_parent.kind = NodeKind::Frame;
        let abs_child = rect("abs_child", 10.0, 10.0, 40.0, 30.0);
        abs_parent.children = vec![abs_child.id.clone()];
        abs_engine.add_node(&abs_parent, None);
        abs_engine.add_node(&abs_child, Some(abs_parent.id.clone()));
        assert_eq!(
            run_layout(&mut abs_engine, &[abs_parent.id.clone()], None).nodes[&abs_parent.id]
                .overflow,
            Overflow::None
        );
    }

    #[test]
    fn deterministic_at_multiple_widths_with_nested_padding() {
        let widths = [320.0, 390.0, 768.0, 1440.0];
        for &width in &widths {
            let mut engine = LayoutEngine::new(width, 600.0);
            let mut frame = frame_row("frame", 0.0, 0.0, width, 100.0, 16.0);
            frame.layout = Layout::Row {
                gap: 16.0,
                padding: Padding {
                    top: 8.0,
                    right: 16.0,
                    bottom: 8.0,
                    left: 16.0,
                },
                align: Alignment::Start,
            };
            frame.size_mode = (SizeMode::Fill, SizeMode::Hug);
            let fid = frame.id.clone();
            engine.add_node(&frame, None);

            for i in 1..=3 {
                let mut child = rect(&format!("c{}", i), 0.0, 0.0, 100.0, 50.0);
                child.size_mode = (SizeMode::Fill, SizeMode::Fixed);
                let cid = child.id.clone();
                engine.add_node(&child, Some(fid.clone()));
                engine.nodes.get_mut(&fid).unwrap().children.push(cid);
            }

            let result = run_layout(&mut engine, &[fid.clone()], None);
            let rf = result.nodes.get(&fid).unwrap();
            assert!((rf.box_.width - (width - 32.0)).abs() < 0.01);

            let expected_child_width = (width - 96.0) / 3.0;
            for i in 1..=3 {
                let cid = Id::parse(&format!("c{}", i)).unwrap();
                let rc = result.nodes.get(&cid).unwrap();
                assert!((rc.box_.width - expected_child_width).abs() < 0.01);
            }
        }
    }
}
