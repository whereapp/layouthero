#!/usr/bin/env bash
set -euo pipefail

evidence_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_dir=$(cd -- "$evidence_dir/../../../.." && pwd)
scratch_dir=$(mktemp -d)
trap 'rm -rf -- "$scratch_dir"' EXIT

mkdir -p "$scratch_dir/benchmarks/native" "$scratch_dir/docs/competitive/evidence/C0-03"
cp -R "$repo_dir/benchmarks/native/core" "$repo_dir/benchmarks/native/commands" "$scratch_dir/benchmarks/native/"
cp -R "$evidence_dir/rust-slice" "$scratch_dir/docs/competitive/evidence/C0-03/"
cp "$repo_dir/Cargo.lock" "$scratch_dir/Cargo.lock"
cp "$repo_dir/rust-toolchain.toml" "$scratch_dir/"
python3 - "$repo_dir" "$scratch_dir" <<'PY'
from pathlib import Path
import re
import sys

repo, scratch = map(Path, sys.argv[1:])
manifest = (repo / "Cargo.toml").read_text()
members = ("benchmarks/native/core", "benchmarks/native/commands", "docs/competitive/evidence/C0-03/rust-slice")
manifest = re.sub(r"members = \[.*?\]", f"members = {list(members)!r}", manifest, count=1, flags=re.S)
(scratch / "Cargo.toml").write_text(manifest)
PY
cd "$scratch_dir"
cargo run --offline --quiet --release -p c0-03-slice
