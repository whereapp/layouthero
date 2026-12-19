//! Deterministic semantic layout engine — N0-05 & M2-01/C2-01.
//!
//! Supports nested Row/Column/Wrap/Grid/None containers, padding/gap, Start/Center/End/Justify
//! alignment, Fixed/Fill/Hug sizing with min/max clamping (including water-filling among Fill
//! children), explicit overflow diagnostics (Horizontal/Vertical/Both), and true incremental
//! dirty-node recompute matching full recompute deterministically across 320/390/768/1440 widths.
//!
//! The wrap/grid subset is defined in [`flow`].

mod flow;

use lh_core::{Alignment, Geometry, Id, Layout, Node, NodeKind, SizeMode, TextBody};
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
    Stretch(f32),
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
            AxisConstraint::Exact(v) | AxisConstraint::Stretch(v) | AxisConstraint::AtMost(v) => v,
            AxisConstraint::Hug => 0.0,
        }
    }
    fn height_value(&self) -> f32 {
        match self.height {
            AxisConstraint::Exact(v) | AxisConstraint::Stretch(v) | AxisConstraint::AtMost(v) => v,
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
    pub text: Option<TextBody>,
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
    font_catalog: lh_text::FontCatalog,
    text_cache: lh_text::TextCache,
}

impl LayoutEngine {
    pub fn new(viewport_width: f32, viewport_height: f32) -> Self {
        Self {
            nodes: HashMap::new(),
            parent_of: HashMap::new(),
            width: viewport_width,
            height: viewport_height,
            font_catalog: lh_text::FontCatalog::new(),
            text_cache: lh_text::TextCache::default(),
        }
    }

    pub fn set_font_catalog(&mut self, catalog: lh_text::FontCatalog) {
        self.font_catalog = catalog;
    }

    #[must_use]
    pub fn text_cache_stats(&self) -> lh_text::TextCacheStats {
        self.text_cache.stats()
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
                text: node.text.clone(),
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
                text: node.text.clone(),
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
        self.measure_with(id, None)
    }

    /// `available_outer` is the border-box width already allocated to this node.
    /// Constrained measures are not cached, so a later indefinite pass cannot
    /// reuse a width-specific wrap or grid height.
    fn measure_with(&mut self, id: &Id, available_outer: Option<f32>) -> Measure {
        if available_outer.is_none()
            && let Some(m) = self.nodes.get(id).and_then(|n| n.measure)
        {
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
                let (_pt, pr, _pb, pl) = padding_of(&node.layout);
                let max_w = node.max.0.max(node.min.0);
                let definite_inner = match node.size_mode.0 {
                    SizeMode::Fixed => {
                        Some((clamp_f32(node.geometry.width, node.min.0, max_w) - pl - pr).max(0.0))
                    }
                    SizeMode::Fill => available_outer
                        .map(|outer| (clamp_f32(outer, node.min.0, max_w) - pl - pr).max(0.0)),
                    SizeMode::Hug => None,
                };
                let count = node.children.len();
                let mut child_widths = vec![0.0f32; count];
                let mut is_fill_w = vec![false; count];
                let mut fill_bounds = vec![(0.0f32, 0.0f32); count];
                let mut non_fill_sum = 0.0f32;
                let mut cw = 0.0;
                for (i, child_id) in node.children.iter().enumerate() {
                    if i > 0 {
                        cw += gap;
                    }
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let c_max_w = child.max.0.max(child.min.0);
                    match child.size_mode.0 {
                        SizeMode::Fixed => {
                            let w = clamp_f32(child.geometry.width, child.min.0, c_max_w);
                            child_widths[i] = w;
                            non_fill_sum += w;
                            cw += w;
                        }
                        SizeMode::Hug => {
                            let m = self.measure_node(child_id);
                            let w = clamp_f32(m.width, child.min.0, c_max_w);
                            child_widths[i] = w;
                            non_fill_sum += w;
                            cw += m.width;
                        }
                        SizeMode::Fill => {
                            is_fill_w[i] = true;
                            fill_bounds[i] = (child.min.0, c_max_w);
                            cw += clamp_f32(child.min.0, child.min.0, c_max_w);
                        }
                    }
                }
                if let Some(inner_w) = definite_inner {
                    let gap_total = gap * (count.saturating_sub(1) as f32);
                    distribute_fill(
                        (inner_w - non_fill_sum - gap_total).max(0.0),
                        &is_fill_w,
                        &fill_bounds,
                        &mut child_widths,
                    );
                }
                let mut ch = 0.0;
                for (i, child_id) in node.children.iter().enumerate() {
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let child_avail = match child.size_mode.0 {
                        SizeMode::Fill if definite_inner.is_some() => Some(child_widths[i]),
                        SizeMode::Fixed => Some(child_widths[i]),
                        _ => None,
                    };
                    let m = self.measure_with(child_id, child_avail);
                    ch = f32::max(ch, m.height);
                }
                (cw, ch)
            }
            Layout::Column { gap, .. } => {
                let (_pt, pr, _pb, pl) = padding_of(&node.layout);
                let max_w = node.max.0.max(node.min.0);
                let definite_inner = match node.size_mode.0 {
                    SizeMode::Fixed => {
                        Some((clamp_f32(node.geometry.width, node.min.0, max_w) - pl - pr).max(0.0))
                    }
                    SizeMode::Fill => available_outer
                        .map(|outer| (clamp_f32(outer, node.min.0, max_w) - pl - pr).max(0.0)),
                    SizeMode::Hug => None,
                };
                let mut cw = 0.0;
                let mut ch = 0.0;
                for (i, child_id) in node.children.iter().enumerate() {
                    if i > 0 {
                        ch += gap;
                    }
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    let child_avail = match child.size_mode.0 {
                        SizeMode::Fill => definite_inner,
                        SizeMode::Fixed => {
                            let c_max = child.max.0.max(child.min.0);
                            Some(clamp_f32(child.geometry.width, child.min.0, c_max))
                        }
                        SizeMode::Hug => None,
                    };
                    let m = self.measure_with(child_id, child_avail);
                    cw = f32::max(cw, m.width);
                    ch += m.height;
                }
                (cw, ch)
            }
            Layout::Wrap { gap, .. } => self.wrap_measure_content(&node, *gap, available_outer),
            Layout::Grid { .. } => self.grid_measure_content(&node, available_outer),
            Layout::None if node.kind == NodeKind::Text => {
                match self.measure_text_node_cached(&node, available_outer) {
                    Some(metrics) => (metrics.width, metrics.height),
                    None => (0.0, 0.0),
                }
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
        if available_outer.is_none() {
            self.set_measure(&node.id, m);
        }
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
        // Exact/Stretch carry the outer (border-box) allocation. Own padding is
        // subtracted only when deriving inner_w/inner_h below, never when sizing
        // a Fill box itself.
        let allocated_w = constraint.width_value();
        let allocated_h = constraint.height_value();

        let resolved_w = match constraint.width {
            AxisConstraint::Stretch(v) => clamp_f32(v, min_w, max_w),
            _ => match node.size_mode.0 {
                SizeMode::Fixed => clamp_f32(node.geometry.width, min_w, max_w),
                SizeMode::Hug => {
                    let m = self.measure_node(id);
                    clamp_f32(m.width, min_w, max_w)
                }
                SizeMode::Fill => clamp_f32(allocated_w, min_w, max_w),
            },
        };

        let mut resolved_h = match constraint.height {
            AxisConstraint::Stretch(v) => clamp_f32(v, min_h, max_h),
            _ => match node.size_mode.1 {
                SizeMode::Fixed => clamp_f32(node.geometry.height, min_h, max_h),
                SizeMode::Hug => {
                    let m = self.measure_with(id, Some(resolved_w));
                    clamp_f32(m.height, min_h, max_h)
                }
                SizeMode::Fill => clamp_f32(allocated_h, min_h, max_h),
            },
        };
        if node.size_mode.1 == SizeMode::Hug {
            let inner_for_stack = (resolved_w - pl - pr).max(0.0);
            let stacked = match &node.layout {
                Layout::Wrap { .. } => Some(self.wrap_flow(&node, inner_for_stack).content_h),
                Layout::Grid { .. } => Some(self.grid_flow(&node, inner_for_stack).content_h),
                _ => None,
            };
            if let Some(content_h) = stacked {
                resolved_h = clamp_f32(content_h + pt + pb, min_h, max_h);
            }
        }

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
                for (i, child_id) in node.children.iter().enumerate() {
                    let child = self.nodes.get(child_id).cloned().unwrap();
                    if child.size_mode.1 == SizeMode::Hug {
                        let c_max_h = child.max.1.max(child.min.1);
                        if matches!(child.layout, Layout::Wrap { .. } | Layout::Grid { .. }) {
                            let (ct, cr, cb, cl) = padding_of(&child.layout);
                            let inner = (child_widths[i] - cl - cr).max(0.0);
                            let content = match &child.layout {
                                Layout::Wrap { .. } => self.wrap_flow(&child, inner).content_h,
                                Layout::Grid { .. } => self.grid_flow(&child, inner).content_h,
                                _ => 0.0,
                            };
                            child_heights[i] = clamp_f32(content + ct + cb, child.min.1, c_max_h);
                        } else if child.size_mode.0 == SizeMode::Fill {
                            let mh = self.measure_with(child_id, Some(child_widths[i])).height;
                            child_heights[i] = clamp_f32(mh, child.min.1, c_max_h);
                        }
                    }
                }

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
                            width: child_axis_constraint(child.size_mode.0, cw, false),
                            height: child_axis_constraint(child.size_mode.1, ch, false),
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
                            let h = if matches!(
                                child.layout,
                                Layout::Wrap { .. } | Layout::Grid { .. }
                            ) {
                                let (ct, cr, cb, cl) = padding_of(&child.layout);
                                let inner = (child_widths[i] - cl - cr).max(0.0);
                                let content = match &child.layout {
                                    Layout::Wrap { .. } => self.wrap_flow(&child, inner).content_h,
                                    Layout::Grid { .. } => self.grid_flow(&child, inner).content_h,
                                    _ => 0.0,
                                };
                                clamp_f32(content + ct + cb, child.min.1, c_max_h)
                            } else {
                                let mh = self.measure_with(child_id, Some(child_widths[i])).height;
                                clamp_f32(mh, child.min.1, c_max_h)
                            };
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
                            width: child_axis_constraint(child.size_mode.0, cw, false),
                            height: child_axis_constraint(child.size_mode.1, ch, false),
                        },
                        must_visit,
                        affected,
                    );
                }
            }
            Layout::Wrap { .. } => {
                let plan = self.wrap_flow(&node, inner_w);
                self.place_flow(
                    &node,
                    box_.x,
                    box_.y,
                    pt,
                    pl,
                    &plan.slots,
                    must_visit,
                    affected,
                );
            }
            Layout::Grid { .. } => {
                let plan = self.grid_flow(&node, inner_w);
                self.place_flow(
                    &node,
                    box_.x,
                    box_.y,
                    pt,
                    pl,
                    &plan.slots,
                    must_visit,
                    affected,
                );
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

impl LayoutEngine {
    fn measure_text_node_cached(
        &mut self,
        node: &LayoutNode,
        available_outer: Option<f32>,
    ) -> Option<lh_text::ParagraphMetrics> {
        if node.kind != NodeKind::Text {
            return None;
        }
        let body = node.text.as_ref()?;
        let max_w = node.max.0.max(node.min.0);
        let wrap_width = match available_outer {
            Some(outer) => Some(clamp_f32(outer, node.min.0, max_w)),
            None => match node.size_mode.0 {
                SizeMode::Fixed => Some(clamp_f32(node.geometry.width, node.min.0, max_w)),
                _ => None,
            },
        }
        .unwrap_or(f32::INFINITY);
        self.text_cache
            .measure_paragraph(
                &self.font_catalog,
                &body.font_id,
                &body.characters,
                body.font_size,
                wrap_width,
                &lh_text::TextStyleOptions::default(),
            )
            .ok()
    }
}

/// Run layout with an externally owned [`lh_text::FontCatalog`] and persistent [`lh_text::TextCache`].
pub fn run_layout_cached(
    engine: &mut LayoutEngine,
    roots: &[Id],
    dirty: Option<&HashSet<Id>>,
    catalog: &lh_text::FontCatalog,
    cache: &mut lh_text::TextCache,
) -> LayoutResult {
    engine.font_catalog = catalog.clone();
    std::mem::swap(&mut engine.text_cache, cache);
    let result = run_layout(engine, roots, dirty);
    std::mem::swap(&mut engine.text_cache, cache);
    result
}

fn child_axis_constraint(mode: SizeMode, value: f32, force_stretch: bool) -> AxisConstraint {
    if force_stretch || mode == SizeMode::Fill {
        AxisConstraint::Stretch(value)
    } else {
        AxisConstraint::Exact(value)
    }
}

fn padding_of(layout: &Layout) -> (f32, f32, f32, f32) {
    match layout {
        Layout::Row { padding, .. }
        | Layout::Column { padding, .. }
        | Layout::Wrap { padding, .. }
        | Layout::Grid { padding, .. } => {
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
        Layout::Wrap { .. } | Layout::Grid { .. } => {
            let (pt, pr, pb, pl) = padding_of(&node.layout);
            if pl + pr > box_.width + 0.001 {
                horizontal = true;
            }
            if pt + pb > box_.height + 0.001 {
                vertical = true;
            }
            let inner_l = pl;
            let inner_t = pt;
            let inner_r = box_.width - pr;
            let inner_b = box_.height - pb;
            for child_id in &node.children {
                if let Some(child) = nodes.get(child_id)
                    && let Some(resolved) = child.resolved
                {
                    let rel_x = resolved.x - box_.x;
                    let rel_y = resolved.y - box_.y;
                    if rel_x < inner_l - 0.001 || rel_x + resolved.width > inner_r + 0.001 {
                        horizontal = true;
                    }
                    if rel_y < inner_t - 0.001 || rel_y + resolved.height > inner_b + 0.001 {
                        vertical = true;
                    }
                }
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
            assert!((rf.box_.width - width).abs() < 0.01);

            let expected_child_width = (width - 64.0) / 3.0;
            for i in 1..=3 {
                let cid = Id::parse(&format!("c{}", i)).unwrap();
                let rc = result.nodes.get(&cid).unwrap();
                assert!((rc.box_.width - expected_child_width).abs() < 0.01);
            }
        }
    }

    fn zero_pad() -> Padding {
        Padding::default()
    }

    #[test]
    fn wrap_grid_nested_minmax_four_widths_and_incremental() {
        let mut engine = LayoutEngine::new(200.0, 400.0);
        let mut col = rect("col", 0.0, 0.0, 200.0, 10.0);
        col.kind = NodeKind::Frame;
        col.layout = Layout::Column {
            gap: 0.0,
            padding: zero_pad(),
            align: Alignment::Start,
        };
        col.size_mode = (SizeMode::Fixed, SizeMode::Hug);
        col.max = (10_000.0, 10_000.0);
        let mut wrap = rect("wrap", 0.0, 0.0, 200.0, 10.0);
        wrap.kind = NodeKind::Frame;
        wrap.layout = Layout::Wrap {
            gap: 16.0,
            row_gap: 10.0,
            padding: zero_pad(),
            align: Alignment::Start,
        };
        wrap.size_mode = (SizeMode::Fill, SizeMode::Hug);
        wrap.max = (10_000.0, 10_000.0);
        let mut a = rect("a", 0.0, 0.0, 80.0, 20.0);
        a.min = (90.0, 0.0);
        let mut b = rect("b", 0.0, 0.0, 80.0, 20.0);
        b.max = (50.0, 10_000.0);
        let c = rect("c", 0.0, 0.0, 80.0, 20.0);
        let d = rect("d", 0.0, 0.0, 80.0, 20.0);
        col.children = vec![wrap.id.clone()];
        wrap.children = vec![a.id.clone(), b.id.clone(), c.id.clone(), d.id.clone()];
        engine.add_node(&col, None);
        engine.add_node(&wrap, Some(col.id.clone()));
        engine.add_node(&a, Some(wrap.id.clone()));
        engine.add_node(&b, Some(wrap.id.clone()));
        engine.add_node(&c, Some(wrap.id.clone()));
        engine.add_node(&d, Some(wrap.id.clone()));

        let result = run_layout(&mut engine, &[col.id.clone()], None);
        let col_box = result.nodes[&col.id].box_;
        let wrap_box = result.nodes[&wrap.id].box_;
        assert!((col_box.width - 200.0).abs() < 0.01);
        assert!((wrap_box.width - 200.0).abs() < 0.01);
        assert!(
            (wrap_box.height - 50.0).abs() < 0.01,
            "wrap h {}",
            wrap_box.height
        );
        assert!(
            (col_box.height - 50.0).abs() < 0.01,
            "col h {}",
            col_box.height
        );
        let ab = result.nodes[&a.id].box_;
        let bb = result.nodes[&b.id].box_;
        let cb = result.nodes[&c.id].box_;
        let db = result.nodes[&d.id].box_;
        assert!((ab.width - 90.0).abs() < 0.01);
        assert!((bb.width - 50.0).abs() < 0.01);
        assert!((bb.x - 106.0).abs() < 0.01);
        assert!((cb.y - 30.0).abs() < 0.01);
        assert!((db.x - 96.0).abs() < 0.01);
        assert_eq!(result.nodes[&wrap.id].overflow, Overflow::None);

        let mut grid_engine = LayoutEngine::new(300.0, 200.0);
        let mut row = rect("row", 0.0, 0.0, 300.0, 10.0);
        row.kind = NodeKind::Frame;
        row.layout = Layout::Row {
            gap: 0.0,
            padding: zero_pad(),
            align: Alignment::Start,
        };
        row.size_mode = (SizeMode::Fixed, SizeMode::Hug);
        row.max = (10_000.0, 10_000.0);
        let mut grid = rect("grid", 0.0, 0.0, 300.0, 10.0);
        grid.kind = NodeKind::Frame;
        grid.layout = Layout::Grid {
            columns: 2,
            gap: 10.0,
            row_gap: 4.0,
            padding: zero_pad(),
            align: Alignment::Start,
        };
        grid.size_mode = (SizeMode::Fill, SizeMode::Hug);
        grid.max = (10_000.0, 10_000.0);
        let mut g0 = rect("g0", 0.0, 0.0, 10.0, 20.0);
        g0.size_mode = (SizeMode::Fill, SizeMode::Fixed);
        g0.min = (20.0, 0.0);
        g0.max = (40.0, 10_000.0);
        let g1 = rect("g1", 0.0, 0.0, 30.0, 20.0);
        let mut g2 = rect("g2", 0.0, 0.0, 30.0, 25.0);
        g2.min = (0.0, 28.0);
        row.children = vec![grid.id.clone()];
        grid.children = vec![g0.id.clone(), g1.id.clone(), g2.id.clone()];
        grid_engine.add_node(&row, None);
        grid_engine.add_node(&grid, Some(row.id.clone()));
        grid_engine.add_node(&g0, Some(grid.id.clone()));
        grid_engine.add_node(&g1, Some(grid.id.clone()));
        grid_engine.add_node(&g2, Some(grid.id.clone()));
        let grid_result = run_layout(&mut grid_engine, &[row.id.clone()], None);
        assert!((grid_result.nodes[&g0.id].box_.width - 40.0).abs() < 0.01);
        assert!((grid_result.nodes[&g1.id].box_.x - 155.0).abs() < 0.01);
        assert!((grid_result.nodes[&g2.id].box_.y - 24.0).abs() < 0.01);
        assert!((grid_result.nodes[&g2.id].box_.height - 28.0).abs() < 0.01);
        assert!((grid_result.nodes[&grid.id].box_.height - 52.0).abs() < 0.01);
        assert!((grid_result.nodes[&row.id].box_.height - 52.0).abs() < 0.01);

        let widths = [320.0_f32, 390.0, 768.0, 1440.0];
        let mut line_counts = Vec::new();
        for &width in &widths {
            let mut responsive = LayoutEngine::new(width, 800.0);
            let mut root = rect("root", 0.0, 0.0, width, 10.0);
            root.kind = NodeKind::Frame;
            root.layout = Layout::Wrap {
                gap: 20.0,
                row_gap: 10.0,
                padding: zero_pad(),
                align: Alignment::Start,
            };
            root.size_mode = (SizeMode::Fill, SizeMode::Hug);
            root.max = (10_000.0, 10_000.0);
            let mut ids = Vec::new();
            for name in ["i0", "i1", "i2"] {
                let child = rect(name, 0.0, 0.0, 180.0, 20.0);
                ids.push(child.id.clone());
                responsive.add_node(&child, Some(root.id.clone()));
            }
            root.children = ids.clone();
            let outsider = rect("outsider", 0.0, 400.0, 10.0, 10.0);
            responsive.add_node(&root, None);
            responsive.add_node(&outsider, None);
            let full = run_layout(
                &mut responsive,
                &[root.id.clone(), outsider.id.clone()],
                None,
            );
            assert_eq!(full.affected_count, 5);
            let y0 = full.nodes[&ids[0]].box_.y;
            let y1 = full.nodes[&ids[1]].box_.y;
            let y2 = full.nodes[&ids[2]].box_.y;
            let lines = [y0, y1, y2]
                .into_iter()
                .map(|y| (y * 100.0).round() as i32)
                .collect::<std::collections::BTreeSet<_>>()
                .len();
            line_counts.push(lines);
            assert!((full.nodes[&root.id].box_.width - width).abs() < 0.01);

            let clean = run_layout(
                &mut responsive,
                &[root.id.clone(), outsider.id.clone()],
                Some(&HashSet::new()),
            );
            assert_eq!(clean.affected_count, 0);
            assert_eq!(clean.content_hash, full.content_hash);

            let mut edited = rect("i2", 0.0, 0.0, 180.0, 28.0);
            edited.id = ids[2].clone();
            responsive.update_node(&edited, Some(root.id.clone()));
            let mut dirty = HashSet::new();
            dirty.insert(ids[2].clone());
            let incremental = run_layout(
                &mut responsive,
                &[root.id.clone(), outsider.id.clone()],
                Some(&dirty),
            );
            let mut fresh = LayoutEngine::new(width, 800.0);
            let mut fresh_root = root.clone();
            fresh_root.children = ids.clone();
            fresh.add_node(&fresh_root, None);
            fresh.add_node(&rect("i0", 0.0, 0.0, 180.0, 20.0), Some(root.id.clone()));
            fresh.add_node(&rect("i1", 0.0, 0.0, 180.0, 20.0), Some(root.id.clone()));
            fresh.add_node(&edited, Some(root.id.clone()));
            fresh.add_node(&outsider, None);
            let fresh_full = run_layout(&mut fresh, &[root.id.clone(), outsider.id.clone()], None);
            assert_eq!(incremental.content_hash, fresh_full.content_hash);
            assert!(incremental.affected_count < fresh_full.affected_count);
            assert!(incremental.affected_count > 0);
        }
        assert_eq!(line_counts, vec![3, 2, 1, 1]);
    }

    #[test]
    fn nested_column_row_grid_wrap_propagates_widths_and_detects_overflow() {
        // 1. Column (Fill, Hug) -> Wrap (Fill, Hug) across 4 widths must expand Column height with zero overflow
        let widths = [320.0_f32, 390.0, 768.0, 1440.0];
        let mut col_heights = Vec::new();
        for &width in &widths {
            let mut engine = LayoutEngine::new(width, 900.0);
            let mut col = rect("col", 0.0, 0.0, width, 10.0);
            col.kind = NodeKind::Frame;
            col.layout = Layout::Column {
                gap: 0.0,
                padding: zero_pad(),
                align: Alignment::Start,
            };
            col.size_mode = (SizeMode::Fill, SizeMode::Hug);
            col.max = (10_000.0, 10_000.0);

            let mut wrap = rect("wrap", 0.0, 0.0, 100.0, 10.0);
            wrap.kind = NodeKind::Frame;
            wrap.layout = Layout::Wrap {
                gap: 20.0,
                row_gap: 10.0,
                padding: zero_pad(),
                align: Alignment::Start,
            };
            wrap.size_mode = (SizeMode::Fill, SizeMode::Hug);
            wrap.max = (10_000.0, 10_000.0);

            let mut children = Vec::new();
            for name in ["a", "b", "c"] {
                let c = rect(name, 0.0, 0.0, 180.0, 20.0);
                children.push(c.id.clone());
                engine.add_node(&c, Some(wrap.id.clone()));
            }
            wrap.children = children;
            col.children = vec![wrap.id.clone()];
            engine.add_node(&col, None);
            engine.add_node(&wrap, Some(col.id.clone()));

            let res = run_layout(&mut engine, &[col.id.clone()], None);
            let col_box = res.nodes[&col.id].box_;
            let wrap_box = res.nodes[&wrap.id].box_;
            assert!(
                (col_box.height - wrap_box.height).abs() < 0.01,
                "width {width}: col height {} != wrap height {}",
                col_box.height,
                wrap_box.height
            );
            assert_eq!(res.nodes[&col.id].overflow, Overflow::None);
            assert_eq!(res.nodes[&wrap.id].overflow, Overflow::None);
            col_heights.push(col_box.height.round() as i32);
        }
        // 320: 3 lines (20+10+20+10+20=80), 390: 2 lines (20+10+20=50), 768 & 1440: 1 line (20)
        assert_eq!(col_heights, vec![80, 50, 20, 20]);

        // 2. Wrap line with Fixed height + two Fill height items with different min_h must stretch both Fill items
        let mut engine = LayoutEngine::new(300.0, 200.0);
        let mut wrap = rect("w", 0.0, 0.0, 300.0, 10.0);
        wrap.kind = NodeKind::Frame;
        wrap.layout = Layout::Wrap {
            gap: 8.0,
            row_gap: 8.0,
            padding: zero_pad(),
            align: Alignment::Start,
        };
        wrap.size_mode = (SizeMode::Fixed, SizeMode::Hug);
        wrap.max = (10_000.0, 10_000.0);
        let fixed_item = rect("f", 0.0, 0.0, 60.0, 20.0);
        let mut fill_small = rect("fs", 0.0, 0.0, 60.0, 10.0);
        fill_small.size_mode = (SizeMode::Fixed, SizeMode::Fill);
        fill_small.min = (0.0, 10.0);
        let mut fill_tall = rect("ft", 0.0, 0.0, 60.0, 10.0);
        fill_tall.size_mode = (SizeMode::Fixed, SizeMode::Fill);
        fill_tall.min = (0.0, 50.0);
        wrap.children = vec![
            fixed_item.id.clone(),
            fill_small.id.clone(),
            fill_tall.id.clone(),
        ];
        engine.add_node(&wrap, None);
        engine.add_node(&fixed_item, Some(wrap.id.clone()));
        engine.add_node(&fill_small, Some(wrap.id.clone()));
        engine.add_node(&fill_tall, Some(wrap.id.clone()));
        let res = run_layout(&mut engine, &[wrap.id.clone()], None);
        assert!((res.nodes[&fill_small.id].box_.height - 50.0).abs() < 0.01);
        assert!((res.nodes[&fill_tall.id].box_.height - 50.0).abs() < 0.01);
        assert!((res.nodes[&wrap.id].box_.height - 50.0).abs() < 0.01);

        // 3. Grid -> Column card (Fill, Hug) -> Wrap tags (Fill, Hug)
        let mut g_engine = LayoutEngine::new(220.0, 400.0);
        let mut grid = rect("grid", 0.0, 0.0, 220.0, 60.0);
        grid.kind = NodeKind::Frame;
        grid.layout = Layout::Grid {
            columns: 2,
            gap: 20.0,
            row_gap: 10.0,
            padding: zero_pad(),
            align: Alignment::Justify,
        };
        grid.size_mode = (SizeMode::Fixed, SizeMode::Fixed);
        // Track width = (220 - 20) / 2 = 100
        let mut card = rect("card", 0.0, 0.0, 100.0, 20.0);
        card.kind = NodeKind::Frame;
        card.layout = Layout::Column {
            gap: 0.0,
            padding: zero_pad(),
            align: Alignment::Start,
        };
        card.size_mode = (SizeMode::Fill, SizeMode::Hug);
        card.max = (10_000.0, 10_000.0);
        let mut tags = rect("tags", 0.0, 0.0, 100.0, 20.0);
        tags.kind = NodeKind::Frame;
        tags.layout = Layout::Wrap {
            gap: 10.0,
            row_gap: 6.0,
            padding: zero_pad(),
            align: Alignment::Start,
        };
        tags.size_mode = (SizeMode::Fill, SizeMode::Hug);
        tags.max = (10_000.0, 10_000.0);
        let t1 = rect("t1", 0.0, 0.0, 60.0, 16.0);
        let t2 = rect("t2", 0.0, 0.0, 60.0, 16.0);
        let tall = rect("tall", 0.0, 0.0, 80.0, 80.0);
        tags.children = vec![t1.id.clone(), t2.id.clone()];
        card.children = vec![tags.id.clone()];
        grid.children = vec![card.id.clone(), tall.id.clone()];
        g_engine.add_node(&grid, None);
        g_engine.add_node(&card, Some(grid.id.clone()));
        g_engine.add_node(&tags, Some(card.id.clone()));
        g_engine.add_node(&t1, Some(tags.id.clone()));
        g_engine.add_node(&t2, Some(tags.id.clone()));
        g_engine.add_node(&tall, Some(grid.id.clone()));
        let g_res = run_layout(&mut g_engine, &[grid.id.clone()], None);
        // Tags wrap into 2 lines at track=100: 16 + 6 + 16 = 38
        assert!((g_res.nodes[&tags.id].box_.height - 38.0).abs() < 0.01);
        assert!((g_res.nodes[&card.id].box_.height - 38.0).abs() < 0.01);
        // `tall` is 80px tall inside 60px fixed grid -> Vertical overflow only
        assert_eq!(g_res.nodes[&grid.id].overflow, Overflow::Vertical);

        // With Alignment::Start, fixed 140px child in col 1 (x=120..260 > 220) triggers Overflow::Both
        grid.layout = Layout::Grid {
            columns: 2,
            gap: 20.0,
            row_gap: 10.0,
            padding: zero_pad(),
            align: Alignment::Start,
        };
        g_engine.update_node(&grid, None);
        let wide_tall = rect("tall", 0.0, 0.0, 140.0, 80.0);
        g_engine.update_node(&wide_tall, Some(grid.id.clone()));
        let mut dirty = HashSet::new();
        dirty.insert(grid.id.clone());
        dirty.insert(wide_tall.id.clone());
        let g_both = run_layout(&mut g_engine, &[grid.id.clone()], Some(&dirty));
        assert_eq!(g_both.nodes[&grid.id].overflow, Overflow::Both);
    }

    #[test]
    fn nested_fill_uses_each_parent_inner_width_once_and_survives_axis_undo() {
        for (viewport_width, expected_middle, expected_inner) in
            [(320.0, 288.0, 264.0), (390.0, 358.0, 334.0)]
        {
            let mut engine = LayoutEngine::new(viewport_width, 500.0);
            let mut root = frame_col("pf01_root", 0.0, 0.0, viewport_width, 100.0, 0.0);
            root.size_mode = (SizeMode::Fill, SizeMode::Hug);
            root.layout = Layout::Column {
                gap: 0.0,
                padding: Padding {
                    top: 0.0,
                    right: 16.0,
                    bottom: 0.0,
                    left: 16.0,
                },
                align: Alignment::Start,
            };

            let mut middle = frame_col("pf01_middle", 0.0, 0.0, 100.0, 40.0, 0.0);
            middle.layout = Layout::Column {
                gap: 0.0,
                padding: Padding {
                    top: 0.0,
                    right: 12.0,
                    bottom: 0.0,
                    left: 12.0,
                },
                align: Alignment::Start,
            };
            middle.size_mode = (SizeMode::Fill, SizeMode::Hug);

            let mut leaf = rect("pf01_leaf", 0.0, 0.0, 10.0, 20.0);
            leaf.size_mode = (SizeMode::Fill, SizeMode::Fixed);
            root.children = vec![middle.id.clone()];
            middle.children = vec![leaf.id.clone()];
            engine.add_node(&root, None);
            engine.add_node(&middle, Some(root.id.clone()));
            engine.add_node(&leaf, Some(middle.id.clone()));

            let first = run_layout(&mut engine, &[root.id.clone()], None);
            assert!((first.nodes[&middle.id].box_.width - expected_middle).abs() < 0.01);
            assert!((first.nodes[&leaf.id].box_.width - expected_inner).abs() < 0.01);

            // Change the middle axis, recompute, then restore the original layout as an undo.
            let mut changed_axis = middle.clone();
            changed_axis.layout = Layout::Row {
                gap: 0.0,
                padding: match &middle.layout {
                    Layout::Column { padding, .. } => *padding,
                    _ => unreachable!(),
                },
                align: Alignment::Start,
            };
            engine.update_node(&changed_axis, Some(root.id.clone()));
            let changed = run_layout(&mut engine, &[root.id.clone()], None);
            assert!((changed.nodes[&middle.id].box_.width - expected_middle).abs() < 0.01);
            assert!((changed.nodes[&leaf.id].box_.width - expected_inner).abs() < 0.01);

            engine.update_node(&middle, Some(root.id.clone()));
            let restored = run_layout(&mut engine, &[root.id.clone()], None);
            assert!((restored.nodes[&middle.id].box_.width - expected_middle).abs() < 0.01);
            assert!((restored.nodes[&leaf.id].box_.width - expected_inner).abs() < 0.01);
            assert_eq!(restored.content_hash, first.content_hash);
        }
    }

    fn pf01_layout_variant(kind: usize, padding: f32) -> Layout {
        let pad = Padding {
            top: padding,
            right: padding,
            bottom: padding,
            left: padding,
        };
        match kind {
            0 => Layout::Row {
                gap: 0.0,
                padding: pad,
                align: Alignment::Start,
            },
            1 => Layout::Column {
                gap: 0.0,
                padding: pad,
                align: Alignment::Start,
            },
            2 => Layout::Wrap {
                gap: 0.0,
                row_gap: 0.0,
                padding: pad,
                align: Alignment::Start,
            },
            _ => Layout::Grid {
                columns: 1,
                gap: 0.0,
                row_gap: 0.0,
                padding: pad,
                align: Alignment::Start,
            },
        }
    }

    #[test]
    fn pf01_nested_fill_padding_is_subtracted_once_across_row_column_wrap_grid() {
        for (viewport_width, expected_child, expected_grandchild) in
            [(320.0, 288.0, 264.0), (390.0, 358.0, 334.0)]
        {
            let mut baseline_hash = None;
            for root_kind in 0..4 {
                for child_kind in 0..4 {
                    let mut root = rect("root", 0.0, 0.0, viewport_width, 0.0);
                    root.kind = NodeKind::Frame;
                    root.layout = pf01_layout_variant(root_kind, 16.0);
                    root.size_mode = (SizeMode::Fill, SizeMode::Hug);

                    let mut child = rect("fill-child", 0.0, 0.0, 0.0, 0.0);
                    child.kind = NodeKind::Frame;
                    child.layout = pf01_layout_variant(child_kind, 12.0);
                    child.size_mode = (SizeMode::Fill, SizeMode::Hug);

                    let mut grandchild = rect("grandchild", 0.0, 0.0, 0.0, 20.0);
                    grandchild.size_mode = (SizeMode::Fill, SizeMode::Fixed);

                    root.children = vec![child.id.clone()];
                    child.children = vec![grandchild.id.clone()];

                    let mut engine = LayoutEngine::new(viewport_width, 400.0);
                    engine.add_node(&root, None);
                    engine.add_node(&child, Some(root.id.clone()));
                    engine.add_node(&grandchild, Some(child.id.clone()));
                    let result = run_layout(&mut engine, &[root.id.clone()], None);

                    let root_box = result.nodes[&root.id].box_;
                    let child_box = result.nodes[&child.id].box_;
                    let grandchild_box = result.nodes[&grandchild.id].box_;
                    assert!((root_box.width - viewport_width).abs() < 0.01);
                    assert!((root_box.height - 76.0).abs() < 0.01);
                    assert!((child_box.x - 16.0).abs() < 0.01);
                    assert!((child_box.y - 16.0).abs() < 0.01);
                    assert!((child_box.width - expected_child).abs() < 0.01);
                    assert!((child_box.height - 44.0).abs() < 0.01);
                    assert!((grandchild_box.x - 28.0).abs() < 0.01);
                    assert!((grandchild_box.y - 28.0).abs() < 0.01);
                    assert!((grandchild_box.width - expected_grandchild).abs() < 0.01);
                    assert!((grandchild_box.height - 20.0).abs() < 0.01);
                    assert_eq!(result.nodes[&root.id].overflow, Overflow::None);
                    assert_eq!(result.nodes[&child.id].overflow, Overflow::None);
                    assert_eq!(result.nodes[&grandchild.id].overflow, Overflow::None);
                    match baseline_hash {
                        Some(hash) => assert_eq!(result.content_hash, hash),
                        None => baseline_hash = Some(result.content_hash),
                    }
                }
            }
        }
    }

    #[test]
    fn pf01_nested_fill_height_subtracts_padding_once_on_row_and_column() {
        for (viewport_height, expected_child_h, expected_grandchild_h) in
            [(400.0, 368.0, 344.0), (600.0, 568.0, 544.0)]
        {
            for root_is_row in [true, false] {
                let mut root = rect("root", 0.0, 0.0, 320.0, viewport_height);
                root.kind = NodeKind::Frame;
                root.layout = if root_is_row {
                    pf01_layout_variant(0, 16.0)
                } else {
                    pf01_layout_variant(1, 16.0)
                };
                root.size_mode = (SizeMode::Fill, SizeMode::Fill);

                let mut child = rect("fill-child", 0.0, 0.0, 0.0, 0.0);
                child.kind = NodeKind::Frame;
                child.layout = if root_is_row {
                    pf01_layout_variant(1, 12.0)
                } else {
                    pf01_layout_variant(0, 12.0)
                };
                child.size_mode = (SizeMode::Fill, SizeMode::Fill);

                let mut grandchild = rect("grandchild", 0.0, 0.0, 0.0, 0.0);
                grandchild.size_mode = (SizeMode::Fill, SizeMode::Fill);
                root.children = vec![child.id.clone()];
                child.children = vec![grandchild.id.clone()];

                let mut engine = LayoutEngine::new(320.0, viewport_height);
                engine.add_node(&root, None);
                engine.add_node(&child, Some(root.id.clone()));
                engine.add_node(&grandchild, Some(child.id.clone()));
                let result = run_layout(&mut engine, &[root.id.clone()], None);

                assert!((result.nodes[&child.id].box_.width - 288.0).abs() < 0.01);
                assert!((result.nodes[&child.id].box_.height - expected_child_h).abs() < 0.01);
                assert!((result.nodes[&grandchild.id].box_.width - 264.0).abs() < 0.01);
                assert!(
                    (result.nodes[&grandchild.id].box_.height - expected_grandchild_h).abs() < 0.01
                );
            }
        }
    }

    #[test]
    fn pf01_preserves_min_max_fixed_hug_and_justify() {
        for (label, min_w, max_w, expected_child, expected_grandchild) in [
            ("min", 300.0, 10_000.0, 300.0, 276.0),
            ("max", 0.0, 200.0, 200.0, 176.0),
        ] {
            let mut root = rect("root", 0.0, 0.0, 320.0, 0.0);
            root.kind = NodeKind::Frame;
            root.layout = pf01_layout_variant(0, 16.0);
            root.size_mode = (SizeMode::Fill, SizeMode::Hug);

            let mut child = rect("child", 0.0, 0.0, 0.0, 0.0);
            child.kind = NodeKind::Frame;
            child.layout = pf01_layout_variant(0, 12.0);
            child.size_mode = (SizeMode::Fill, SizeMode::Hug);
            child.min = (min_w, 0.0);
            child.max = (max_w, 10_000.0);

            let mut grandchild = rect("grandchild", 0.0, 0.0, 0.0, 20.0);
            grandchild.size_mode = (SizeMode::Fill, SizeMode::Fixed);

            root.children = vec![child.id.clone()];
            child.children = vec![grandchild.id.clone()];
            let mut engine = LayoutEngine::new(320.0, 400.0);
            engine.add_node(&root, None);
            engine.add_node(&child, Some(root.id.clone()));
            engine.add_node(&grandchild, Some(child.id.clone()));
            let result = run_layout(&mut engine, &[root.id.clone()], None);
            assert!(
                (result.nodes[&child.id].box_.width - expected_child).abs() < 0.01,
                "{label} child: got {}",
                result.nodes[&child.id].box_.width
            );
            assert!(
                (result.nodes[&grandchild.id].box_.width - expected_grandchild).abs() < 0.01,
                "{label} grandchild: got {}",
                result.nodes[&grandchild.id].box_.width
            );
        }

        let mut root = rect("root", 0.0, 0.0, 320.0, 0.0);
        root.kind = NodeKind::Frame;
        root.layout = pf01_layout_variant(0, 16.0);
        root.size_mode = (SizeMode::Fill, SizeMode::Hug);
        let fixed = rect("fixed", 0.0, 0.0, 100.0, 20.0);
        let mut hug = rect("hug", 0.0, 0.0, 0.0, 0.0);
        hug.kind = NodeKind::Frame;
        hug.layout = pf01_layout_variant(0, 12.0);
        hug.size_mode = (SizeMode::Hug, SizeMode::Hug);
        let fixed_inner = rect("hug-inner", 0.0, 0.0, 120.0, 20.0);
        hug.children = vec![fixed_inner.id.clone()];
        root.children = vec![fixed.id.clone(), hug.id.clone()];
        let mut engine = LayoutEngine::new(320.0, 400.0);
        engine.add_node(&root, None);
        engine.add_node(&fixed, Some(root.id.clone()));
        engine.add_node(&hug, Some(root.id.clone()));
        engine.add_node(&fixed_inner, Some(hug.id.clone()));
        let result = run_layout(&mut engine, &[root.id.clone()], None);
        assert!((result.nodes[&fixed.id].box_.width - 100.0).abs() < 0.01);
        assert!((result.nodes[&hug.id].box_.width - 144.0).abs() < 0.01);

        let mut justify_root = rect("justify-root", 0.0, 0.0, 320.0, 0.0);
        justify_root.kind = NodeKind::Frame;
        justify_root.layout = Layout::Row {
            gap: 0.0,
            padding: Padding {
                top: 16.0,
                right: 16.0,
                bottom: 16.0,
                left: 16.0,
            },
            align: Alignment::Justify,
        };
        justify_root.size_mode = (SizeMode::Fill, SizeMode::Hug);
        let left = rect("left", 0.0, 0.0, 40.0, 20.0);
        let right = rect("right", 0.0, 0.0, 60.0, 20.0);
        justify_root.children = vec![left.id.clone(), right.id.clone()];
        let mut engine = LayoutEngine::new(320.0, 400.0);
        engine.add_node(&justify_root, None);
        engine.add_node(&left, Some(justify_root.id.clone()));
        engine.add_node(&right, Some(justify_root.id.clone()));
        let justified = run_layout(&mut engine, &[justify_root.id.clone()], None);
        assert!((justified.nodes[&left.id].box_.x - 16.0).abs() < 0.01);
        assert!((justified.nodes[&right.id].box_.x - 244.0).abs() < 0.01);
        assert!((justified.nodes[&right.id].box_.width - 60.0).abs() < 0.01);
    }

    #[test]
    fn fill_containers_with_nonzero_padding_in_column_row_wrap_grid_subtract_padding_once() {
        // 1. Column (Fixed 320, Hug) -> Wrap (Fill, Hug, padding 8/12/8/12) -> two 140px items (gap 16)
        // Outer width = 320, inner width = 296 (NOT 272!). 140+16+140 = 296 fits on 1 line!
        let mut engine = LayoutEngine::new(400.0, 600.0);
        let mut col = frame_col("col", 0.0, 0.0, 320.0, 10.0, 10.0);
        col.size_mode = (SizeMode::Fixed, SizeMode::Hug);

        let mut wrap = rect("wrap", 0.0, 0.0, 100.0, 10.0);
        wrap.kind = NodeKind::Frame;
        wrap.layout = Layout::Wrap {
            gap: 16.0,
            row_gap: 8.0,
            padding: Padding {
                top: 8.0,
                right: 12.0,
                bottom: 8.0,
                left: 12.0,
            },
            align: Alignment::Start,
        };
        wrap.size_mode = (SizeMode::Fill, SizeMode::Hug);
        let w_a = rect("wa", 0.0, 0.0, 140.0, 20.0);
        let w_b = rect("wb", 0.0, 0.0, 140.0, 20.0);
        wrap.children = vec![w_a.id.clone(), w_b.id.clone()];

        // Sibling below wrap to verify no height mismatch or overlap
        let after = rect("after", 0.0, 0.0, 100.0, 24.0);
        col.children = vec![wrap.id.clone(), after.id.clone()];

        for (n, p) in [
            (&col, None),
            (&wrap, Some(col.id.clone())),
            (&w_a, Some(wrap.id.clone())),
            (&w_b, Some(wrap.id.clone())),
            (&after, Some(col.id.clone())),
        ] {
            engine.add_node(n, p);
        }
        let res = run_layout(&mut engine, &[col.id.clone()], None);
        assert!((res.nodes[&wrap.id].box_.width - 320.0).abs() < 0.01);
        assert!((res.nodes[&wrap.id].box_.height - 36.0).abs() < 0.01); // 8 + 20 + 8 = 36 (1 line!)
        assert!((res.nodes[&w_a.id].box_.x - 12.0).abs() < 0.01);
        assert!((res.nodes[&w_b.id].box_.x - 168.0).abs() < 0.01); // 12 + 140 + 16 = 168
        assert!((res.nodes[&w_b.id].box_.y - 8.0).abs() < 0.01);
        assert!((res.nodes[&after.id].box_.y - 46.0).abs() < 0.01); // 36 + 10 = 46
        assert!((res.nodes[&col.id].box_.height - 70.0).abs() < 0.01); // 36 + 10 + 24 = 70
        assert_eq!(res.nodes[&wrap.id].overflow, Overflow::None);
        assert_eq!(res.nodes[&col.id].overflow, Overflow::None);

        // 2. Row (Fixed 360, Fixed 120, padding 10) -> Fixed 80 sibling + Grid (Fill, Fill, padding 12/16)
        // Row inner = 340 x 100; gap = 20 -> Grid allocated outer = 240 x 100.
        // Grid inner = (240 - 32) x (100 - 24) = 208 x 76. Track (2 cols, gap 8) = (208 - 8)/2 = 100.
        let mut r_engine = LayoutEngine::new(400.0, 300.0);
        let mut row = frame_row("row", 0.0, 0.0, 360.0, 120.0, 20.0);
        row.size_mode = (SizeMode::Fixed, SizeMode::Fixed);
        row.layout = Layout::Row {
            gap: 20.0,
            padding: Padding {
                top: 10.0,
                right: 10.0,
                bottom: 10.0,
                left: 10.0,
            },
            align: Alignment::Start,
        };
        let fixed_sib = rect("sib", 0.0, 0.0, 80.0, 40.0);
        let mut grid = rect("grid", 0.0, 0.0, 100.0, 40.0);
        grid.kind = NodeKind::Frame;
        grid.layout = Layout::Grid {
            columns: 2,
            gap: 8.0,
            row_gap: 6.0,
            padding: Padding {
                top: 12.0,
                right: 16.0,
                bottom: 12.0,
                left: 16.0,
            },
            align: Alignment::Justify,
        };
        grid.size_mode = (SizeMode::Fill, SizeMode::Fill);
        let mut g_fill = rect("g_fill", 0.0, 0.0, 20.0, 20.0);
        g_fill.size_mode = (SizeMode::Fill, SizeMode::Fixed);
        let mut g_col = frame_col("g_col", 0.0, 0.0, 20.0, 20.0, 4.0);
        g_col.layout = Layout::Column {
            gap: 4.0,
            padding: Padding {
                top: 6.0,
                right: 10.0,
                bottom: 6.0,
                left: 10.0,
            },
            align: Alignment::Start,
        };
        g_col.size_mode = (SizeMode::Fill, SizeMode::Hug);
        let mut g_col_inner = rect("g_col_inner", 0.0, 0.0, 10.0, 14.0);
        g_col_inner.size_mode = (SizeMode::Fill, SizeMode::Fixed);
        g_col.children = vec![g_col_inner.id.clone()];
        grid.children = vec![g_fill.id.clone(), g_col.id.clone()];
        row.children = vec![fixed_sib.id.clone(), grid.id.clone()];

        for (n, p) in [
            (&row, None),
            (&fixed_sib, Some(row.id.clone())),
            (&grid, Some(row.id.clone())),
            (&g_fill, Some(grid.id.clone())),
            (&g_col, Some(grid.id.clone())),
            (&g_col_inner, Some(g_col.id.clone())),
        ] {
            r_engine.add_node(n, p);
        }
        let r_res = run_layout(&mut r_engine, &[row.id.clone()], None);
        assert!((r_res.nodes[&grid.id].box_.x - 110.0).abs() < 0.01); // 10 + 80 + 20
        assert!((r_res.nodes[&grid.id].box_.width - 240.0).abs() < 0.01);
        assert!((r_res.nodes[&grid.id].box_.height - 100.0).abs() < 0.01);
        assert!((r_res.nodes[&g_fill.id].box_.width - 100.0).abs() < 0.01);
        assert!((r_res.nodes[&g_col.id].box_.width - 100.0).abs() < 0.01);
        assert!((r_res.nodes[&g_col_inner.id].box_.width - 80.0).abs() < 0.01); // 100 - 20 = 80
        assert_eq!(r_res.nodes[&row.id].overflow, Overflow::None);
        assert_eq!(r_res.nodes[&grid.id].overflow, Overflow::None);

        // 3. Equivalent Row/Column child paths: Column -> Row (Fill, Hug, pad 16) -> Wrap (Fill, Hug, pad 8)
        // Parent 320 -> Row 320 (inner 288) -> Wrap 288 (inner 272). Two 130px items (gap 12 -> 272) fit on 1 line!
        let mut eq_engine = LayoutEngine::new(400.0, 400.0);
        let mut outer_col = frame_col("outer_col", 0.0, 0.0, 320.0, 10.0, 0.0);
        outer_col.size_mode = (SizeMode::Fixed, SizeMode::Hug);
        let mut inner_row = frame_row("inner_row", 0.0, 0.0, 100.0, 10.0, 0.0);
        inner_row.layout = Layout::Row {
            gap: 0.0,
            padding: Padding {
                top: 4.0,
                right: 16.0,
                bottom: 4.0,
                left: 16.0,
            },
            align: Alignment::Start,
        };
        inner_row.size_mode = (SizeMode::Fill, SizeMode::Hug);
        let mut nested_wrap = rect("nested_wrap", 0.0, 0.0, 100.0, 10.0);
        nested_wrap.kind = NodeKind::Frame;
        nested_wrap.layout = Layout::Wrap {
            gap: 12.0,
            row_gap: 6.0,
            padding: Padding {
                top: 4.0,
                right: 8.0,
                bottom: 4.0,
                left: 8.0,
            },
            align: Alignment::Start,
        };
        nested_wrap.size_mode = (SizeMode::Fill, SizeMode::Hug);
        let nw1 = rect("nw1", 0.0, 0.0, 130.0, 20.0);
        let nw2 = rect("nw2", 0.0, 0.0, 130.0, 20.0);
        nested_wrap.children = vec![nw1.id.clone(), nw2.id.clone()];
        inner_row.children = vec![nested_wrap.id.clone()];
        outer_col.children = vec![inner_row.id.clone()];
        for (n, p) in [
            (&outer_col, None),
            (&inner_row, Some(outer_col.id.clone())),
            (&nested_wrap, Some(inner_row.id.clone())),
            (&nw1, Some(nested_wrap.id.clone())),
            (&nw2, Some(nested_wrap.id.clone())),
        ] {
            eq_engine.add_node(n, p);
        }
        let eq_res = run_layout(&mut eq_engine, &[outer_col.id.clone()], None);
        assert!((eq_res.nodes[&inner_row.id].box_.width - 320.0).abs() < 0.01);
        assert!((eq_res.nodes[&nested_wrap.id].box_.width - 288.0).abs() < 0.01);
        assert!((eq_res.nodes[&nested_wrap.id].box_.height - 28.0).abs() < 0.01); // 1 line: 4 + 20 + 4 = 28
        assert!((eq_res.nodes[&inner_row.id].box_.height - 36.0).abs() < 0.01); // 28 + 8 = 36
        assert!((eq_res.nodes[&outer_col.id].box_.height - 36.0).abs() < 0.01);
        // tok-gap resolves to 20px: at 320 (3 lines = 80), at 390 (180+20+180=380 <= 390 -> 2 lines = 50), at 768 & 1440 (1 line = 20)
        assert!((eq_res.nodes[&nw2.id].box_.x - 166.0).abs() < 0.01); // 16 + 8 + 130 + 12 = 166
        assert_eq!(eq_res.nodes[&nested_wrap.id].overflow, Overflow::None);
    }

    #[test]
    fn pf09_layout_reuses_text_cache_across_runs() {
        let catalog = lh_text::FontCatalog::new();
        let mut cache = lh_text::TextCache::new(64);
        let text_node = Node {
            id: Id::parse("txt-cached").unwrap(),
            kind: NodeKind::Text,
            name: "Cached".to_string(),
            parent_id: None,
            children: vec![],
            visible: true,
            locked: false,
            geometry: Geometry {
                x: 0.0,
                y: 0.0,
                width: 220.0,
                height: 20.0,
                rotation: 0.0,
            },
            layout: Layout::None,
            size_mode: (SizeMode::Hug, SizeMode::Hug),
            min: (0.0, 0.0),
            max: (10000.0, 10000.0),
            paint: lh_core::Paint::Solid {
                r: 0,
                g: 0,
                b: 0,
                a: 255,
            },
            asset_ref: None,
            component_ref: None,
            overrides: BTreeMap::new(),
            semantic_role: None,
            text: Some(TextBody {
                characters: "Przedmioty, które zmieniają przestrzeń".to_string(),
                font_size: 24.0,
                font_id: lh_text::PINNED_FONT_ID.to_string(),
            }),
            token_bindings: None,
            variant: None,
        };
        let mut engine1 = LayoutEngine::new(390.0, 400.0);
        engine1.add_node(&text_node, None);
        let res1 = run_layout_cached(
            &mut engine1,
            &[text_node.id.clone()],
            None,
            &catalog,
            &mut cache,
        );
        let mut engine2 = LayoutEngine::new(390.0, 400.0);
        engine2.add_node(&text_node, None);
        let res2 = run_layout_cached(
            &mut engine2,
            &[text_node.id.clone()],
            None,
            &catalog,
            &mut cache,
        );
        assert_eq!(res1.content_hash, res2.content_hash);
        assert!(cache.stats().measure_hits >= 1);
    }
}
