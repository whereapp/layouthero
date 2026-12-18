#!/usr/bin/env python3
"""Repeatable C1-04 evidence collector for text/shape fidelity, font diagnostics, and native/WASM diff."""

from __future__ import annotations

import hashlib
import json
import os
import struct
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
BIN_PATH = REPO / "target/release/lh-adapter"
WASM_PATH = REPO / "target/wasm32-unknown-unknown/release/lh_adapter.wasm"
FONT_PATH = REPO / "benchmarks/native/text/fonts/Inter-Regular.ttf"
OFL_PATH = REPO / "benchmarks/native/text/fonts/OFL.txt"
EXPECTED_FONT_SHA256 = "64f8be6e55c37e32ef03da99714bf3aa58b8f2099bfe4f759a7578e3b8291123"

HEBREW_FONT_PATH = REPO / "benchmarks/native/text/fonts/NotoSansHebrew-Regular.ttf"
HEBREW_OFL_PATH = REPO / "benchmarks/native/text/fonts/NotoSansHebrew-OFL.txt"
EXPECTED_HEBREW_SHA256 = "cdefaf8efd47045f6820928eba84db5bed7557539328952b5f828315485e02ee"

ARABIC_FONT_PATH = REPO / "benchmarks/native/text/fonts/Amiri-Regular.ttf"
ARABIC_OFL_PATH = REPO / "benchmarks/native/text/fonts/Amiri-OFL.txt"
EXPECTED_ARABIC_SHA256 = "72b2702e947f423f5e553224d4bb6f5e32bfbda230a42cad2830b052de24245f"


def parse_cmap(font_bytes: bytes):
    num_tables = struct.unpack(">H", font_bytes[4:6])[0]
    tables = {}
    for i in range(num_tables):
        off = 12 + i * 16
        tag = font_bytes[off : off + 4].decode("ascii")
        t_off, t_len = struct.unpack(">II", font_bytes[off + 8 : off + 16])
        tables[tag] = (t_off, t_len)
    cmap_off, _ = tables["cmap"]
    num_sub = struct.unpack(">H", font_bytes[cmap_off + 2 : cmap_off + 4])[0]
    fmt12 = None
    fmt4 = None
    for i in range(num_sub):
        rel_off = struct.unpack(">I", font_bytes[cmap_off + 4 + i * 8 + 4 : cmap_off + 4 + i * 8 + 8])[0]
        sub_off = cmap_off + rel_off
        fmt = struct.unpack(">H", font_bytes[sub_off : sub_off + 2])[0]
        if fmt == 12 and fmt12 is None:
            fmt12 = sub_off
        elif fmt == 4 and fmt4 is None:
            fmt4 = sub_off
    if fmt12 is not None:
        n_groups = struct.unpack(">I", font_bytes[fmt12 + 12 : fmt12 + 16])[0]
        groups = [
            struct.unpack(">III", font_bytes[fmt12 + 16 + i * 12 : fmt12 + 28 + i * 12])
            for i in range(n_groups)
        ]

        def lookup(ch: str) -> int:
            cp = ord(ch)
            for s, e, g in groups:
                if s <= cp <= e:
                    return g + (cp - s)
            return 0

        return lookup
    if fmt4 is not None:
        seg_count = struct.unpack(">H", font_bytes[fmt4 + 6 : fmt4 + 8])[0] // 2
        end_off = fmt4 + 14
        start_off = end_off + seg_count * 2 + 2
        delta_off = start_off + seg_count * 2
        range_off = delta_off + seg_count * 2
        ends = struct.unpack(f">{seg_count}H", font_bytes[end_off : end_off + seg_count * 2])
        starts = struct.unpack(f">{seg_count}H", font_bytes[start_off : start_off + seg_count * 2])
        deltas = struct.unpack(f">{seg_count}h", font_bytes[delta_off : delta_off + seg_count * 2])
        ranges = struct.unpack(f">{seg_count}H", font_bytes[range_off : range_off + seg_count * 2])

        def lookup4(ch: str) -> int:
            cp = ord(ch)
            if cp > 0xFFFF:
                return 0
            for idx in range(seg_count):
                if starts[idx] <= cp <= ends[idx]:
                    if ranges[idx] == 0:
                        return (cp + deltas[idx]) & 0xFFFF
                    ptr = range_off + idx * 2 + ranges[idx] + (cp - starts[idx]) * 2
                    gid = struct.unpack(">H", font_bytes[ptr : ptr + 2])[0]
                    return 0 if gid == 0 else (gid + deltas[idx]) & 0xFFFF
            return 0

        return lookup4
    raise RuntimeError("Font missing cmap format 12 or format 4 subtable")


def run_text_probe(name: str, chars: str, width: int = 160, height: int = 48, font_size: float = 16.0, tx: float = 8.0, ty: float = 8.0, tw: float = 144.0, th: float = 32.0):
    doc = {
        "manifest": {
            "format_version": 1,
            "document_id": f"doc-probe-{name}",
            "project_id": f"proj-probe-{name}",
            "title": name,
            "created_at": "2026-12-17T00:00:00Z",
            "updated_at": "2026-12-17T00:00:00Z",
            "pages": [
                {
                    "id": "p1",
                    "name": "Probe",
                    "nodes": [
                        {
                            "id": "canvas",
                            "kind": "frame",
                            "name": "Canvas",
                            "parent_id": None,
                            "children": ["t"],
                            "visible": True,
                            "locked": False,
                            "geometry": {"x": 0.0, "y": 0.0, "width": float(width), "height": float(height), "rotation": 0.0},
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": {"solid": {"r": 255, "g": 255, "b": 255, "a": 255}},
                            "asset_ref": None,
                            "component_ref": None,
                            "overrides": {},
                            "semantic_role": None,
                        },
                        {
                            "id": "t",
                            "kind": "text",
                            "name": "Text",
                            "parent_id": "canvas",
                            "children": [],
                            "visible": True,
                            "locked": False,
                            "geometry": {"x": tx, "y": ty, "width": tw, "height": th, "rotation": 0.0},
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": {"solid": {"r": 0, "g": 0, "b": 0, "a": 255}},
                            "asset_ref": None,
                            "component_ref": None,
                            "overrides": {},
                            "semantic_role": None,
                            "text": {"characters": chars, "font_size": font_size, "font_id": "inter-regular-4.0"},
                        },
                    ],
                    "ordered_root_ids": ["canvas"],
                }
            ],
            "active_branch": None,
            "revision": 1,
        },
        "tokens": [],
        "components": [],
    }
    with tempfile.TemporaryDirectory() as td:
        dp = os.path.join(td, "doc.json")
        rp = os.path.join(td, "out.rgba")
        sp = os.path.join(td, "scene.json")
        Path(dp).write_text(json.dumps(doc), encoding="utf-8")
        res = subprocess.run(
            [
                str(BIN_PATH),
                "project",
                "--document",
                dp,
                "--width",
                str(width),
                "--height",
                str(height),
                "--profile",
                "shapes",
                "--rgba",
                rp,
                "--scene",
                sp,
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        rgba = Path(rp).read_bytes()
        scene = json.loads(Path(sp).read_text(encoding="utf-8"))
        xs, ys = [], []
        for y in range(height):
            for x in range(width):
                i = (y * width + x) * 4
                if rgba[i] < 128:
                    xs.append(x)
                    ys.append(y)
        return {
            "name": name,
            "characters": chars,
            "codepoints": [f"U+{ord(c):04X}" for c in chars],
            "box": {"x": tx, "y": ty, "width": tw, "height": th},
            "painted": scene["nodes"][1]["painted"],
            "diagnostics": scene["diagnostics"],
            "inkPixels": len(xs),
            "inkBbox": [min(xs), min(ys), max(xs), max(ys)] if xs else None,
            "rgbaBytes": rgba,
        }


def main() -> None:
    font_bytes = FONT_PATH.read_bytes()
    font_sha256 = hashlib.sha256(font_bytes).hexdigest()
    if font_sha256 != EXPECTED_FONT_SHA256:
        raise RuntimeError(f"Font SHA-256 mismatch: {font_sha256} != {EXPECTED_FONT_SHA256}")
    lookup = parse_cmap(font_bytes)

    heb_bytes = HEBREW_FONT_PATH.read_bytes()
    heb_sha256 = hashlib.sha256(heb_bytes).hexdigest()
    if heb_sha256 != EXPECTED_HEBREW_SHA256:
        raise RuntimeError(f"Hebrew font SHA-256 mismatch: {heb_sha256} != {EXPECTED_HEBREW_SHA256}")
    heb_lookup = parse_cmap(heb_bytes)

    arb_bytes = ARABIC_FONT_PATH.read_bytes()
    arb_sha256 = hashlib.sha256(arb_bytes).hexdigest()
    if arb_sha256 != EXPECTED_ARABIC_SHA256:
        raise RuntimeError(f"Arabic font SHA-256 mismatch: {arb_sha256} != {EXPECTED_ARABIC_SHA256}")
    arb_lookup = parse_cmap(arb_bytes)

    cmap_checks = {
        "polish_lower": {ch: lookup(ch) for ch in "ąćęłńóśźż"},
        "polish_upper": {ch: lookup(ch) for ch in "ĄĆĘŁŃÓŚŹŻ"},
        "combining_marks": {f"U+{ord(ch):04X}": lookup(ch) for ch in "\u0328\u0301\u0307"},
        "combining_stroke_u0335": {"U+0335": lookup("\u0335")},
        "hebrew_shalom_primary_inter": {ch: lookup(ch) for ch in "שלום"},
        "hebrew_shalom_fallback_noto": {ch: heb_lookup(ch) for ch in "שלום"},
        "arabic_marhaba_primary_inter": {ch: lookup(ch) for ch in "مرحبا"},
        "arabic_marhaba_fallback_amiri": {ch: arb_lookup(ch) for ch in "مرحبا"},
    }

    nfc = run_text_probe("polish_nfc", "ąćęńóśźż", width=160, height=40, font_size=16.0)
    nfd = run_text_probe("polish_nfd", "a\u0328c\u0301e\u0328n\u0301o\u0301s\u0301z\u0301z\u0307", width=160, height=40, font_size=16.0)
    nfc_vs_nfd_byte_identical = nfc["rgbaBytes"] == nfd["rgbaBytes"]
    nfc_vs_nfd_diff_pixels = sum(
        1
        for i in range(0, len(nfc["rgbaBytes"]), 4)
        if nfc["rgbaBytes"][i : i + 4] != nfd["rgbaBytes"][i : i + 4]
    )

    hebrew = run_text_probe("rtl_hebrew", "שלום", width=120, height=44, font_size=20.0, tx=8.0, ty=8.0, tw=104.0, th=28.0)
    arabic = run_text_probe("rtl_arabic", "مرحبا", width=140, height=44, font_size=20.0, tx=8.0, ty=8.0, tw=124.0, th=28.0)
    rlo_abc = run_text_probe("rtl_rlo_abc", "\u202Eabc\u202C", width=100, height=40, font_size=18.0)
    rle_mixed = run_text_probe("rtl_rle_12_abc_34", "\u202B12 abc 34\u202C", width=140, height=40, font_size=18.0)
    ltr_12_abc_34 = run_text_probe("ltr_12_abc_34", "12 abc 34", width=140, height=40, font_size=18.0)
    rle_vs_ltr_identical = rle_mixed["rgbaBytes"] == ltr_12_abc_34["rgbaBytes"]

    rlm_mixed = run_text_probe("rtl_rlm_12_abc_34", "\u200F12 abc 34", width=140, height=40, font_size=18.0)
    rlm_vs_ltr_identical = rlm_mixed["rgbaBytes"] == ltr_12_abc_34["rgbaBytes"]

    hebrew_mixed = run_text_probe("rtl_hebrew_12_abc_34", "שלום 12 abc 34", width=180, height=44, font_size=18.0, tx=8.0, ty=8.0, tw=164.0, th=28.0)
    arabic_mixed = run_text_probe("rtl_arabic_12_abc_34", "مرحبا 12 abc 34", width=180, height=44, font_size=18.0, tx=8.0, ty=8.0, tw=164.0, th=28.0)
    missing_glyph = run_text_probe("missing_glyph_snowman_han", "Hi \u2603 漢字", width=160, height=44, font_size=18.0)

    narrow_wrap = run_text_probe("ltr_narrow_box_wrap", "AAAA BBBB", width=120, height=56, font_size=18.0, tx=4.0, ty=4.0, tw=50.0, th=48.0)
    rtl_narrow_wrap = run_text_probe("rtl_narrow_box_wrap", "שלום עולם", width=120, height=56, font_size=18.0, tx=4.0, ty=4.0, tw=55.0, th=48.0)

    def strip_bytes(d):
        return {k: v for k, v in d.items() if k != "rgbaBytes"}

    summary = {
        "slice": "C1-04",
        "font": {
            "id": "inter-regular-4.0",
            "path": str(FONT_PATH.relative_to(REPO)),
            "license": "OFL-1.1",
            "noticePath": str(OFL_PATH.relative_to(REPO)),
            "noticeExists": OFL_PATH.exists(),
            "sha256": font_sha256,
            "sha256MatchesPinned": font_sha256 == EXPECTED_FONT_SHA256,
            "pinnedFallbacks": [
                {
                    "id": "noto-sans-hebrew-3.001",
                    "path": str(HEBREW_FONT_PATH.relative_to(REPO)),
                    "license": "OFL-1.1",
                    "noticePath": str(HEBREW_OFL_PATH.relative_to(REPO)),
                    "noticeExists": HEBREW_OFL_PATH.exists(),
                    "sha256": heb_sha256,
                    "sha256MatchesPinned": heb_sha256 == EXPECTED_HEBREW_SHA256,
                },
                {
                    "id": "amiri-regular-1.001",
                    "path": str(ARABIC_FONT_PATH.relative_to(REPO)),
                    "license": "OFL-1.1",
                    "noticePath": str(ARABIC_OFL_PATH.relative_to(REPO)),
                    "noticeExists": ARABIC_OFL_PATH.exists(),
                    "sha256": arb_sha256,
                    "sha256MatchesPinned": arb_sha256 == EXPECTED_ARABIC_SHA256,
                },
            ],
            "cmapGlyphIds": cmap_checks,
        },
        "probes": {
            "polishNfcVsNfd": {
                "nfc": strip_bytes(nfc),
                "nfd": strip_bytes(nfd),
                "rgbaByteIdentical": nfc_vs_nfd_byte_identical,
                "diffPixelCount": nfc_vs_nfd_diff_pixels,
            },
            "rtlAndMissingGlyphs": {
                "hebrew": strip_bytes(hebrew),
                "arabic": strip_bytes(arabic),
                "rloOverrideReversal": strip_bytes(rlo_abc),
                "rleMixedDigitsLatin": strip_bytes(rle_mixed),
                "rlmMixedDigitsLatin": strip_bytes(rlm_mixed),
                "ltrMixedDigitsLatin": strip_bytes(ltr_12_abc_34),
                "rleMatchesLtrByteIdentical": rle_vs_ltr_identical,
                "rlmMatchesLtrByteIdentical": rlm_vs_ltr_identical,
                "hebrewMixedDigitsLatin": strip_bytes(hebrew_mixed),
                "arabicMixedDigitsLatin": strip_bytes(arabic_mixed),
                "missingGlyphProbe": strip_bytes(missing_glyph),
            },
            "narrowWrapCheck": strip_bytes(narrow_wrap),
            "rtlNarrowWrapCheck": strip_bytes(rtl_narrow_wrap),
        },
    }
    (HERE / "text-fixtures-summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Verify PNG/RGBA diff artifacts written by parity.test.ts
    native_png = (HERE / "native.png").read_bytes()
    node_png = (HERE / "node-wasm.png").read_bytes()
    browser_png = (HERE / "browser.png").read_bytes()
    parity = json.loads((HERE / "parity.json").read_text(encoding="utf-8"))
    diff_report = {
        "slice": "C1-04",
        "nativeBinExists": BIN_PATH.exists(),
        "wasmExists": WASM_PATH.exists(),
        "nativePngBytes": len(native_png),
        "nodeWasmPngBytes": len(node_png),
        "browserWasmPngBytes": len(browser_png),
        "nativePngSha256": hashlib.sha256(native_png).hexdigest(),
        "nodeWasmPngSha256": hashlib.sha256(node_png).hexdigest(),
        "browserWasmPngSha256": hashlib.sha256(browser_png).hexdigest(),
        "pngByteIdenticalAllThree": native_png == node_png == browser_png,
        "maxAbsChannelDelta": parity["maxAbsChannelDelta"],
        "maxAbsGeometryDeltaCssPx": parity["maxAbsGeometryDeltaCssPx"],
        "layoutContentHash": parity["layoutContentHash"],
        "chromium": parity["chromium"],
    }
    (HERE / "diff.json").write_text(json.dumps(diff_report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("Wrote text-fixtures-summary.json and diff.json successfully.")


if __name__ == "__main__":
    main()
