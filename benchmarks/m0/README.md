# M0 baseline — experimental, not production
Original dependency-free Node script; run from this directory:
```sh
node spike.mjs
python browser_check.py
```
Node v22.16.0; Python Playwright and /usr/bin/chromium required for the second command (adapt executable_path on another machine). Browser uses a synthetic, trusted SVG only and --no-sandbox for this isolated container test; do not use that flag for untrusted inputs. Generated SVG/geometry/screenshot are ignored. The baseline uses 20 frames, 120 cards and 500 derived rectangles/text elements, fixed-height cards and approximate monospace wrapping. It compares geometry to SVG getBBox of the explicit text bounds rectangle, not glyph bounds or pixels. The single hit test and explicit inverse text command are not a full command engine, undo stack, permission system or nested Flex implementation. No real GPU/render time measured. 100 samples after one warm-up, p50/p95 of geometry + SVG serialization only, no disk/browser rendering included. CPU Intel Xeon Platinum 8573C, Linux x64, 5 visible CPUs, Chromium 144.0.7559.96. Timing varies by environment. Recorded actual results in results.json and browser-results.txt. Original local source SHA256: spike.mjs f26c404f39f375a030a63f7d164d73ef3a646ab322fafda4d3a8de758f89e9ca; browser_check.py 0d8bb46da2a2ed622a2d0bf13367a9aaa8d04686a04f589a0fdbba1887cb0c2e.

OpenPencil was not installed or benchmarked: npm view @open-pencil/core version --fetch-retries=0 --fetch-timeout=5000 returned EAI_AGAIN (DNS registry.npmjs.org). See [M0 audit](../../docs/adr/0001-engine-evaluation.md).

## Follow-up — 2026-12-16
The prior DNS failure is historical. See [OpenPencil executable candidate benchmark](openpencil/README.md) for the later locked runtime, geometry/PNG evidence, security mitigation and dependency inventory. This historical original spike remains unchanged. M0 production gate is still open; see updated ADR.
