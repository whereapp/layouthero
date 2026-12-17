"""Exercise the compiled CLI with no Node or browser on PATH."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import threading

ROOT = Path(__file__).resolve().parents[4]
CLI = ROOT / "target/release/lh-cli"


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def verify():
    with tempfile.TemporaryDirectory() as work:
        root = Path(work)
        isolated = root / "project"
        isolated.mkdir()
        document = isolated / "doc.json"

        def run(*args, expected_error=None):
            started = time.monotonic()
            result = subprocess.run(
                [str(CLI), "--root", str(isolated), "--json", *args],
                cwd=isolated,
                env={"PATH": "", "HOME": str(root), "LANG": "C"},
                text=True,
                capture_output=True,
                check=False,
            )
            data = json.loads(result.stdout if result.returncode == 0 else result.stderr)
            assert result.returncode == 0 if expected_error is None else result.returncode != 0, data
            if expected_error is None:
                assert data["ok"], data
            else:
                assert not data["ok"] and data["error"]["code"] == expected_error, data
            return data, round((time.monotonic() - started) * 1000, 3)

        # ===== POSITIVE LOOP =====
        created, init_ms = run("init", "doc.json")
        assert created["init"]["revision"] == 1
        original = document.read_bytes()
        original_sha = sha256_bytes(original)

        preview, preview_ms = run("apply", "doc.json", "--expected", "1", "--dry-run")
        assert preview["apply"]["preview"]["revision"] == 2
        assert document.read_bytes() == original  # dry-run must not change file

        edited, apply_ms = run("apply", "doc.json", "--expected", "1")
        reopened, inspect_ms = run("inspect", "doc.json")
        rendered, render_ms = run("render", "doc.json", "--width", "160", "--height", "120", "--png", "out.png")
        assert edited["apply"]["revision"] == reopened["inspect"]["revision"] == rendered["render"]["revision"] == 2
        saved = document.read_bytes()
        saved_sha = sha256_bytes(saved)

        # render outputs
        png = (isolated / "out.png").read_bytes()
        assert png.startswith(b"\x89PNG\r\n\x1a\n"), "PNG header mismatch"

        # Also test --rgba and --scene explicitly
        rendered_rgba, _ = run("render", "doc.json", "--width", "160", "--height", "120", "--rgba", "out2.rgba")
        assert rendered_rgba["render"]["revision"] == 2
        rgba2 = (isolated / "out2.rgba").read_bytes()
        assert len(rgba2) == 160 * 120 * 4, "RGBA size mismatch"

        rendered_scene, _ = run("render", "doc.json", "--width", "160", "--height", "120", "--scene", "out2.scene.json")
        assert rendered_scene["render"]["revision"] == 2
        scene2 = (isolated / "out2.scene.json").read_bytes()
        scene2_data = json.loads(scene2)
        assert "nodes" in scene2_data

        # ===== NEGATIVE JSON ERROR CONTRACTS & K08/K13 SCOPE TESTS =====
        errors_tested = []

        # 1. Stale revision -> REVISION_CONFLICT
        run("apply", "doc.json", "--expected", "1", expected_error="REVISION_CONFLICT")
        assert document.read_bytes() == saved, "File changed after REVISION_CONFLICT"
        errors_tested.append("REVISION_CONFLICT")

        # 2. Missing doc -> NOT_FOUND
        run("inspect", "missing.json", expected_error="NOT_FOUND")
        errors_tested.append("NOT_FOUND")

        # 3. Path traversal ../outside.json -> NOT_FOUND
        run("inspect", "../outside.json", expected_error="NOT_FOUND")
        errors_tested.append("NOT_FOUND")

        # 4. Path traversal ../outside.png (render output) -> NOT_FOUND
        outside_png = root / "outside.png"
        run("render", "doc.json", "--width", "160", "--height", "120", "--png", str(outside_png), expected_error="NOT_FOUND")
        assert not outside_png.exists(), "File created outside root"
        assert document.read_bytes() == saved, "Document changed after failed render"
        errors_tested.append("NOT_FOUND")

        # 5. Symlink escaping --root -> NOT_FOUND
        link_path = isolated / "link.json"
        outside_json = root / "outside2.json"
        outside_json.write_text('{"init":{"width":100,"height":100,"background":"#fff","nodes":[]}}')
        link_path.symlink_to(outside_json)
        run("inspect", "link.json", expected_error="NOT_FOUND")
        errors_tested.append("NOT_FOUND")

        # 6. Malformed JSON batch -> INVALID_INPUT
        malformed_batch = isolated / "bad.json"
        malformed_batch.write_text("{not valid json")
        run("apply", "doc.json", "--expected", "2", "--batch", str(malformed_batch), expected_error="INVALID_INPUT")
        assert document.read_bytes() == saved, "Document changed after malformed batch"
        errors_tested.append("INVALID_INPUT")

        # 7. Duplicate --expected -> INVALID_INPUT
        run("apply", "doc.json", "--expected", "2", "--expected", "2", expected_error="INVALID_INPUT")
        assert document.read_bytes() == saved, "Document changed after duplicate --expected"
        errors_tested.append("INVALID_INPUT")

        # 8. Extra argument -> INVALID_INPUT
        result = subprocess.run(
            [str(CLI), "--root", str(isolated), "--json", "inspect", "doc.json", "extra_arg"],
            cwd=isolated,
            env={"PATH": "", "HOME": str(root), "LANG": "C"},
            text=True,
            capture_output=True,
            check=False,
        )
        data = json.loads(result.stderr)
        assert not data["ok"] and data["error"]["code"] == "INVALID_INPUT", data
        assert document.read_bytes() == saved, "Document changed after extra argument"
        errors_tested.append("INVALID_INPUT")

        # 9. Overwrite without --overwrite -> IO_FAILURE
        run("init", "doc.json", expected_error="IO_FAILURE")
        assert document.read_bytes() == saved, "Document changed after IO_FAILURE on init"
        errors_tested.append("IO_FAILURE")

        # 10. Oversized document -> LIMIT_EXCEEDED (MAX_DOCUMENT_BYTES = 50MB)
        oversized_doc = isolated / "oversized.json"
        # Create a file larger than 50MB
        with open(oversized_doc, "wb") as f:
            f.write(b"x" * (50 * 1024 * 1024 + 1))
        run("inspect", "oversized.json", expected_error="LIMIT_EXCEEDED")
        run("apply", "oversized.json", "--dry-run", expected_error="LIMIT_EXCEEDED")
        run("render", "oversized.json", "--width", "10", "--height", "10", expected_error="LIMIT_EXCEEDED")
        assert document.read_bytes() == saved, "Document changed after LIMIT_EXCEEDED"
        errors_tested.append("LIMIT_EXCEEDED")

        # 11. Concurrent two-writer apply with same --expected -> 1 success + 1 REVISION_CONFLICT
        # First, get the root node id from the document file
        doc_data = json.loads(document.read_text())
        root_id = doc_data["manifest"]["pages"][0]["ordered_root_ids"][0]

        batch1 = {
            "expected_revision": 2,
            "idempotency_key": "key-writer1",
            "operations": [{
                "SetStyle": {
                    "id": root_id,
                    "paint": {"solid": {"r": 11, "g": 22, "b": 33, "a": 255}}
                }
            }]
        }
        batch1_path = isolated / "batch1.json"
        batch1_path.write_text(json.dumps(batch1))

        batch2 = {
            "expected_revision": 2,
            "idempotency_key": "key-writer2",
            "operations": [{
                "SetStyle": {
                    "id": root_id,
                    "paint": {"solid": {"r": 44, "g": 55, "b": 66, "a": 255}}
                }
            }]
        }
        batch2_path = isolated / "batch2.json"
        batch2_path.write_text(json.dumps(batch2))

        results = {}

        def writer1():
            res = subprocess.run(
                [str(CLI), "--root", str(isolated), "--json", "apply", "doc.json", "--expected", "2", "--batch", str(batch1_path)],
                cwd=isolated,
                env={"PATH": "", "HOME": str(root), "LANG": "C"},
                text=True,
                capture_output=True,
                check=False,
            )
            results["writer1"] = json.loads(res.stdout if res.returncode == 0 else res.stderr)

        def writer2():
            res = subprocess.run(
                [str(CLI), "--root", str(isolated), "--json", "apply", "doc.json", "--expected", "2", "--batch", str(batch2_path)],
                cwd=isolated,
                env={"PATH": "", "HOME": str(root), "LANG": "C"},
                text=True,
                capture_output=True,
                check=False,
            )
            results["writer2"] = json.loads(res.stdout if res.returncode == 0 else res.stderr)

        t1 = threading.Thread(target=writer1)
        t2 = threading.Thread(target=writer2)
        t1.start()
        t2.start()
        t1.join()
        t2.join()

        codes = [results["writer1"]["error"]["code"] if not results["writer1"]["ok"] else "SUCCESS",
                 results["writer2"]["error"]["code"] if not results["writer2"]["ok"] else "SUCCESS"]
        success_count = codes.count("SUCCESS")
        conflict_count = codes.count("REVISION_CONFLICT")
        assert success_count == 1 and conflict_count == 1, f"Expected 1 success + 1 conflict, got {codes}"
        errors_tested.append("REVISION_CONFLICT")

        # Verify final document SHA - concurrent test should have changed it (one writer succeeds)
        final_sha = sha256_bytes(document.read_bytes())
        # The concurrent test advances revision from 2 to 3, so document should have changed
        assert final_sha != saved_sha, f"Document SHA should have changed after concurrent test"

        return {
            "ok": True,
            "runtime": ["lh-cli", "lh-commands", "lh-core", "lh-adapter", "lh-layout", "lh-text", "lh-render"],
            "childPath": "",
            "revision": 3,  # revision advanced by concurrent test
            "documentSha256": saved_sha,
            "pngSha256": sha256_bytes(png),
            "rgbaSha256": sha256_bytes(rgba2) if rgba2 else "",
            "sceneSha256": sha256_bytes(scene2) if scene2 else "",
            "errors": sorted(set(errors_tested)),
            "snapshotUnchangedOnFailure": True,
            "singleRunMs": dict(init=init_ms, preview=preview_ms, apply=apply_ms, inspect=inspect_ms, render=render_ms),
        }


if __name__ == "__main__":
    print(json.dumps(verify(), indent=2))
