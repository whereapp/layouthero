#!/usr/bin/env bash
# C5-02 — regenerate all evidence. Every step exits non-zero on failure.
set -euo pipefail
cd "$(dirname "$0")/../.."

echo "== C5-02: SBOM =="
node scripts/c5-02/generate-sbom.mjs

echo "== C5-02: privacy & cost (suites + restore drill + cost sample) =="
node scripts/c5-02/privacy-cost-report.mjs

echo "== C5-02: optional self-host Docker drill =="
node scripts/c5-02/selfhost-drill.mjs

echo "== C5-02: all evidence regenerated =="
