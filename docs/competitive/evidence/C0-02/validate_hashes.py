#!/usr/bin/env python3
"""
Automatic validation script for C0-02 hash consistency.
Verifies all SHA-256 hashes in corpus-manifest.json, oracle.json, and fixtures.
"""
import json
import hashlib
import sys
from pathlib import Path

def compute_corpus_manifest_self_hash(corpus_manifest_path):
    """Compute self-hash of corpus-manifest.json (excluding the self-hash and oracle link)."""
    with open(corpus_manifest_path) as f:
        data = json.load(f)
    # Remove self-hash field
    data['hashes'].pop('corpusManifestSha256', None)
    data['hashes'].pop('oracleJsonSha256', None)
    return hashlib.sha256(json.dumps(data, indent=2, ensure_ascii=False).encode()).hexdigest()

def compute_oracle_self_hash(oracle_path):
    """Compute self-hash of oracle.json (excluding oracleJsonSha256, stateGraphSha256, actionGraphSha256)."""
    with open(oracle_path) as f:
        data = json.load(f)
    for k in ['oracleJsonSha256', 'stateGraphSha256', 'actionGraphSha256']:
        data['hashes'].pop(k, None)
    return hashlib.sha256(json.dumps(data, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()

def compute_fixtures_aggregate_hash(fixtures_manifest_path):
    """Compute aggregate hash of all fixtures from fixtures-manifest.json."""
    with open(fixtures_manifest_path) as f:
        data = json.load(f)
    concat = ''.join(f['sha256'] for f in data['fixtures'])
    return hashlib.sha256(concat.encode()).hexdigest()

def compute_file_hash(filepath):
    """Compute SHA-256 of a file's raw bytes."""
    return hashlib.sha256(Path(filepath).read_bytes()).hexdigest()

# ---------------------------------------------------------------------------
# Fixture content + tree integrity checks (C0-02 serialization fix)
# ---------------------------------------------------------------------------

def verify_fixture_file_hashes(fixtures_dir, manifest):
    """Every fixture file's on-disk SHA-256 must match its manifest entry."""
    errors = []
    checked = 0
    for entry in manifest["fixtures"]:
        filepath = fixtures_dir / entry["filename"]
        actual = compute_file_hash(filepath) if filepath.exists() else None
        if actual is None:
            errors.append(f"missing fixture file: {entry['filename']}")
            continue
        if filepath.stat().st_size != entry["bytes"]:
            errors.append(f"size mismatch: {entry['filename']}")
        if actual != entry["sha256"]:
            errors.append(f"hash mismatch: {entry['filename']} manifest={entry['sha256']} disk={actual}")
        checked += 1
    return checked, errors

def verify_pilot_tree_integrity(fixtures_dir, manifest):
    """For pilot fixtures: root resolves to a real tree, no dangling/lost nodes, no cycles."""
    errors = []
    checked = 0
    for entry in manifest["fixtures"]:
        if entry.get("isStandin"):
            continue  # holdout stays header-only, checked separately
        filepath = fixtures_dir / entry["filename"]
        if not filepath.exists():
            errors.append(f"missing pilot fixture: {entry['filename']}")
            continue
        doc = json.loads(filepath.read_text(encoding="utf-8"))
        if not doc.get("pages"):
            errors.append(f"{entry['filename']}: no pages")
            continue
        page = doc["pages"][0]
        nodes = page.get("nodes")
        ordered = page.get("orderedRootIds")
        root = page.get("root")
        if nodes is None:
            errors.append(f"{entry['filename']}: pilot page missing serialized nodes tree")
            continue
        if not ordered or root not in ordered:
            errors.append(f"{entry['filename']}: root {root} not in orderedRootIds {ordered}")
            continue
        by_id = {n["id"]: n for n in nodes}
        if root not in by_id:
            errors.append(f"{entry['filename']}: root id {root} does not resolve to a node")
            continue
        # uniqueness
        if len(by_id) != len(nodes):
            errors.append(f"{entry['filename']}: duplicate node ids")
            continue
        # walk tree from root: every child resolves, parent resolves, no cycles, all nodes reachable
        seen = set()
        stack = [root]
        while stack:
            nid = stack.pop()
            if nid in seen:
                errors.append(f"{entry['filename']}: cycle at node {nid}")
                continue
            seen.add(nid)
            node = by_id[nid]
            pid = node.get("parent_id")
            if pid is not None and pid not in by_id:
                errors.append(f"{entry['filename']}: node {nid} has dangling parent_id {pid}")
            for cid in node.get("children", []):
                if cid not in by_id:
                    errors.append(f"{entry['filename']}: node {nid} has dangling child id {cid}")
                else:
                    stack.append(cid)
        if len(seen) != len(nodes):
            lost = [n["id"] for n in nodes if n["id"] not in seen]
            errors.append(f"{entry['filename']}: {len(nodes)-len(seen)} node(s) not reachable from root: {lost[:5]}")
        # root node must have no parent
        if by_id[root].get("parent_id") is not None:
            errors.append(f"{entry['filename']}: root node {root} has a parent_id")
        checked += 1
    return checked, errors

def verify_benchmark_corpus_hash(corpus_manifest_path, benchmark_corpus_path):
    """Verify benchmarkCorpusSha256 matches actual benchmark-corpus.json."""
    with open(corpus_manifest_path) as f:
        corpus = json.load(f)
    stored = corpus['hashes'].get('benchmarkCorpusSha256')
    actual = compute_file_hash(benchmark_corpus_path)
    return stored, actual, stored == actual

def validate_all(base_dir):
    """Run all validation checks."""
    base = Path(base_dir)
    errors = []
    warnings = []

    corpus_manifest = base / "corpus-manifest.json"
    oracle = base / "oracle.json"
    fixtures_manifest = base / "fixtures" / "fixtures-manifest.json"
    benchmark_corpus = base.parent.parent / "benchmark-corpus.json"  # ../../benchmark-corpus.json

    print("=" * 60)
    print("C0-02 Hash Validation Report")
    print("=" * 60)

    # 1. Corpus manifest self-hash
    print("\n1. Corpus Manifest Self-Hash")
    print("-" * 40)
    computed = compute_corpus_manifest_self_hash(corpus_manifest)
    with open(corpus_manifest) as f:
        cm = json.load(f)
    stored = cm['hashes'].get('corpusManifestSha256')
    print(f"  Computed: {computed}")
    print(f"  Stored:   {stored}")
    if computed == stored:
        print("  ✓ PASS")
    else:
        print("  ✗ FAIL")
        errors.append("Corpus manifest self-hash mismatch")

    # 2. Oracle self-hash
    print("\n2. Oracle Self-Hash")
    print("-" * 40)
    computed = compute_oracle_self_hash(oracle)
    with open(oracle) as f:
        om = json.load(f)
    stored = om['hashes'].get('oracleJsonSha256')
    print(f"  Computed: {computed}")
    print(f"  Stored:   {stored}")
    if computed == stored:
        print("  ✓ PASS")
    else:
        print("  ✗ FAIL")
        errors.append("Oracle self-hash mismatch")

    # 3. Oracle sub-hashes (stateGraph, actionGraph) equal oracleJsonSha256
    print("\n3. Oracle Sub-Hashes Consistency")
    print("-" * 40)
    oracle_hash = om['hashes'].get('oracleJsonSha256')
    state_hash = om['hashes'].get('stateGraphSha256')
    action_hash = om['hashes'].get('actionGraphSha256')
    print(f"  oracleJsonSha256:  {oracle_hash}")
    print(f"  stateGraphSha256:  {state_hash}")
    print(f"  actionGraphSha256: {action_hash}")
    if oracle_hash == state_hash == action_hash:
        print("  ✓ PASS")
    else:
        print("  ✗ FAIL")
        errors.append("Oracle sub-hashes inconsistent")

    # 4. Corpus manifest reference in oracle
    print("\n4. Corpus Manifest Reference in Oracle")
    print("-" * 40)
    oracle_ref = om['hashes'].get('corpusManifestSha256')
    corpus_self = cm['hashes'].get('corpusManifestSha256')
    print(f"  Oracle reference:     {oracle_ref}")
    print(f"  Corpus manifest self: {corpus_self}")
    if oracle_ref == corpus_self:
        print("  ✓ PASS")
    else:
        print("  ✗ FAIL")
        errors.append("Oracle corpusManifestSha256 reference mismatch")

    if cm['hashes'].get('oracleJsonSha256') != oracle_hash:
        errors.append("Corpus oracleJsonSha256 reference mismatch")

    # 5. Benchmark corpus hash
    print("\n5. Benchmark Corpus Hash (benchmark-corpus.json)")
    print("-" * 40)
    stored, actual, match = verify_benchmark_corpus_hash(corpus_manifest, benchmark_corpus)
    print(f"  Stored in manifest: {stored}")
    print(f"  Actual file hash:   {actual}")
    if match:
        print("  ✓ PASS")
    else:
        print("  ✗ FAIL")
        errors.append("benchmarkCorpusSha256 mismatch")

    # 6. Fixtures aggregate hash
    print("\n6. Fixtures Aggregate Hash")
    print("-" * 40)
    computed = compute_fixtures_aggregate_hash(fixtures_manifest)
    corpus_fixtures = cm['hashes'].get('fixturesSha256')
    oracle_fixtures = om['hashes'].get('fixturesAggregateSha256')
    print(f"  Computed:              {computed}")
    print(f"  Corpus manifest:       {corpus_fixtures}")
    print(f"  Oracle:                {oracle_fixtures}")
    if computed == corpus_fixtures == oracle_fixtures:
        print("  ✓ PASS")
    else:
        print("  ✗ FAIL")
        errors.append("Fixtures aggregate hash mismatch")

    # 7. Per-fixture on-disk hash verification (hash fixture actually verified)
    print("\n7. Per-Fixture On-Disk Hash Verification")
    print("-" * 40)
    fixtures_manifest_path = base / "fixtures" / "fixtures-manifest.json"
    fixtures_dir = base / "fixtures" / "generated"
    manifest = json.load(open(fixtures_manifest_path))
    checked, fhash_errors = verify_fixture_file_hashes(fixtures_dir, manifest)
    print(f"  Checked fixtures:      {checked}")
    if fhash_errors:
        print("  ✗ FAIL")
        for e in fhash_errors[:10]:
            print(f"    - {e}")
        errors.append(f"{len(fhash_errors)} fixture file-hash mismatch(es)")
    else:
        print("  ✓ PASS (all fixture file hashes match manifest)")

    # 8. Pilot fixture tree integrity (root resolves, no dangling/lost nodes)
    print("\n8. Pilot Fixture Tree Integrity (root -> real tree, no lost nodes)")
    print("-" * 40)
    tchecked, terrors = verify_pilot_tree_integrity(fixtures_dir, manifest)
    pilot = [f for f in manifest["fixtures"] if not f.get("isStandin")]
    standin = [f for f in manifest["fixtures"] if f.get("isStandin")]
    print(f"  Pilot fixtures checked: {tchecked} (of {len(pilot)})")
    print(f"  Holdout stand-in (header-only, separate): {len(standin)}")
    if terrors:
        print("  ✗ FAIL")
        for e in terrors[:10]:
            print(f"    - {e}")
        errors.append(f"{len(terrors)} pilot tree-integrity error(s)")
    else:
        print("  ✓ PASS (every pilot root resolves to a real tree; no dangling or lost nodes)")

    # Summary
    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    if errors:
        print(f"✗ FAILED: {len(errors)} error(s)")
        for e in errors:
            print(f"  - {e}")
        return False
    else:
        print("✓ ALL CHECKS PASSED")
        return True

if __name__ == "__main__":
    base_dir = Path(__file__).parent
    success = validate_all(base_dir)
    sys.exit(0 if success else 1)
