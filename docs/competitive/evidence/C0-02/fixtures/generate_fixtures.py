#!/usr/bin/env python3
"""
Synthetic fixture generator for C0-02 frozen oracle.
Generates canonical v1 document JSON for each brief's required states.
"""

import json
import hashlib
import os
from pathlib import Path

# Font Inter Regular OFL v4.0 - pinned from official source
# Source: https://github.com/rsms/inter/releases/download/v4.0/Inter-4.0.zip
# File: extras/ttf/Inter-Regular.ttf
# License: SIL Open Font License 1.1 (OFL)
# SHA-256: 64f8be6e55c37e32ef03da99714bf3aa58b8f2099bfe4f759a7578e3b8291123
INTER_FONT_SHA256 = "64f8be6e55c37e32ef03da99714bf3aa58b8f2099bfe4f759a7578e3b8291123"

# Shared token definitions
TOKENS = {
    "colors": {
        "primary": {"value": "#7765ed", "type": "color"},
        "primaryHover": {"value": "#6654d4", "type": "color"},
        "surface": {"value": "#ffffff", "type": "color"},
        "surfaceHover": {"value": "#f0eefb", "type": "color"},
        "textPrimary": {"value": "#1a1a2e", "type": "color"},
        "textSecondary": {"value": "#4a4a6a", "type": "color"},
        "textMuted": {"value": "#8888a0", "type": "color"},
        "border": {"value": "#dcd8fa", "type": "color"},
        "error": {"value": "#dc3545", "type": "color"},
        "success": {"value": "#28a745", "type": "color"},
        "warning": {"value": "#ffc107", "type": "color"},
        "focus": {"value": "#007bff", "type": "color"}
    },
    "spacing": {
        "xs": {"value": 4, "type": "spacing"},
        "sm": {"value": 8, "type": "spacing"},
        "md": {"value": 16, "type": "spacing"},
        "lg": {"value": 24, "type": "spacing"},
        "xl": {"value": 32, "type": "spacing"},
        "xxl": {"value": 48, "type": "spacing"}
    },
    "radius": {
        "sm": {"value": 4, "type": "radius"},
        "md": {"value": 8, "type": "radius"},
        "lg": {"value": 12, "type": "radius"},
        "full": {"value": 9999, "type": "radius"}
    },
    "typography": {
        "fontFamily": {"value": "Inter", "type": "fontFamily"},
        "fontSizeXs": {"value": 12, "type": "fontSize"},
        "fontSizeSm": {"value": 14, "type": "fontSize"},
        "fontSizeMd": {"value": 16, "type": "fontSize"},
        "fontSizeLg": {"value": 20, "type": "fontSize"},
        "fontSizeXl": {"value": 24, "type": "fontSize"},
        "fontWeightNormal": {"value": 400, "type": "fontWeight"},
        "fontWeightMedium": {"value": 500, "type": "fontWeight"},
        "fontWeightBold": {"value": 600, "type": "fontWeight"},
        "lineHeightTight": {"value": 1.2, "type": "lineHeight"},
        "lineHeightNormal": {"value": 1.5, "type": "lineHeight"}
    }
}

# Pilot briefs (6) - fully detailed semantic fixtures
PILOT_BRIEFS = {"F01-1", "F02-1", "F03-1", "F04-1", "F05-1", "F06-1"}

# Holdout briefs (18) - stand-in fixtures with explicit marking
HOLDOUT_BRIEFS = {
    "F01-2", "F01-3", "F01-4",
    "F02-2", "F02-3", "F02-4",
    "F03-2", "F03-3", "F03-4",
    "F04-2", "F04-3", "F04-4",
    "F05-2", "F05-3", "F05-4",
    "F06-2", "F06-3", "F06-4"
}

def make_node(node_id, kind, props=None):
    """Create a node with standard structure."""
    node = {"id": node_id, "kind": kind}
    if props:
        node.update(props)
    return node

def make_text_node(node_id, text, width="fill", height=22, font_size=14, color="textPrimary", weight="fontWeightNormal"):
    return make_node(node_id, "text", {
        "text": text,
        "width": width,
        "height": height,
        "fontSize": font_size,
        "fontWeight": {"$token": f"typography.{weight}"},
        "color": {"$token": f"colors.{color}"},
        "fontFamily": {"$token": "typography.fontFamily"},
        "lineHeight": {"$token": "typography.lineHeightNormal"}
    })

def make_rect_node(node_id, width, height, fill="primary", radius="radius.md"):
    return make_node(node_id, "rect", {
        "width": width,
        "height": height,
        "fill": {"$token": f"colors.{fill}"},
        "radius": {"$token": f"radius.{radius}"}
    })

def make_frame_node(node_id, direction, width, height, padding, gap, children, fill=None):
    props = {
        "direction": direction,
        "width": width,
        "height": height,
        "padding": padding,
        "gap": gap,
        "children": children
    }
    if fill:
        props["fill"] = {"$token": f"colors.{fill}"}
    return make_node(node_id, "frame", props)

def flatten_node(node, parent_id, width, is_root, out):
    """Serialize one fixture node tree into flat lh_core-compatible node dicts.

    Children become ID references (parent_id / children) so the serialized tree
    matches the canonical document v1 node model (Page.nodes flat list with
    ordered_root_ids). Extra fixture-specific fields are kept for readability
    and ignored by the native engine deserialization.
    """
    node_id = node["id"]
    kind = node["kind"]
    children = node.get("children", [])
    child_ids = [flatten_node(child, node_id, width, False, out) for child in children]

    w = node.get("width")
    h = node.get("height")
    gw = w if isinstance(w, (int, float)) else (float(width) if (w == "fill" and is_root) else 0.0)
    gh = h if isinstance(h, (int, float)) else (640.0 if (h == "fill" and is_root) else 0.0)

    pad = float(node.get("padding", 0))
    gap = float(node.get("gap", 0))
    padding = {"top": pad, "right": pad, "bottom": pad, "left": pad}

    if kind == "frame":
        direction = node.get("direction")
        if direction == "column":
            layout = {"column": {"gap": gap, "padding": padding, "align": "start"}}
        elif direction == "row":
            layout = {"row": {"gap": gap, "padding": padding, "align": "start"}}
        else:
            layout = "none"
    else:
        layout = "none"

    fill = node.get("fill")
    paint = "none"
    if isinstance(fill, dict) and isinstance(fill.get("$token"), str) and fill["$token"].startswith("colors."):
        color_name = fill["$token"].split(".", 1)[1]
        color_def = TOKENS["colors"].get(color_name)
        if color_def:
            hex_value = color_def["value"].lstrip("#")
            paint = {
                "solid": {
                    "r": int(hex_value[0:2], 16),
                    "g": int(hex_value[2:4], 16),
                    "b": int(hex_value[4:6], 16),
                    "a": 255,
                }
            }

    def size_mode(value):
        if value == "fill":
            return "fill"
        if value == "hug":
            return "hug"
        return "fixed"

    serialized = {
        "id": node_id,
        "kind": kind,
        "name": node.get("name", node_id),
        "parent_id": parent_id,
        "children": child_ids,
        "visible": True,
        "locked": False,
        "geometry": {"x": 0.0, "y": 0.0, "width": float(gw), "height": float(gh), "rotation": 0.0},
        "layout": layout,
        "size_mode": [size_mode(node.get("width", "fixed")), size_mode(node.get("height", "fixed"))],
        "min": [0.0, 0.0],
        "max": [100000.0, 100000.0],
        "paint": paint,
        "asset_ref": None,
        "component_ref": None,
        "overrides": {},
        "semantic_role": None,
    }
    for key in ("text", "direction", "padding", "gap", "fill", "fontSize", "fontWeight", "color", "fontFamily", "lineHeight"):
        if key in node:
            serialized[key] = node[key]
    out.append(serialized)
    return node_id

def flatten_tree(root, width):
    """Flatten a root frame tree into an ordered list of lh_core-compatible nodes."""
    out = []
    flatten_node(root, None, width, True, out)
    return out

def make_page_node(page_id, name, root_frame_id, nodes=None, ordered_root_ids=None):
    """Create a page node; pilot pages carry the serialized root tree."""
    node = {"id": page_id, "kind": "page", "name": name, "root": root_frame_id}
    if nodes is not None:
        node["nodes"] = nodes
    if ordered_root_ids is not None:
        node["orderedRootIds"] = ordered_root_ids
    return node

def compute_sha256(content):
    """Compute SHA-256 hash of content."""
    return hashlib.sha256(content.encode('utf-8')).hexdigest()

def generate_fixture_document(brief_id, state_id, width, description, is_standin=False):
    """Generate a canonical v1 document for a specific brief state."""

    prefix = f"{brief_id}-{state_id.replace(':', '-')}"

    doc = {
        "formatVersion": 1,
        "revision": 0,
        "tokens": TOKENS,
        "pages": [],
        "components": [],
        "metadata": {
            "briefId": brief_id,
            "stateId": state_id,
            "width": width,
            "description": description,
            "generator": "C0-02 synthetic fixture generator",
            "fontHash": INTER_FONT_SHA256,
            "dataRevision": 2,
            "isStandin": is_standin
        }
    }

    # Generate content based on brief domain and state
    if brief_id == "F01-1":  # SaaS - workspace onboarding
        doc["pages"] = generate_f01_1_pages(brief_id, state_id, width, prefix)
    elif brief_id == "F02-1":  # Commerce - catalog to cart
        doc["pages"] = generate_f02_1_pages(brief_id, state_id, width, prefix)
    elif brief_id == "F03-1":  # Mobile - habit board
        doc["pages"] = generate_f03_1_pages(brief_id, state_id, width, prefix)
    elif brief_id == "F04-1":  # Dashboard - inventory
        doc["pages"] = generate_f04_1_pages(brief_id, state_id, width, prefix)
    elif brief_id == "F05-1":  # Education - course progress
        doc["pages"] = generate_f05_1_pages(brief_id, state_id, width, prefix)
    elif brief_id == "F06-1":  # Website - studio site
        doc["pages"] = generate_f06_1_pages(brief_id, state_id, width, prefix)
    else:
        # Holdout briefs - stand-in fixtures
        doc["pages"] = generate_standin_pages(brief_id, state_id, width, prefix)

    return doc

# ============================================================
# PILOT BRIEF GENERATORS (6 briefs - fully detailed)
# ============================================================

def generate_f01_1_pages(brief_id, state_id, width, prefix):
    """F01-1: Workspace onboarding (SaaS pilot)"""
    pages = []

    if state_id == "invite:pending":
        root = make_frame_node(f"{prefix}-root", "column", width, "hug", 24, 16, [
            make_text_node(f"{prefix}-title", "Welcome to Team Workspace", "fill", 32, 24, "textPrimary", "fontWeightBold"),
            make_text_node(f"{prefix}-subtitle", "You've been invited to join Acme Corp", "fill", 22, 16, "textSecondary"),
            make_frame_node(f"{prefix}-org-info", "row", "fill", "hug", 16, 12, [
                make_rect_node(f"{prefix}-avatar", 48, 48, "primary"),
                make_frame_node(f"{prefix}-org-details", "column", "fill", "hug", 0, 4, [
                    make_text_node(f"{prefix}-org-name", "Acme Corp", "fill", 18, 16, "textPrimary", "fontWeightMedium"),
                    make_text_node(f"{prefix}-org-desc", "Product team • 12 members", "fill", 14, 12, "textMuted")
                ])
            ], "surfaceHover"),
            make_frame_node(f"{prefix}-btn-row", "row", "fill", "hug", 0, 12, [
                make_frame_node(f"{prefix}-accept-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-accept-text", "Accept Invitation", "hug", "hug", 16, "surface", "fontWeightMedium")
                ], "primary"),
                make_frame_node(f"{prefix}-decline-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-decline-text", "Decline", "hug", "hug", 16, "textPrimary", "fontWeightMedium")
                ], "surfaceHover")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Invite Pending", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "invite:invalid":
        root = make_frame_node(f"{prefix}-root", "column", width, "hug", 24, 16, [
            make_rect_node(f"{prefix}-error-icon", 64, 64, "error"),
            make_text_node(f"{prefix}-title", "Invalid Invitation", "fill", 28, 24, "error", "fontWeightBold"),
            make_text_node(f"{prefix}-msg", "This invitation link has expired or is invalid. Please request a new invitation from your team administrator.", "fill", 22, 16, "textSecondary"),
            make_frame_node(f"{prefix}-btn-row", "row", "fill", "hug", 0, 12, [
                make_frame_node(f"{prefix}-contact-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-contact-text", "Contact Support", "hug", "hug", 16, "surface", "fontWeightMedium")
                ], "primary"),
                make_frame_node(f"{prefix}-request-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-request-text", "Request New Invite", "hug", "hug", 16, "textPrimary", "fontWeightMedium")
                ], "surfaceHover")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Invalid Invite", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "setup:default":
        root = make_frame_node(f"{prefix}-root", "column", width, "hug", 24, 16, [
            make_text_node(f"{prefix}-title", "Set Up Your Workspace", "fill", 28, 24, "textPrimary", "fontWeightBold"),
            make_text_node(f"{prefix}-subtitle", "Choose a name and icon for your workspace", "fill", 16, 14, "textSecondary"),
            make_frame_node(f"{prefix}-input-row", "row", "fill", "hug", 0, 12, [
                make_frame_node(f"{prefix}-icon-picker", "row", "hug", "hug", 12, 8, [
                    make_rect_node(f"{prefix}-icon", 48, 48, "primary"),
                    make_text_node(f"{prefix}-icon-label", "📁", "hug", "hug", 24)
                ], "surfaceHover"),
                make_frame_node(f"{prefix}-name-input", "column", "fill", "hug", 0, 4, [
                    make_text_node(f"{prefix}-name-label", "Workspace Name", "fill", 14, 12, "textMuted", "fontWeightMedium"),
                    make_frame_node(f"{prefix}-input-wrap", "row", "fill", 44, 0, 0, [], "surface")
                ])
            ]),
            make_frame_node(f"{prefix}-btn-row", "row", "fill", "hug", 0, 12, [
                make_frame_node(f"{prefix}-skip-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-skip-text", "Skip for now", "hug", "hug", 14, "textSecondary", "fontWeightMedium")
                ]),
                make_frame_node(f"{prefix}-continue-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-continue-text", "Continue", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Setup Workspace", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "setup:validation":
        root = make_frame_node(f"{prefix}-root", "column", width, "hug", 24, 16, [
            make_text_node(f"{prefix}-title", "Set Up Your Workspace", "fill", 28, 24, "textPrimary", "fontWeightBold"),
            make_frame_node(f"{prefix}-error-banner", "row", "fill", "hug", 12, 8, [
                make_rect_node(f"{prefix}-error-icon", 20, 20, "error"),
                make_text_node(f"{prefix}-error-text", "Workspace name is required", "fill", 16, 14, "error", "fontWeightMedium")
            ], "error"),
            make_frame_node(f"{prefix}-input-row", "row", "fill", "hug", 0, 12, [
                make_frame_node(f"{prefix}-icon-picker", "row", "hug", "hug", 12, 8, [
                    make_rect_node(f"{prefix}-icon", 48, 48, "primary"),
                    make_text_node(f"{prefix}-icon-label", "📁", "hug", "hug", 24)
                ], "surfaceHover"),
                make_frame_node(f"{prefix}-name-input", "column", "fill", "hug", 0, 4, [
                    make_text_node(f"{prefix}-name-label", "Workspace Name", "fill", 14, 12, "textMuted", "fontWeightMedium"),
                    make_frame_node(f"{prefix}-input-wrap", "row", "fill", 44, 0, 0, [], "surface")
                ])
            ]),
            make_frame_node(f"{prefix}-btn-row", "row", "fill", "hug", 0, 12, [
                make_frame_node(f"{prefix}-continue-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-continue-text", "Continue", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Setup Validation", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "board:empty":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "My Workspace", "hug", "hug", 20, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-actions", "row", "hug", "hug", 0, 8, [
                    make_frame_node(f"{prefix}-add-btn", "row", "hug", "hug", 12, 8, [
                        make_text_node(f"{prefix}-add-text", "+ Add Task", "hug", "hug", 14, "surface", "fontWeightMedium")
                    ], "primary")
                ])
            ]),
            make_frame_node(f"{prefix}-empty-state", "column", "fill", "fill", 24, 16, [
                make_rect_node(f"{prefix}-empty-icon", 64, 64, "border"),
                make_text_node(f"{prefix}-empty-title", "No tasks yet", "fill", 24, 18, "textSecondary", "fontWeightMedium"),
                make_text_node(f"{prefix}-empty-desc", "Create your first task to get started", "fill", 16, 14, "textMuted"),
                make_frame_node(f"{prefix}-empty-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-empty-btn-text", "Create Task", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary")
            ], "surfaceHover")
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Empty Board", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "board:populated":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "My Workspace", "hug", "hug", 20, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-actions", "row", "hug", "hug", 0, 8, [
                    make_frame_node(f"{prefix}-add-btn", "row", "hug", "hug", 12, 8, [
                        make_text_node(f"{prefix}-add-text", "+ Add Task", "hug", "hug", 14, "surface", "fontWeightMedium")
                    ], "primary")
                ])
            ]),
            make_frame_node(f"{prefix}-task-list", "column", "fill", "fill", 0, 8, [
                make_frame_node(f"{prefix}-task-1", "row", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-checkbox", 24, 24, "border"),
                    make_frame_node(f"{prefix}-task-content", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-task-title", "Design new landing page", "fill", 20, 16, "textPrimary", "fontWeightMedium"),
                        make_text_node(f"{prefix}-task-meta", "Due tomorrow • High priority", "fill", 14, 12, "textMuted")
                    ])
                ], "surface"),
                make_frame_node(f"{prefix}-task-2", "row", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-checkbox2", 24, 24, "primary"),
                    make_frame_node(f"{prefix}-task-content2", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-task-title2", "Review pull requests", "fill", 20, 16, "textPrimary", "fontWeightMedium"),
                        make_text_node(f"{prefix}-task-meta2", "In progress • Medium priority", "fill", 14, 12, "textMuted")
                    ])
                ], "surface"),
                make_frame_node(f"{prefix}-task-3", "row", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-checkbox3", 24, 24, "border"),
                    make_frame_node(f"{prefix}-task-content3", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-task-title3", "Update documentation", "fill", 20, 16, "textPrimary", "fontWeightMedium"),
                        make_text_node(f"{prefix}-task-meta3", "No due date • Low priority", "fill", 14, 12, "textMuted")
                    ])
                ], "surface")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Populated Board", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    return pages


def generate_f02_1_pages(brief_id, state_id, width, prefix):
    """F02-1: Catalog to cart (Commerce pilot)"""
    pages = []

    if state_id == "catalog:default":
        # Product grid/list
        products = [
            ("Premium Notebook", "$24.99", "A5 dotted, 192 pages"),
            ("Fountain Pen Set", "$49.99", "Medium nib, 3 ink cartridges"),
            ("Desk Organizer", "$34.99", "Bamboo, 5 compartments"),
            ("Mechanical Keyboard", "$129.99", "Cherry MX Brown, RGB"),
            ("Monitor Stand", "$39.99", "Aluminum, adjustable height"),
            ("Wireless Mouse", "$29.99", "Ergonomic, 12-month battery")
        ]
        product_nodes = []
        for i, (name, price, desc) in enumerate(products):
            product_nodes.append(
                make_frame_node(f"{prefix}-product-{i}", "column", "fill", "hug", 16, 8, [
                    make_rect_node(f"{prefix}-product-img-{i}", "fill", 160, "surfaceHover"),
                    make_text_node(f"{prefix}-product-name-{i}", name, "fill", 18, 16, "textPrimary", "fontWeightMedium"),
                    make_text_node(f"{prefix}-product-desc-{i}", desc, "fill", 14, 12, "textMuted"),
                    make_text_node(f"{prefix}-product-price-{i}", price, "fill", 20, 16, "textPrimary", "fontWeightBold"),
                    make_frame_node(f"{prefix}-add-btn-{i}", "row", "fill", "hug", 12, 8, [
                        make_text_node(f"{prefix}-add-text-{i}", "Add to cart", "hug", "hug", 14, "surface", "fontWeightMedium")
                    ], "primary")
                ], "surface")
            )

        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "Stationery & Desk Essentials", "hug", "hug", 20, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-filter", "row", "hug", "hug", 8, 8, [
                    make_text_node(f"{prefix}-filter-label", "All categories ▼", "hug", "hug", 14, "textSecondary")
                ], "surfaceHover")
            ]),
            make_frame_node(f"{prefix}-grid", "row", "fill", "fill", 0, 16, product_nodes)
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Product Catalog", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "catalog:empty":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "Stationery & Desk Essentials", "hug", "hug", 20, "textPrimary", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-empty-state", "column", "fill", "fill", 24, 16, [
                make_rect_node(f"{prefix}-empty-icon", 64, 64, "border"),
                make_text_node(f"{prefix}-empty-title", "No products found", "fill", 24, 18, "textSecondary", "fontWeightMedium"),
                make_text_node(f"{prefix}-empty-desc", "Try adjusting your filters or search terms", "fill", 16, 14, "textMuted"),
                make_frame_node(f"{prefix}-clear-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-clear-text", "Clear filters", "hug", "hug", 14, "textPrimary", "fontWeightMedium")
                ])
            ], "surfaceHover")
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Empty Catalog", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "product:default":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-back", "← Back", "hug", "hug", 14, "textSecondary"),
                make_text_node(f"{prefix}-title", "Product Details", "hug", "hug", 20, "textPrimary", "fontWeightBold")
            ]),
            make_rect_node(f"{prefix}-product-img", "fill", 280, "surfaceHover"),
            make_frame_node(f"{prefix}-details", "column", "fill", "hug", 16, 12, [
                make_text_node(f"{prefix}-name", "Premium Notebook", "fill", 24, 20, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-price", "$24.99", "fill", 28, 24, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-desc", "A5 dotted notebook with 192 pages of 100gsm premium paper. Lay-flat binding, numbered pages, and expandable inner pocket. Perfect for bullet journaling or meeting notes.", "fill", 22, 16, "textSecondary"),
                make_frame_node(f"{prefix}-options", "row", "fill", "hug", 0, 12, [
                    make_frame_node(f"{prefix}-qty", "row", "hug", "hug", 12, 8, [
                        make_text_node(f"{prefix}-qty-label", "Qty: 1 ▼", "hug", "hug", 14, "textSecondary")
                    ], "surfaceHover")
                ]),
                make_frame_node(f"{prefix}-add-btn", "row", "fill", "hug", 16, 8, [
                    make_text_node(f"{prefix}-add-text", "Add to cart — $24.99", "hug", "hug", 16, "surface", "fontWeightMedium")
                ], "primary")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Product Detail", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "product:unavailable":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-back", "← Back", "hug", "hug", 14, "textSecondary"),
                make_text_node(f"{prefix}-title", "Product Unavailable", "hug", "hug", 20, "textPrimary", "fontWeightBold")
            ]),
            make_rect_node(f"{prefix}-product-img", "fill", 280, "surfaceHover"),
            make_frame_node(f"{prefix}-overlay", "column", "fill", "fill", 24, 16, [
                make_rect_node(f"{prefix}-badge", 120, 32, "warning"),
                make_text_node(f"{prefix}-badge-text", "Out of stock", "hug", "hug", 14, "surface", "fontWeightBold"),
                make_text_node(f"{prefix}-msg", "This item is currently unavailable.", "fill", 18, 16, "textSecondary"),
                make_text_node(f"{prefix}-notify", "We'll notify you when it's back.", "fill", 16, 14, "textMuted"),
                make_frame_node(f"{prefix}-notify-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-notify-text", "Notify me", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary")
            ], "surface")
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Product Unavailable", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "cart:populated":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "Shopping Cart (3 items)", "hug", "hug", 20, "textPrimary", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-items", "column", "fill", "fill", 0, 12, [
                make_frame_node(f"{prefix}-item-1", "row", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-item-img-1", 80, 80, "surfaceHover"),
                    make_frame_node(f"{prefix}-item-details-1", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-item-name-1", "Premium Notebook", "fill", 16, 16, "textPrimary", "fontWeightMedium"),
                        make_text_node(f"{prefix}-item-price-1", "$24.99", "fill", 16, 14, "textSecondary")
                    ]),
                    make_frame_node(f"{prefix}-item-qty-1", "row", "hug", "hug", 8, 8, [
                        make_text_node(f"{prefix}-qty-1", "1", "hug", "hug", 16, "textPrimary"),
                        make_frame_node(f"{prefix}-remove-1", "row", "hug", "hug", 8, 0, [], "surfaceHover")
                    ])
                ], "surface"),
                make_frame_node(f"{prefix}-item-2", "row", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-item-img-2", 80, 80, "surfaceHover"),
                    make_frame_node(f"{prefix}-item-details-2", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-item-name-2", "Fountain Pen Set", "fill", 16, 16, "textPrimary", "fontWeightMedium"),
                        make_text_node(f"{prefix}-item-price-2", "$49.99", "fill", 16, 14, "textSecondary")
                    ]),
                    make_frame_node(f"{prefix}-item-qty-2", "row", "hug", "hug", 8, 8, [
                        make_text_node(f"{prefix}-qty-2", "1", "hug", "hug", 16, "textPrimary"),
                        make_frame_node(f"{prefix}-remove-2", "row", "hug", "hug", 8, 0, [], "surfaceHover")
                    ])
                ], "surface"),
                make_frame_node(f"{prefix}-item-3", "row", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-item-img-3", 80, 80, "surfaceHover"),
                    make_frame_node(f"{prefix}-item-details-3", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-item-name-3", "Desk Organizer", "fill", 16, 16, "textPrimary", "fontWeightMedium"),
                        make_text_node(f"{prefix}-item-price-3", "$34.99", "fill", 16, 14, "textSecondary")
                    ]),
                    make_frame_node(f"{prefix}-item-qty-3", "row", "hug", "hug", 8, 8, [
                        make_text_node(f"{prefix}-qty-3", "1", "hug", "hug", 16, "textPrimary"),
                        make_frame_node(f"{prefix}-remove-3", "row", "hug", "hug", 8, 0, [], "surfaceHover")
                    ])
                ], "surface")
            ]),
            make_frame_node(f"{prefix}-summary", "column", "fill", "hug", 16, 8, [
                make_frame_node(f"{prefix}-subtotal", "row", "fill", "hug", 0, 0, [
                    make_text_node(f"{prefix}-subtotal-label", "Subtotal", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-subtotal-value", "$109.97", "hug", "hug", 16, "textPrimary", "fontWeightBold")
                ]),
                make_frame_node(f"{prefix}-shipping", "row", "fill", "hug", 0, 0, [
                    make_text_node(f"{prefix}-shipping-label", "Shipping", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-shipping-value", "Free", "hug", "hug", 16, "success", "fontWeightMedium")
                ]),
                make_frame_node(f"{prefix}-total", "row", "fill", "hug", 0, 0, [
                    make_text_node(f"{prefix}-total-label", "Total", "hug", "hug", 20, "textPrimary", "fontWeightBold"),
                    make_text_node(f"{prefix}-total-value", "$109.97", "hug", "hug", 20, "textPrimary", "fontWeightBold")
                ]),
                make_frame_node(f"{prefix}-checkout-btn", "row", "fill", "hug", 16, 8, [
                    make_text_node(f"{prefix}-checkout-text", "Proceed to checkout", "hug", "hug", 16, "surface", "fontWeightMedium")
                ], "primary")
            ], "surfaceHover")
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Cart Populated", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "cart:empty":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "Shopping Cart", "hug", "hug", 20, "textPrimary", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-empty-state", "column", "fill", "fill", 24, 16, [
                make_rect_node(f"{prefix}-empty-icon", 64, 64, "border"),
                make_text_node(f"{prefix}-empty-title", "Your cart is empty", "fill", 24, 18, "textSecondary", "fontWeightMedium"),
                make_text_node(f"{prefix}-empty-desc", "Add some desk essentials to get started", "fill", 16, 14, "textMuted"),
                make_frame_node(f"{prefix}-shop-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-shop-text", "Continue shopping", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary")
            ], "surfaceHover")
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Empty Cart", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    return pages


def generate_f03_1_pages(brief_id, state_id, width, prefix):
    """F03-1: Habit board (Mobile pilot)"""
    pages = []

    if state_id == "today:empty":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-date", "Today, Dec 17", "hug", "hug", 16, "textMuted"),
                make_text_node(f"{prefix}-title", "Routines", "hug", "hug", 24, "textPrimary", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-empty-state", "column", "fill", "fill", 24, 16, [
                make_rect_node(f"{prefix}-empty-icon", 80, 80, "primary"),
                make_text_node(f"{prefix}-empty-title", "No routines today", "fill", 22, 18, "textSecondary", "fontWeightMedium"),
                make_text_node(f"{prefix}-empty-desc", "Add your first routine to get started", "fill", 16, 14, "textMuted"),
                make_frame_node(f"{prefix}-add-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-add-text", "+ Add routine", "hug", "hug", 16, "surface", "fontWeightMedium")
                ], "primary")
            ], "surfaceHover")
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Today Empty", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "today:default":
        routines = [
            ("Morning stretch", "07:00", True),
            ("Deep work block", "09:00", False),
            ("Lunch walk", "12:30", False),
            ("Evening review", "18:00", False)
        ]
        routine_nodes = []
        for i, (name, time, completed) in enumerate(routines):
            routine_nodes.append(
                make_frame_node(f"{prefix}-routine-{i}", "row", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-checkbox-{i}", 28, 28, "primary" if completed else "border"),
                    make_frame_node(f"{prefix}-routine-content-{i}", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-routine-name-{i}", name, "fill", 18, 16, "textPrimary" if not completed else "textMuted", "fontWeightMedium"),
                        make_text_node(f"{prefix}-routine-time-{i}", time, "fill", 14, 12, "textMuted")
                    ])
                ], "surface")
            )

        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-date", "Today, Dec 17", "hug", "hug", 16, "textMuted"),
                make_text_node(f"{prefix}-title", "Routines", "hug", "hug", 24, "textPrimary", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-list", "column", "fill", "fill", 0, 8, routine_nodes),
            make_frame_node(f"{prefix}-progress", "row", "fill", "hug", 16, 8, [
                make_text_node(f"{prefix}-progress-label", "1 of 4 completed", "hug", "hug", 14, "textSecondary"),
                make_frame_node(f"{prefix}-progress-bar", "row", "fill", 8, 0, 0, [], "primary")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Today Default", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "routine:form":
        root = make_frame_node(f"{prefix}-root", "column", width, "hug", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-cancel", "Cancel", "hug", "hug", 16, "textSecondary"),
                make_text_node(f"{prefix}-title", "New routine", "hug", "hug", 20, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-save-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-save-text", "Save", "hug", "hug", 16, "surface", "fontWeightMedium")
                ], "primary")
            ]),
            make_frame_node(f"{prefix}-form", "column", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-name-label", "Routine name", "fill", 16, 14, "textSecondary", "fontWeightMedium"),
                make_frame_node(f"{prefix}-name-input", "row", "fill", 44, 0, 0, [], "surface"),
                make_text_node(f"{prefix}-time-label", "Time", "fill", 16, 14, "textSecondary", "fontWeightMedium"),
                make_frame_node(f"{prefix}-time-input", "row", "fill", 44, 0, 0, [], "surface"),
                make_text_node(f"{prefix}-days-label", "Repeat", "fill", 16, 14, "textSecondary", "fontWeightMedium"),
                make_frame_node(f"{prefix}-days-select", "row", "fill", "hug", 0, 8, [
                    make_frame_node(f"{prefix}-day-m", "row", "hug", "hug", 12, 8, [make_text_node(f"{prefix}-day-m-t", "M", "hug", "hug", 14, "textPrimary")], "surfaceHover"),
                    make_frame_node(f"{prefix}-day-t", "row", "hug", "hug", 12, 8, [make_text_node(f"{prefix}-day-t-t", "T", "hug", "hug", 14, "textPrimary")], "surfaceHover"),
                    make_frame_node(f"{prefix}-day-w", "row", "hug", "hug", 12, 8, [make_text_node(f"{prefix}-day-w-t", "W", "hug", "hug", 14, "textPrimary")], "surfaceHover"),
                    make_frame_node(f"{prefix}-day-t2", "row", "hug", "hug", 12, 8, [make_text_node(f"{prefix}-day-t2-t", "T", "hug", "hug", 14, "textPrimary")], "surfaceHover"),
                    make_frame_node(f"{prefix}-day-f", "row", "hug", "hug", 12, 8, [make_text_node(f"{prefix}-day-f-t", "F", "hug", "hug", 14, "textPrimary")], "surfaceHover"),
                    make_frame_node(f"{prefix}-day-s", "row", "hug", "hug", 12, 8, [make_text_node(f"{prefix}-day-s-t", "S", "hug", "hug", 14, "textMuted")], "surface"),
                    make_frame_node(f"{prefix}-day-s2", "row", "hug", "hug", 12, 8, [make_text_node(f"{prefix}-day-s2-t", "S", "hug", "hug", 14, "textMuted")], "surface")
                ])
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Routine Form", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "routine:validation":
        root = make_frame_node(f"{prefix}-root", "column", width, "hug", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-cancel", "Cancel", "hug", "hug", 16, "textSecondary"),
                make_text_node(f"{prefix}-title", "New routine", "hug", "hug", 20, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-save-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-save-text", "Save", "hug", "hug", 16, "surface", "fontWeightMedium")
                ], "primary")
            ]),
            make_frame_node(f"{prefix}-error-banner", "row", "fill", "hug", 12, 8, [
                make_rect_node(f"{prefix}-error-icon", 20, 20, "error"),
                make_text_node(f"{prefix}-error-text", "Routine name is required", "fill", 16, 14, "error", "fontWeightMedium")
            ], "error"),
            make_frame_node(f"{prefix}-form", "column", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-name-label", "Routine name", "fill", 16, 14, "textSecondary", "fontWeightMedium"),
                make_frame_node(f"{prefix}-name-input", "row", "fill", 44, 0, 0, [], "surface")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Routine Validation", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "today:offline":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-date", "Today, Dec 17", "hug", "hug", 16, "textMuted"),
                make_text_node(f"{prefix}-title", "Routines", "hug", "hug", 24, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-offline-badge", "row", "hug", "hug", 8, 6, [
                    make_rect_node(f"{prefix}-offline-dot", 8, 8, "warning"),
                    make_text_node(f"{prefix}-offline-text", "Offline", "hug", "hug", 12, "warning", "fontWeightMedium")
                ], "surfaceHover")
            ]),
            make_frame_node(f"{prefix}-notice", "row", "fill", "hug", 12, 8, [
                make_rect_node(f"{prefix}-notice-icon", 20, 20, "warning"),
                make_text_node(f"{prefix}-notice-text", "You're offline. Changes will sync when reconnected.", "fill", 16, 14, "warning")
            ], "surfaceHover"),
            make_frame_node(f"{prefix}-list", "column", "fill", "fill", 0, 8, [
                make_frame_node(f"{prefix}-routine-1", "row", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-checkbox-1", 28, 28, "primary"),
                    make_frame_node(f"{prefix}-routine-content-1", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-routine-name-1", "Morning stretch", "fill", 18, 16, "textMuted", "fontWeightMedium"),
                        make_text_node(f"{prefix}-routine-time-1", "07:00 ✓", "fill", 14, 12, "textMuted")
                    ])
                ], "surface")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Today Offline", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "routine:completed":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-date", "Today, Dec 17", "hug", "hug", 16, "textMuted"),
                make_text_node(f"{prefix}-title", "Routines", "hug", "hug", 24, "textPrimary", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-celebration", "column", "fill", "hug", 24, 16, [
                make_rect_node(f"{prefix}-celebrate-icon", 80, 80, "success"),
                make_text_node(f"{prefix}-celebrate-title", "All done!", "fill", 24, 20, "success", "fontWeightBold"),
                make_text_node(f"{prefix}-celebrate-desc", "You've completed all routines for today", "fill", 16, 14, "textSecondary")
            ], "surfaceHover"),
            make_frame_node(f"{prefix}-stats", "row", "fill", "hug", 16, 24, [
                make_frame_node(f"{prefix}-stat-1", "column", "fill", "hug", 0, 4, [
                    make_text_node(f"{prefix}-stat-val-1", "4", "hug", "hug", 32, "textPrimary", "fontWeightBold"),
                    make_text_node(f"{prefix}-stat-label-1", "Routines", "hug", "hug", 14, "textMuted")
                ]),
                make_frame_node(f"{prefix}-stat-2", "column", "fill", "hug", 0, 4, [
                    make_text_node(f"{prefix}-stat-val-2", "100%", "hug", "hug", 32, "textPrimary", "fontWeightBold"),
                    make_text_node(f"{prefix}-stat-label-2", "Complete", "hug", "hug", 14, "textMuted")
                ]),
                make_frame_node(f"{prefix}-stat-3", "column", "fill", "hug", 0, 4, [
                    make_text_node(f"{prefix}-stat-val-3", "7", "hug", "hug", 32, "textPrimary", "fontWeightBold"),
                    make_text_node(f"{prefix}-stat-label-3", "Day streak", "hug", "hug", 14, "textMuted")
                ])
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Routine Completed", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    return pages


def generate_f04_1_pages(brief_id, state_id, width, prefix):
    """F04-1: Inventory dashboard (Dashboard pilot)"""
    pages = []

    if state_id == "inventory:default":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "Inventory Overview", "hug", "hug", 24, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-actions", "row", "hug", "hug", 0, 8, [
                    make_frame_node(f"{prefix}-export-btn", "row", "hug", "hug", 12, 8, [
                        make_text_node(f"{prefix}-export-text", "Export CSV", "hug", "hug", 14, "textPrimary", "fontWeightMedium")
                    ], "surfaceHover"),
                    make_frame_node(f"{prefix}-add-btn", "row", "hug", "hug", 12, 8, [
                        make_text_node(f"{prefix}-add-text", "+ Add item", "hug", "hug", 14, "surface", "fontWeightMedium")
                    ], "primary")
                ])
            ]),
            make_frame_node(f"{prefix}-stats", "row", "fill", "hug", 0, 16, [
                make_frame_node(f"{prefix}-stat-1", "column", "fill", "hug", 16, 8, [
                    make_text_node(f"{prefix}-stat-val-1", "1,247", "hug", "hug", 32, "textPrimary", "fontWeightBold"),
                    make_text_node(f"{prefix}-stat-label-1", "Total items", "hug", "hug", 14, "textMuted")
                ], "surface"),
                make_frame_node(f"{prefix}-stat-2", "column", "fill", "hug", 16, 8, [
                    make_text_node(f"{prefix}-stat-val-2", "23", "hug", "hug", 32, "error", "fontWeightBold"),
                    make_text_node(f"{prefix}-stat-label-2", "Low stock", "hug", "hug", 14, "textMuted")
                ], "surface"),
                make_frame_node(f"{prefix}-stat-3", "column", "fill", "hug", 16, 8, [
                    make_text_node(f"{prefix}-stat-val-3", "$48.2K", "hug", "hug", 32, "textPrimary", "fontWeightBold"),
                    make_text_node(f"{prefix}-stat-label-3", "Total value", "hug", "hug", 14, "textMuted")
                ], "surface"),
                make_frame_node(f"{prefix}-stat-4", "column", "fill", "hug", 16, 8, [
                    make_text_node(f"{prefix}-stat-val-4", "12", "hug", "hug", 32, "warning", "fontWeightBold"),
                    make_text_node(f"{prefix}-stat-label-4", "Reorder needed", "hug", "hug", 14, "textMuted")
                ], "surface")
            ]),
            make_frame_node(f"{prefix}-table", "column", "fill", "fill", 0, 0, [
                make_frame_node(f"{prefix}-table-header", "row", "fill", "hug", 12, 16, [
                    make_text_node(f"{prefix}-col-sku", "SKU", "hug", "hug", 14, "textMuted", "fontWeightMedium"),
                    make_text_node(f"{prefix}-col-name", "Product", "hug", "hug", 14, "textMuted", "fontWeightMedium"),
                    make_text_node(f"{prefix}-col-qty", "Qty", "hug", "hug", 14, "textMuted", "fontWeightMedium"),
                    make_text_node(f"{prefix}-col-status", "Status", "hug", "hug", 14, "textMuted", "fontWeightMedium"),
                    make_text_node(f"{prefix}-col-value", "Value", "hug", "hug", 14, "textMuted", "fontWeightMedium"),
                    make_text_node(f"{prefix}-col-action", "", "hug", "hug", 14, "textMuted", "fontWeightMedium")
                ], "surfaceHover"),
                make_frame_node(f"{prefix}-row-1", "row", "fill", "hug", 12, 16, [
                    make_text_node(f"{prefix}-sku-1", "NB-A5-DOT", "hug", "hug", 14, "textPrimary"),
                    make_text_node(f"{prefix}-name-1", "Premium Notebook A5", "hug", "hug", 14, "textPrimary"),
                    make_text_node(f"{prefix}-qty-1", "156", "hug", "hug", 14, "textPrimary"),
                    make_frame_node(f"{prefix}-status-1", "row", "hug", "hug", 6, 6, [
                        make_rect_node(f"{prefix}-dot-1", 8, 8, "success"),
                        make_text_node(f"{prefix}-status-text-1", "In stock", "hug", "hug", 12, "success", "fontWeightMedium")
                    ]),
                    make_text_node(f"{prefix}-value-1", "$3,899.40", "hug", "hug", 14, "textPrimary"),
                    make_frame_node(f"{prefix}-action-1", "row", "hug", "hug", 8, 0, [], "surfaceHover")
                ], "surface"),
                make_frame_node(f"{prefix}-row-2", "row", "fill", "hug", 12, 16, [
                    make_text_node(f"{prefix}-sku-2", "PN-SET-M", "hug", "hug", 14, "textPrimary"),
                    make_text_node(f"{prefix}-name-2", "Fountain Pen Set", "hug", "hug", 14, "textPrimary"),
                    make_text_node(f"{prefix}-qty-2", "8", "hug", "hug", 14, "error"),
                    make_frame_node(f"{prefix}-status-2", "row", "hug", "hug", 6, 6, [
                        make_rect_node(f"{prefix}-dot-2", 8, 8, "error"),
                        make_text_node(f"{prefix}-status-text-2", "Low stock", "hug", "hug", 12, "error", "fontWeightMedium")
                    ]),
                    make_text_node(f"{prefix}-value-2", "$399.92", "hug", "hug", 14, "textPrimary"),
                    make_frame_node(f"{prefix}-action-2", "row", "hug", "hug", 8, 0, [], "surfaceHover")
                ], "surface"),
                make_frame_node(f"{prefix}-row-3", "row", "fill", "hug", 12, 16, [
                    make_text_node(f"{prefix}-sku-3", "ORG-BAM-5", "hug", "hug", 14, "textPrimary"),
                    make_text_node(f"{prefix}-name-3", "Bamboo Desk Organizer", "hug", "hug", 14, "textPrimary"),
                    make_text_node(f"{prefix}-qty-3", "0", "hug", "hug", 14, "error"),
                    make_frame_node(f"{prefix}-status-3", "row", "hug", "hug", 6, 6, [
                        make_rect_node(f"{prefix}-dot-3", 8, 8, "error"),
                        make_text_node(f"{prefix}-status-text-3", "Out of stock", "hug", "hug", 12, "error", "fontWeightMedium")
                    ]),
                    make_text_node(f"{prefix}-value-3", "$0.00", "hug", "hug", 14, "textMuted"),
                    make_frame_node(f"{prefix}-action-3", "row", "hug", "hug", 8, 0, [], "surfaceHover")
                ], "surface")
            ], "surface")
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Inventory Default", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "inventory:loading":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "Inventory Overview", "hug", "hug", 24, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-loading", "row", "hug", "hug", 8, 8, [
                    make_rect_node(f"{prefix}-spinner", 20, 20, "primary"),
                    make_text_node(f"{prefix}-loading-text", "Loading...", "hug", "hug", 14, "textSecondary")
                ])
            ]),
            make_frame_node(f"{prefix}-skeleton", "column", "fill", "fill", 0, 12, [
                make_frame_node(f"{prefix}-skel-row-{i}", "row", "fill", "hug", 12, 16, [
                    make_rect_node(f"{prefix}-skel-{i}-1", 80, 16, "border"),
                    make_rect_node(f"{prefix}-skel-{i}-2", 160, 16, "border"),
                    make_rect_node(f"{prefix}-skel-{i}-3", 60, 16, "border"),
                    make_rect_node(f"{prefix}-skel-{i}-4", 100, 16, "border"),
                    make_rect_node(f"{prefix}-skel-{i}-5", 100, 16, "border")
                ], "surface") for i in range(5)
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Inventory Loading", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "inventory:empty":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "Inventory Overview", "hug", "hug", 24, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-add-btn", "row", "hug", "hug", 12, 8, [
                    make_text_node(f"{prefix}-add-text", "+ Add item", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary")
            ]),
            make_frame_node(f"{prefix}-empty-state", "column", "fill", "fill", 24, 16, [
                make_rect_node(f"{prefix}-empty-icon", 80, 80, "border"),
                make_text_node(f"{prefix}-empty-title", "No inventory items", "fill", 22, 18, "textSecondary", "fontWeightMedium"),
                make_text_node(f"{prefix}-empty-desc", "Add your first product to start tracking", "fill", 16, 14, "textMuted"),
                make_frame_node(f"{prefix}-empty-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-empty-btn-text", "Add item", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary")
            ], "surfaceHover")
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Inventory Empty", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "item:low-stock":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-back", "← Back", "hug", "hug", 14, "textSecondary"),
                make_text_node(f"{prefix}-title", "Low Stock Alert", "hug", "hug", 24, "textPrimary", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-alert", "row", "fill", "hug", 16, 12, [
                make_rect_node(f"{prefix}-alert-icon", 40, 40, "error"),
                make_frame_node(f"{prefix}-alert-content", "column", "fill", "hug", 0, 4, [
                    make_text_node(f"{prefix}-alert-title", "Fountain Pen Set — Low Stock", "fill", 18, 16, "error", "fontWeightBold"),
                    make_text_node(f"{prefix}-alert-desc", "Only 8 units remaining. Reorder point: 15 units", "fill", 16, 14, "textSecondary")
                ])
            ], "surfaceHover"),
            make_frame_node(f"{prefix}-details", "column", "fill", "hug", 16, 16, [
                make_frame_node(f"{prefix}-detail-row-1", "row", "fill", "hug", 0, 0, [
                    make_text_node(f"{prefix}-label-1", "Current stock", "hug", "hug", 14, "textMuted"),
                    make_text_node(f"{prefix}-value-1", "8 units", "hug", "hug", 14, "error", "fontWeightBold")
                ]),
                make_frame_node(f"{prefix}-detail-row-2", "row", "fill", "hug", 0, 0, [
                    make_text_node(f"{prefix}-label-2", "Reorder point", "hug", "hug", 14, "textMuted"),
                    make_text_node(f"{prefix}-value-2", "15 units", "hug", "hug", 14, "textPrimary")
                ]),
                make_frame_node(f"{prefix}-detail-row-3", "row", "fill", "hug", 0, 0, [
                    make_text_node(f"{prefix}-label-3", "Supplier lead time", "hug", "hug", 14, "textMuted"),
                    make_text_node(f"{prefix}-value-3", "7-10 business days", "hug", "hug", 14, "textPrimary")
                ]),
                make_frame_node(f"{prefix}-detail-row-4", "row", "fill", "hug", 0, 0, [
                    make_text_node(f"{prefix}-label-4", "Avg daily sales", "hug", "hug", 14, "textMuted"),
                    make_text_node(f"{prefix}-value-4", "1.2 units/day", "hug", "hug", 14, "textPrimary")
                ]),
                make_frame_node(f"{prefix}-detail-row-5", "row", "fill", "hug", 0, 0, [
                    make_text_node(f"{prefix}-label-5", "Estimated days left", "hug", "hug", 14, "textMuted"),
                    make_text_node(f"{prefix}-value-5", "6 days", "hug", "hug", 14, "error", "fontWeightBold")
                ])
            ], "surface"),
            make_frame_node(f"{prefix}-actions", "row", "fill", "hug", 0, 12, [
                make_frame_node(f"{prefix}-reorder-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-reorder-text", "Create purchase order", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary"),
                make_frame_node(f"{prefix}-adjust-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-adjust-text", "Adjust threshold", "hug", "hug", 14, "textPrimary", "fontWeightMedium")
                ], "surfaceHover")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Low Stock Item", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "incident:review":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-back", "← Back", "hug", "hug", 14, "textSecondary"),
                make_text_node(f"{prefix}-title", "Incident Review", "hug", "hug", 24, "textPrimary", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-incident-header", "row", "fill", "hug", 16, 12, [
                make_frame_node(f"{prefix}-severity", "row", "hug", "hug", 8, 6, [
                    make_rect_node(f"{prefix}-sev-dot", 12, 12, "error"),
                    make_text_node(f"{prefix}-sev-text", "HIGH", "hug", "hug", 12, "error", "fontWeightBold")
                ], "surfaceHover"),
                make_text_node(f"{prefix}-incident-id", "INC-2026-0447", "hug", "hug", 14, "textMuted"),
                make_text_node(f"{prefix}-incident-time", "Dec 17, 14:32", "hug", "hug", 14, "textMuted")
            ]),
            make_frame_node(f"{prefix}-incident-body", "column", "fill", "hug", 16, 12, [
                make_text_node(f"{prefix}-incident-title", "Stock discrepancy: Fountain Pen Set", "fill", 20, 18, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-incident-desc", "Physical count shows 8 units vs system record of 15 units. Discrepancy of 7 units detected during weekly cycle count.", "fill", 16, 14, "textSecondary"),
                make_text_node(f"{prefix}-incident-affected", "Affected SKU: PN-SET-M", "fill", 14, 12, "textMuted"),
                make_text_node(f"{prefix}-incident-location", "Warehouse A, Shelf B3", "fill", 14, 12, "textMuted")
            ], "surface"),
            make_frame_node(f"{prefix}-actions", "row", "fill", "hug", 0, 12, [
                make_frame_node(f"{prefix}-resolve-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-resolve-text", "Resolve (adjust to 8)", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary"),
                make_frame_node(f"{prefix}-investigate-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-investigate-text", "Investigate further", "hug", "hug", 14, "textPrimary", "fontWeightMedium")
                ], "surfaceHover"),
                make_frame_node(f"{prefix}-escalate-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-escalate-text", "Escalate", "hug", "hug", 14, "warning", "fontWeightMedium")
                ], "surfaceHover")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Incident Review", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "incident:error":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-back", "← Back", "hug", "hug", 14, "textSecondary"),
                make_text_node(f"{prefix}-title", "Resolution Failed", "hug", "hug", 24, "textPrimary", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-error", "row", "fill", "hug", 16, 12, [
                make_rect_node(f"{prefix}-error-icon", 40, 40, "error"),
                make_frame_node(f"{prefix}-error-content", "column", "fill", "hug", 0, 4, [
                    make_text_node(f"{prefix}-error-title", "Unable to resolve incident", "fill", 18, 16, "error", "fontWeightBold"),
                    make_text_node(f"{prefix}-error-desc", "System error: database connection timeout. The inventory adjustment could not be committed.", "fill", 16, 14, "textSecondary")
                ])
            ], "surfaceHover"),
            make_frame_node(f"{prefix}-actions", "row", "fill", "hug", 0, 12, [
                make_frame_node(f"{prefix}-retry-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-retry-text", "Retry", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary"),
                make_frame_node(f"{prefix}-cancel-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-cancel-text", "Cancel", "hug", "hug", 14, "textPrimary", "fontWeightMedium")
                ], "surfaceHover")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Incident Error", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    return pages


def generate_f05_1_pages(brief_id, state_id, width, prefix):
    """F05-1: Course progress (Education pilot)"""
    pages = []

    if state_id == "courses:default":
        courses = [
            ("Spanish for Beginners", "A1 Level", "45 lessons", "68%"),
            ("French Conversation", "A2 Level", "32 lessons", "23%"),
            ("German Grammar Basics", "A1 Level", "28 lessons", "0%"),
            ("Italian Travel Phrases", "A1 Level", "18 lessons", "91%")
        ]
        course_nodes = []
        for i, (name, level, lessons, progress) in enumerate(courses):
            course_nodes.append(
                make_frame_node(f"{prefix}-course-{i}", "column", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-course-img-{i}", "fill", 140, "surfaceHover"),
                    make_frame_node(f"{prefix}-course-info-{i}", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-course-name-{i}", name, "fill", 18, 16, "textPrimary", "fontWeightBold"),
                        make_text_node(f"{prefix}-course-level-{i}", level, "fill", 14, 12, "textMuted"),
                        make_text_node(f"{prefix}-course-lessons-{i}", f"{lessons} • {progress} complete", "fill", 14, 12, "textSecondary"),
                        make_frame_node(f"{prefix}-progress-bar-{i}", "row", "fill", 6, 0, 0, [], "primary")
                    ])
                ], "surface")
            )

        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "My Courses", "hug", "hug", 24, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-browse-btn", "row", "hug", "hug", 12, 8, [
                    make_text_node(f"{prefix}-browse-text", "Browse catalog", "hug", "hug", 14, "textPrimary", "fontWeightMedium")
                ], "surfaceHover")
            ]),
            make_frame_node(f"{prefix}-grid", "row", "fill", "fill", 0, 16, course_nodes)
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Courses Default", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "courses:empty":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "My Courses", "hug", "hug", 24, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-browse-btn", "row", "hug", "hug", 12, 8, [
                    make_text_node(f"{prefix}-browse-text", "Browse catalog", "hug", "hug", 14, "textPrimary", "fontWeightMedium")
                ], "surfaceHover")
            ]),
            make_frame_node(f"{prefix}-empty-state", "column", "fill", "fill", 24, 16, [
                make_rect_node(f"{prefix}-empty-icon", 80, 80, "primary"),
                make_text_node(f"{prefix}-empty-title", "No courses yet", "fill", 22, 18, "textSecondary", "fontWeightBold"),
                make_text_node(f"{prefix}-empty-desc", "Start learning a new language today", "fill", 16, 14, "textMuted"),
                make_frame_node(f"{prefix}-empty-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-empty-btn-text", "Browse catalog", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary")
            ], "surfaceHover")
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Courses Empty", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "lesson:default":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-back", "← Back", "hug", "hug", 14, "textSecondary"),
                make_text_node(f"{prefix}-title", "Lesson 12: Present Tense", "hug", "hug", 20, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-progress", "12/45", "hug", "hug", 14, "textMuted")
            ]),
            make_frame_node(f"{prefix}-lesson-content", "column", "fill", "fill", 24, 24, [
                make_text_node(f"{prefix}-lesson-title", "Regular -ar verbs", "fill", 24, 20, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-lesson-text", "In Spanish, verbs ending in -ar follow a consistent conjugation pattern in the present tense. Remove the -ar and add the appropriate ending:", "fill", 18, 16, "textSecondary"),
                make_frame_node(f"{prefix}-conjugation", "column", "fill", "hug", 12, 8, [
                    make_frame_node(f"{prefix}-conj-row-{i}", "row", "fill", "hug", 12, 24, [
                        make_text_node(f"{prefix}-pronoun-{i}", "yo", "hug", "hug", 16, "textPrimary", "fontWeightMedium"),
                        make_text_node(f"{prefix}-ending-{i}", "hablo", "hug", "hug", 16, "primary", "fontWeightBold")
                    ], "surfaceHover") for i in range(6)
                ]),
                make_frame_node(f"{prefix}-practice-btn", "row", "fill", "hug", 16, 8, [
                    make_text_node(f"{prefix}-practice-text", "Start practice", "hug", "hug", 16, "surface", "fontWeightMedium")
                ], "primary")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Lesson Default", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "lesson:loading":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-back", "← Back", "hug", "hug", 14, "textSecondary"),
                make_text_node(f"{prefix}-title", "Loading lesson...", "hug", "hug", 20, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-loading", "row", "hug", "hug", 8, 8, [
                    make_rect_node(f"{prefix}-spinner", 20, 20, "primary"),
                    make_text_node(f"{prefix}-loading-text", "Preparing content", "hug", "hug", 14, "textSecondary")
                ])
            ]),
            make_frame_node(f"{prefix}-skeleton", "column", "fill", "fill", 24, 16, [
                rect
                for i in range(4)
                for rect in [
                    make_rect_node(f"{prefix}-skel-{i}-1", "fill", 24, "border"),
                    make_rect_node(f"{prefix}-skel-{i}-2", "fill", 18, "border"),
                    make_rect_node(f"{prefix}-skel-{i}-3", 200, 18, "border"),
                    make_rect_node(f"{prefix}-skel-{i}-4", 150, 18, "border")
                ]
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Lesson Loading", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "quiz:feedback":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "Quiz Results", "hug", "hug", 24, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-score", "8/10", "hug", "hug", 20, "success", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-feedback", "column", "fill", "hug", 24, 16, [
                make_frame_node(f"{prefix}-result", "row", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-result-icon", 40, 40, "success"),
                    make_frame_node(f"{prefix}-result-text", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-result-title", "Great job!", "fill", 22, 18, "success", "fontWeightBold"),
                        make_text_node(f"{prefix}-result-desc", "You've mastered regular -ar verb conjugations", "fill", 16, 14, "textSecondary")
                    ])
                ], "surfaceHover"),
                make_frame_node(f"{prefix}-breakdown", "column", "fill", "hug", 16, 8, [
                    make_frame_node(f"{prefix}-q-row-{i}", "row", "fill", "hug", 12, 8, [
                        make_text_node(f"{prefix}-q-num-{i}", "Question 1", "hug", "hug", 14, "textMuted"),
                        make_text_node(f"{prefix}-q-text-{i}", "yo / hablar → hablo", "fill", "hug", 14, "textPrimary"),
                        make_rect_node(f"{prefix}-q-check-{i}", 20, 20, "success")
                    ]) for i in range(10)
                ], "surface")
            ]),
            make_frame_node(f"{prefix}-actions", "row", "fill", "hug", 0, 12, [
                make_frame_node(f"{prefix}-continue-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-continue-text", "Continue to next lesson", "hug", "hug", 14, "surface", "fontWeightMedium")
                ], "primary"),
                make_frame_node(f"{prefix}-review-btn", "row", "hug", "hug", 16, 8, [
                    make_text_node(f"{prefix}-review-text", "Review mistakes", "hug", "hug", 14, "textPrimary", "fontWeightMedium")
                ], "surfaceHover")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Quiz Feedback", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "progress:default":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 24, 16, [
            make_frame_node(f"{prefix}-header", "row", "fill", "hug", 16, 16, [
                make_text_node(f"{prefix}-title", "Learning Progress", "hug", "hug", 24, "textPrimary", "fontWeightBold")
            ]),
            make_frame_node(f"{prefix}-overview", "column", "fill", "hug", 16, 16, [
                make_frame_node(f"{prefix}-stat-row", "row", "fill", "hug", 0, 24, [
                    make_frame_node(f"{prefix}-stat-{i}", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-stat-val-{i}", "342", "hug", "hug", 36, "textPrimary", "fontWeightBold"),
                        make_text_node(f"{prefix}-stat-label-{i}", "XP earned", "hug", "hug", 14, "textMuted")
                    ]) for i in range(4)
                ]),
                make_frame_node(f"{prefix}-streak", "row", "fill", "hug", 16, 12, [
                    make_rect_node(f"{prefix}-fire", 32, 32, "warning"),
                    make_frame_node(f"{prefix}-streak-info", "column", "fill", "hug", 0, 4, [
                        make_text_node(f"{prefix}-streak-val", "12 days", "hug", "hug", 24, "textPrimary", "fontWeightBold"),
                        make_text_node(f"{prefix}-streak-label", "Current streak", "hug", "hug", 14, "textMuted")
                    ])
                ], "surfaceHover")
            ], "surface"),
            make_frame_node(f"{prefix}-chart", "column", "fill", "fill", 16, 16, [
                make_text_node(f"{prefix}-chart-title", "Weekly activity", "fill", 18, 16, "textPrimary", "fontWeightMedium"),
                make_frame_node(f"{prefix}-chart-bars", "row", "fill", "fill", 0, 8, [
                    make_frame_node(f"{prefix}-bar-{i}", "column", "fill", "fill", 0, 4, [
                        make_rect_node(f"{prefix}-bar-fill-{i}", "fill", "fill", "primary"),
                        make_text_node(f"{prefix}-bar-label-{i}", "Mon", "hug", "hug", 12, "textMuted")
                    ]) for i in range(7)
                ])
            ], "surface")
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Progress Default", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    return pages


def generate_f06_1_pages(brief_id, state_id, width, prefix):
    """F06-1: Studio site (Website pilot)"""
    pages = []

    if state_id == "home:default":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 0, 0, [
            make_frame_node(f"{prefix}-nav", "row", "fill", "hug", 24, 24, [
                make_text_node(f"{prefix}-logo", "Studio", "hug", "hug", 22, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-nav-links", "row", "hug", "hug", 0, 32, [
                    make_text_node(f"{prefix}-nav-1", "Services", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-2", "Work", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-3", "About", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-4", "Contact", "hug", "hug", 16, "textSecondary")
                ])
            ], "surface"),
            make_frame_node(f"{prefix}-hero", "column", "fill", "fill", 48, 24, [
                make_text_node(f"{prefix}-hero-tag", "Digital product studio", "hug", "hug", 16, "primary", "fontWeightMedium"),
                make_text_node(f"{prefix}-hero-title", "We build products that people love to use", "fill", 56, 48, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-hero-desc", "From strategy to launch, we partner with ambitious teams to design and develop exceptional digital experiences.", "fill", 24, 18, "textSecondary"),
                make_frame_node(f"{prefix}-hero-cta", "row", "hug", "hug", 0, 16, [
                    make_frame_node(f"{prefix}-hero-primary", "row", "hug", "hug", 24, 12, [
                        make_text_node(f"{prefix}-hero-primary-text", "Start a project", "hug", "hug", 16, "surface", "fontWeightMedium")
                    ], "primary"),
                    make_frame_node(f"{prefix}-hero-secondary", "row", "hug", "hug", 24, 12, [
                        make_text_node(f"{prefix}-hero-secondary-text", "View our work →", "hug", "hug", 16, "textPrimary", "fontWeightMedium")
                    ])
                ])
            ]),
            make_frame_node(f"{prefix}-services", "column", "fill", "hug", 48, 32, [
                make_text_node(f"{prefix}-services-title", "What we do", "fill", 32, 28, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-services-grid", "row", "fill", "hug", 0, 24, [
                    make_frame_node(f"{prefix}-service-1", "column", "fill", "hug", 24, 16, [
                        make_rect_node(f"{prefix}-s1-icon", 48, 48, "primary"),
                        make_text_node(f"{prefix}-s1-title", "Product Strategy", "fill", 20, 18, "textPrimary", "fontWeightMedium"),
                        make_text_node(f"{prefix}-s1-desc", "Discovery, research, and roadmap planning to validate ideas before building.", "fill", 16, 14, "textSecondary")
                    ], "surface"),
                    make_frame_node(f"{prefix}-service-2", "column", "fill", "hug", 24, 16, [
                        make_rect_node(f"{prefix}-s2-icon", 48, 48, "primary"),
                        make_text_node(f"{prefix}-s2-title", "UI/UX Design", "fill", 20, 18, "textPrimary", "fontWeightMedium"),
                        make_text_node(f"{prefix}-s2-desc", "User-centered design systems, prototypes, and accessibility-first interfaces.", "fill", 16, 14, "textSecondary")
                    ], "surface"),
                    make_frame_node(f"{prefix}-service-3", "column", "fill", "hug", 24, 16, [
                        make_rect_node(f"{prefix}-s3-icon", 48, 48, "primary"),
                        make_text_node(f"{prefix}-s3-title", "Development", "fill", 20, 18, "textPrimary", "fontWeightMedium"),
                        make_text_node(f"{prefix}-s3-desc", "Modern web and mobile apps built with React, TypeScript, and native tooling.", "fill", 16, 14, "textSecondary")
                    ], "surface")
                ])
            ], "surfaceHover"),
            make_frame_node(f"{prefix}-footer", "row", "fill", "hug", 48, 24, [
                make_text_node(f"{prefix}-footer-copy", "© 2026 Studio. All rights reserved.", "hug", "hug", 14, "textMuted"),
                make_frame_node(f"{prefix}-footer-links", "row", "hug", "hug", 0, 24, [
                    make_text_node(f"{prefix}-fl-1", "Privacy", "hug", "hug", 14, "textMuted"),
                    make_text_node(f"{prefix}-fl-2", "Terms", "hug", "hug", 14, "textMuted"),
                    make_text_node(f"{prefix}-fl-3", "Twitter", "hug", "hug", 14, "textMuted"),
                    make_text_node(f"{prefix}-fl-4", "GitHub", "hug", "hug", 14, "textMuted")
                ])
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Home", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "services:default":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 0, 0, [
            make_frame_node(f"{prefix}-nav", "row", "fill", "hug", 24, 24, [
                make_text_node(f"{prefix}-logo", "Studio", "hug", "hug", 22, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-nav-links", "row", "hug", "hug", 0, 32, [
                    make_text_node(f"{prefix}-nav-1", "Services", "hug", "hug", 16, "primary", "fontWeightBold"),
                    make_text_node(f"{prefix}-nav-2", "Work", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-3", "About", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-4", "Contact", "hug", "hug", 16, "textSecondary")
                ])
            ], "surface"),
            make_frame_node(f"{prefix}-hero", "column", "fill", "hug", 48, 24, [
                make_text_node(f"{prefix}-hero-title", "Services", "fill", 48, 40, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-hero-desc", "End-to-end product development tailored to your stage and goals.", "fill", 20, 18, "textSecondary")
            ]),
            make_frame_node(f"{prefix}-services-detail", "column", "fill", "hug", 48, 32, [
                make_frame_node(f"{prefix}-service-1", "row", "fill", "hug", 32, 24, [
                    make_frame_node(f"{prefix}-s1-content", "column", "fill", "hug", 0, 12, [
                        make_text_node(f"{prefix}-s1-label", "01", "hug", "hug", 14, "primary", "fontWeightBold"),
                        make_text_node(f"{prefix}-s1-title", "Product Strategy", "fill", 28, 24, "textPrimary", "fontWeightBold"),
                        make_text_node(f"{prefix}-s1-desc", "We help you define what to build and why. Through workshops, user research, and competitive analysis, we validate assumptions and create a clear roadmap.", "fill", 18, 16, "textSecondary"),
                        make_frame_node(f"{prefix}-s1-deliverables", "row", "fill", "hug", 0, 16, [
                            make_text_node(f"{prefix}-s1-d1", "• Discovery workshops", "hug", "hug", 14, "textSecondary"),
                            make_text_node(f"{prefix}-s1-d2", "• User research", "hug", "hug", 14, "textSecondary"),
                            make_text_node(f"{prefix}-s1-d3", "• Product roadmap", "hug", "hug", 14, "textSecondary")
                        ])
                    ]),
                    make_rect_node(f"{prefix}-s1-img", 320, 200, "surfaceHover")
                ], "surface"),
                make_frame_node(f"{prefix}-service-2", "row", "fill", "hug", 32, 24, [
                    make_rect_node(f"{prefix}-s2-img", 320, 200, "surfaceHover"),
                    make_frame_node(f"{prefix}-s2-content", "column", "fill", "hug", 0, 12, [
                        make_text_node(f"{prefix}-s2-label", "02", "hug", "hug", 14, "primary", "fontWeightBold"),
                        make_text_node(f"{prefix}-s2-title", "UI/UX Design", "fill", 28, 24, "textPrimary", "fontWeightBold"),
                        make_text_node(f"{prefix}-s2-desc", "Design systems, interactive prototypes, and production-ready interfaces. We design for accessibility, responsiveness, and developer handoff from day one.", "fill", 18, 16, "textSecondary"),
                        make_frame_node(f"{prefix}-s2-deliverables", "row", "fill", "hug", 0, 16, [
                            make_text_node(f"{prefix}-s2-d1", "• Design systems", "hug", "hug", 14, "textSecondary"),
                            make_text_node(f"{prefix}-s2-d2", "• Prototypes", "hug", "hug", 14, "textSecondary"),
                            make_text_node(f"{prefix}-s2-d3", "• Accessibility audit", "hug", "hug", 14, "textSecondary")
                        ])
                    ])
                ], "surface"),
                make_frame_node(f"{prefix}-service-3", "row", "fill", "hug", 32, 24, [
                    make_frame_node(f"{prefix}-s3-content", "column", "fill", "hug", 0, 12, [
                        make_text_node(f"{prefix}-s3-label", "03", "hug", "hug", 14, "primary", "fontWeightBold"),
                        make_text_node(f"{prefix}-s3-title", "Development", "fill", 28, 24, "textPrimary", "fontWeightBold"),
                        make_text_node(f"{prefix}-s3-desc", "Full-stack development with React, Next.js, TypeScript, and Node.js. Clean architecture, automated testing, and CI/CD pipelines included.", "fill", 18, 16, "textSecondary"),
                        make_frame_node(f"{prefix}-s3-deliverables", "row", "fill", "hug", 0, 16, [
                            make_text_node(f"{prefix}-s3-d1", "• Web applications", "hug", "hug", 14, "textSecondary"),
                            make_text_node(f"{prefix}-s3-d2", "• Mobile apps", "hug", "hug", 14, "textSecondary"),
                            make_text_node(f"{prefix}-s3-d3", "• DevOps & CI/CD", "hug", "hug", 14, "textSecondary")
                        ])
                    ]),
                    make_rect_node(f"{prefix}-s3-img", 320, 200, "surfaceHover")
                ], "surface")
            ]),
            make_frame_node(f"{prefix}-footer", "row", "fill", "hug", 48, 24, [
                make_text_node(f"{prefix}-footer-copy", "© 2026 Studio. All rights reserved.", "hug", "hug", 14, "textMuted")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Services", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "contact:default":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 0, 0, [
            make_frame_node(f"{prefix}-nav", "row", "fill", "hug", 24, 24, [
                make_text_node(f"{prefix}-logo", "Studio", "hug", "hug", 22, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-nav-links", "row", "hug", "hug", 0, 32, [
                    make_text_node(f"{prefix}-nav-1", "Services", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-2", "Work", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-3", "About", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-4", "Contact", "hug", "hug", 16, "primary", "fontWeightBold")
                ])
            ], "surface"),
            make_frame_node(f"{prefix}-hero", "column", "fill", "hug", 48, 24, [
                make_text_node(f"{prefix}-hero-title", "Let's work together", "fill", 48, 40, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-hero-desc", "Tell us about your project. We'll get back within 24 hours.", "fill", 20, 18, "textSecondary")
            ]),
            make_frame_node(f"{prefix}-form", "column", "fill", "hug", 48, 24, [
                make_frame_node(f"{prefix}-form-row", "row", "fill", "hug", 0, 24, [
                    make_frame_node(f"{prefix}-name-field", "column", "fill", "hug", 0, 8, [
                        make_text_node(f"{prefix}-name-label", "Name *", "fill", 14, 12, "textSecondary", "fontWeightMedium"),
                        make_frame_node(f"{prefix}-name-input", "row", "fill", 48, 0, 0, [], "surface")
                    ]),
                    make_frame_node(f"{prefix}-email-field", "column", "fill", "hug", 0, 8, [
                        make_text_node(f"{prefix}-email-label", "Email *", "fill", 14, 12, "textSecondary", "fontWeightMedium"),
                        make_frame_node(f"{prefix}-email-input", "row", "fill", 48, 0, 0, [], "surface")
                    ])
                ]),
                make_frame_node(f"{prefix}-company-field", "column", "fill", "hug", 0, 8, [
                    make_text_node(f"{prefix}-company-label", "Company", "fill", 14, 12, "textSecondary", "fontWeightMedium"),
                    make_frame_node(f"{prefix}-company-input", "row", "fill", 48, 0, 0, [], "surface")
                ]),
                make_frame_node(f"{prefix}-message-field", "column", "fill", "hug", 0, 8, [
                    make_text_node(f"{prefix}-message-label", "Project details *", "fill", 14, 12, "textSecondary", "fontWeightMedium"),
                    make_frame_node(f"{prefix}-message-input", "row", "fill", 160, 0, 0, [], "surface")
                ]),
                make_frame_node(f"{prefix}-budget-field", "column", "fill", "hug", 0, 8, [
                    make_text_node(f"{prefix}-budget-label", "Budget range", "fill", 14, 12, "textSecondary", "fontWeightMedium"),
                    make_frame_node(f"{prefix}-budget-select", "row", "fill", "hug", 8, 8, [
                        make_text_node(f"{prefix}-budget-opt", "$25k - $50k ▼", "hug", "hug", 14, "textSecondary")
                    ], "surfaceHover")
                ]),
                make_frame_node(f"{prefix}-submit-row", "row", "fill", "hug", 0, 16, [
                    make_frame_node(f"{prefix}-submit-btn", "row", "hug", "hug", 24, 12, [
                        make_text_node(f"{prefix}-submit-text", "Send message", "hug", "hug", 16, "surface", "fontWeightMedium")
                    ], "primary")
                ])
            ], "surfaceHover"),
            make_frame_node(f"{prefix}-footer", "row", "fill", "hug", 48, 24, [
                make_text_node(f"{prefix}-footer-copy", "© 2026 Studio. All rights reserved.", "hug", "hug", 14, "textMuted")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Contact", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "contact:validation":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 0, 0, [
            make_frame_node(f"{prefix}-nav", "row", "fill", "hug", 24, 24, [
                make_text_node(f"{prefix}-logo", "Studio", "hug", "hug", 22, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-nav-links", "row", "hug", "hug", 0, 32, [
                    make_text_node(f"{prefix}-nav-1", "Services", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-2", "Work", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-3", "About", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-4", "Contact", "hug", "hug", 16, "primary", "fontWeightBold")
                ])
            ], "surface"),
            make_frame_node(f"{prefix}-hero", "column", "fill", "hug", 48, 24, [
                make_text_node(f"{prefix}-hero-title", "Let's work together", "fill", 48, 40, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-hero-desc", "Tell us about your project. We'll get back within 24 hours.", "fill", 20, 18, "textSecondary")
            ]),
            make_frame_node(f"{prefix}-form", "column", "fill", "hug", 48, 24, [
                make_frame_node(f"{prefix}-error-banner", "row", "fill", "hug", 12, 8, [
                    make_rect_node(f"{prefix}-error-icon", 20, 20, "error"),
                    make_text_node(f"{prefix}-error-text", "Please fix the errors below", "fill", 16, 14, "error", "fontWeightMedium")
                ], "error"),
                make_frame_node(f"{prefix}-form-row", "row", "fill", "hug", 0, 24, [
                    make_frame_node(f"{prefix}-name-field", "column", "fill", "hug", 0, 8, [
                        make_text_node(f"{prefix}-name-label", "Name *", "fill", 14, 12, "textSecondary", "fontWeightMedium"),
                        make_frame_node(f"{prefix}-name-input", "row", "fill", 48, 0, 0, [], "surface"),
                        make_text_node(f"{prefix}-name-error", "This field is required", "fill", 14, 12, "error")
                    ]),
                    make_frame_node(f"{prefix}-email-field", "column", "fill", "hug", 0, 8, [
                        make_text_node(f"{prefix}-email-label", "Email *", "fill", 14, 12, "textSecondary", "fontWeightMedium"),
                        make_frame_node(f"{prefix}-email-input", "row", "fill", 48, 0, 0, [], "surface")
                    ])
                ]),
                make_frame_node(f"{prefix}-company-field", "column", "fill", "hug", 0, 8, [
                    make_text_node(f"{prefix}-company-label", "Company", "fill", 14, 12, "textSecondary", "fontWeightMedium"),
                    make_frame_node(f"{prefix}-company-input", "row", "fill", 48, 0, 0, [], "surface")
                ]),
                make_frame_node(f"{prefix}-message-field", "column", "fill", "hug", 0, 8, [
                    make_text_node(f"{prefix}-message-label", "Project details *", "fill", 14, 12, "textSecondary", "fontWeightMedium"),
                    make_frame_node(f"{prefix}-message-input", "row", "fill", 160, 0, 0, [], "surface"),
                    make_text_node(f"{prefix}-message-error", "Please describe your project", "fill", 14, 12, "error")
                ]),
                make_frame_node(f"{prefix}-budget-field", "column", "fill", "hug", 0, 8, [
                    make_text_node(f"{prefix}-budget-label", "Budget range", "fill", 14, 12, "textSecondary", "fontWeightMedium"),
                    make_frame_node(f"{prefix}-budget-select", "row", "fill", "hug", 8, 8, [
                        make_text_node(f"{prefix}-budget-opt", "$25k - $50k ▼", "hug", "hug", 14, "textSecondary")
                    ], "surfaceHover")
                ]),
                make_frame_node(f"{prefix}-submit-row", "row", "fill", "hug", 0, 16, [
                    make_frame_node(f"{prefix}-submit-btn", "row", "hug", "hug", 24, 12, [
                        make_text_node(f"{prefix}-submit-text", "Send message", "hug", "hug", 16, "surface", "fontWeightMedium")
                    ], "primary")
                ])
            ], "surfaceHover"),
            make_frame_node(f"{prefix}-footer", "row", "fill", "hug", 48, 24, [
                make_text_node(f"{prefix}-footer-copy", "© 2026 Studio. All rights reserved.", "hug", "hug", 14, "textMuted")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Contact Validation", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "contact:simulated":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 0, 0, [
            make_frame_node(f"{prefix}-nav", "row", "fill", "hug", 24, 24, [
                make_text_node(f"{prefix}-logo", "Studio", "hug", "hug", 22, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-nav-links", "row", "hug", "hug", 0, 32, [
                    make_text_node(f"{prefix}-nav-1", "Services", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-2", "Work", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-3", "About", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-4", "Contact", "hug", "hug", 16, "primary", "fontWeightBold")
                ])
            ], "surface"),
            make_frame_node(f"{prefix}-hero", "column", "fill", "hug", 48, 24, [
                make_text_node(f"{prefix}-hero-title", "Message sent!", "fill", 48, 40, "success", "fontWeightBold"),
                make_text_node(f"{prefix}-hero-desc", "Thanks for reaching out. We'll review your project and get back to you within 24 hours.", "fill", 20, 18, "textSecondary")
            ]),
            make_frame_node(f"{prefix}-confirmation", "column", "fill", "hug", 48, 24, [
                make_rect_node(f"{prefix}-check-icon", 80, 80, "success"),
                make_text_node(f"{prefix}-confirm-title", "Your message has been received", "fill", 24, 20, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-confirm-details", "A copy has been sent to your email for reference.", "fill", 16, 14, "textMuted"),
                make_frame_node(f"{prefix}-back-btn", "row", "hug", "hug", 24, 12, [
                    make_text_node(f"{prefix}-back-text", "Back to home", "hug", "hug", 16, "surface", "fontWeightMedium")
                ], "primary")
            ], "surfaceHover"),
            make_frame_node(f"{prefix}-footer", "row", "fill", "hug", 48, 24, [
                make_text_node(f"{prefix}-footer-copy", "© 2026 Studio. All rights reserved.", "hug", "hug", 14, "textMuted")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "Contact Simulated", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    elif state_id == "page:not-found":
        root = make_frame_node(f"{prefix}-root", "column", width, "fill", 0, 0, [
            make_frame_node(f"{prefix}-nav", "row", "fill", "hug", 24, 24, [
                make_text_node(f"{prefix}-logo", "Studio", "hug", "hug", 22, "textPrimary", "fontWeightBold"),
                make_frame_node(f"{prefix}-nav-links", "row", "hug", "hug", 0, 32, [
                    make_text_node(f"{prefix}-nav-1", "Services", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-2", "Work", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-3", "About", "hug", "hug", 16, "textSecondary"),
                    make_text_node(f"{prefix}-nav-4", "Contact", "hug", "hug", 16, "textSecondary")
                ])
            ], "surface"),
            make_frame_node(f"{prefix}-notfound", "column", "fill", "fill", 48, 24, [
                make_text_node(f"{prefix}-404", "404", "hug", "hug", 96, "textMuted", "fontWeightBold"),
                make_text_node(f"{prefix}-nf-title", "Page not found", "fill", 32, 28, "textPrimary", "fontWeightBold"),
                make_text_node(f"{prefix}-nf-desc", "Sorry, we couldn't find the page you're looking for. It might have been moved or doesn't exist.", "fill", 20, 18, "textSecondary"),
                make_frame_node(f"{prefix}-nf-btn", "row", "hug", "hug", 24, 12, [
                    make_text_node(f"{prefix}-nf-btn-text", "Go home", "hug", "hug", 16, "surface", "fontWeightMedium")
                ], "primary")
            ]),
            make_frame_node(f"{prefix}-footer", "row", "fill", "hug", 48, 24, [
                make_text_node(f"{prefix}-footer-copy", "© 2026 Studio. All rights reserved.", "hug", "hug", 14, "textMuted")
            ])
        ], "surface")
        pages.append(make_page_node(f"{prefix}-page", "404 Not Found", f"{prefix}-root", nodes=flatten_tree(root, width), ordered_root_ids=[f"{prefix}-root"]))

    return pages


def generate_standin_pages(brief_id, state_id, width, prefix):
    """Generate stand-in pages for holdout briefs (18 briefs)"""
    root = make_frame_node(f"{prefix}-root", "column", width, "hug", 24, 16, [
        make_text_node(f"{prefix}-title", f"{brief_id} — {state_id}", "fill", 28, 24, "textPrimary", "fontWeightBold"),
        make_text_node(f"{prefix}-standin-notice", "⚠ STAND-IN FIXTURE", "fill", 18, 14, "warning", "fontWeightBold"),
        make_text_node(f"{prefix}-desc", "This is a synthetic stand-in fixture for a holdout brief.", "fill", 16, 14, "textSecondary"),
        make_text_node(f"{prefix}-scope", f"Brief: {brief_id} (holdout) | State: {state_id} | Width: {width}px", "fill", 14, 12, "textMuted"),
        make_text_node(f"{prefix}-note", "Pilot briefs (F01-1, F02-1, F03-1, F04-1, F05-1, F06-1) have full semantic fixtures. Holdout briefs use stand-ins pending C6-07 blind benchmark.", "fill", 14, 12, "textMuted")
    ], "surface")
    return [make_page_node(f"{prefix}-page", f"{state_id} (stand-in)", f"{prefix}-root")]


def main():
    """Main entry point - generate all fixtures."""
    output_dir = Path(__file__).parent
    fixtures_dir = output_dir / "generated"
    fixtures_dir.mkdir(exist_ok=True)

    # Load oracle to get all briefs and states
    oracle_path = output_dir.parent / "oracle.json"
    with open(oracle_path) as f:
        oracle = json.load(f)

    briefs = oracle["oracle"]["briefs"]
    widths = [320, 390, 768, 1440]

    manifest = {
        "schemaVersion": 1,
        "generatedAt": "2026-12-17T10:05:12Z",
        "fixtures": []
    }

    for brief_id, brief_data in briefs.items():
        split = brief_data["split"]
        states = brief_data["states"]
        is_pilot = brief_id in PILOT_BRIEFS
        is_standin = not is_pilot

        for state_id, state_info in states.items():
            if not state_info["required"]:
                continue

            for width in widths:
                desc = f"{brief_id} {state_id} at {width}px"
                if is_standin:
                    desc += " [STAND-IN: holdout brief, not pilot]"

                doc = generate_fixture_document(brief_id, state_id, width, desc, is_standin=is_standin)

                json_content = json.dumps(doc, ensure_ascii=False, separators=(',', ':'))
                content_bytes = len(json_content.encode('utf-8'))
                sha256 = compute_sha256(json_content)

                safe_state = state_id.replace(':', '-')
                filename = f"{brief_id}_{safe_state}_{width}px.json"
                filepath = fixtures_dir / filename

                with open(filepath, 'w', encoding='utf-8') as f:
                    f.write(json_content)

                manifest["fixtures"].append({
                    "briefId": brief_id,
                    "stateId": state_id,
                    "width": width,
                    "split": split,
                    "filename": filename,
                    "sha256": sha256,
                    "bytes": content_bytes,
                    "isStandin": is_standin
                })

                print(f"Generated: {filename} ({content_bytes} bytes, sha256={sha256[:16]}...) {'[STAND-IN]' if is_standin else '[PILOT]'}")

    # Write manifest
    manifest_path = output_dir / "fixtures-manifest.json"
    with open(manifest_path, 'w') as f:
        json.dump(manifest, f, indent=2)

    print(f"\nManifest written to {manifest_path}")
    print(f"Total fixtures: {len(manifest['fixtures'])}")
    pilot_count = sum(1 for f in manifest['fixtures'] if not f.get('isStandin', True))
    standin_count = sum(1 for f in manifest['fixtures'] if f.get('isStandin', False))
    print(f"Pilot fixtures: {pilot_count} (6 briefs)")
    print(f"Stand-in fixtures: {standin_count} (18 briefs)")

if __name__ == "__main__":
    main()
