#!/usr/bin/env python3
"""build.py — assemble the Buzz Brain plugin from src/ + starters/, run security checks & Node tests, and build a release zip.

Usage:
    python3 scripts/build.py            # build dist/brain/ + dist/brain-<version>-generic.zip and run test/run.mjs
    python3 scripts/build.py --no-test  # build without running Node tests
"""
import argparse
import datetime as dt
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERSION = "1.0.0"

MANIFEST = {
    "id": "lateralus.brain",
    "name": "Brain",
    "apiVersion": 1,
    "description": "Compiled channel queries, agent-drafted / human-approved dictionaries, opt-in relay sync, and lead delivery watchdog.",
}

STARTERS = ("ops_starter.json", "eng_starter.json", "support_example.json")
PARTS = ("lookup", "library", "proposals", "agent_ns", "sync", "editor")
FORBIDDEN = ("privkey", "nsec1", "sk-ant", "AKIA")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Build the Buzz Brain plugin.")
    ap.add_argument("--no-test", action="store_true", help="skip running the Node test suite after building")
    args = ap.parse_args(argv)

    starters = {}
    for name in STARTERS:
        p = ROOT / "starters" / name
        if not p.exists():
            sys.exit(f"missing starter pack: {p}")
        sd = json.loads(p.read_text(encoding="utf-8"))
        starters[sd["id"].upper()] = sd

    data = {
        "build": f"{VERSION} · {dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
        "dictionaries": {},
        "starters": starters,
    }
    blob = json.dumps(data, ensure_ascii=False, indent=1)
    for bad in FORBIDDEN:
        if bad in blob:
            sys.exit(f"refusing to build: {bad!r} found in embedded data")

    tpl = (ROOT / "src" / "plugin.template.js").read_text(encoding="utf-8")
    for part in PARTS:
        mark = f"/*__PART:{part}__*/"
        if tpl.count(mark) != 1:
            sys.exit(f"template marker for part {part} missing")
        tpl = tpl.replace(mark, (ROOT / "src" / "parts" / f"{part}.js").read_text(encoding="utf-8").rstrip())
    if "__PART:" in tpl or "\nimport " in tpl:
        sys.exit("unresolved part or stray import statement in assembled plugin")

    marker = "/*__DATA__*/ null"
    if tpl.count(marker) != 1:
        sys.exit("template data marker missing")
    full = tpl.replace(marker, blob)

    hook = re.compile(r"[ \t]*/\*__TEST_HOOK_START__\*/.*?/\*__TEST_HOOK_END__\*/\n", re.S)
    if len(hook.findall(full)) != 1:
        sys.exit("test hook markers missing")
    ship = hook.sub("", full)
    if "__BRAIN_TEST__" in ship:
        sys.exit("test hook still present in shipping build")

    bad_chars = [
        hex(ord(c)) for c in set(ship)
        if (0x200B <= ord(c) <= 0x200F and ord(c) != 0x200D)
        or 0x202A <= ord(c) <= 0x202E
        or 0x2060 <= ord(c) <= 0x206F
        or ord(c) == 0xFEFF
    ]
    if bad_chars:
        sys.exit("invisible characters in shipping build (use \\u escapes): " + ", ".join(sorted(bad_chars)))

    if len(MANIFEST["description"].encode("utf-8")) > 280 or len(MANIFEST["name"].encode("utf-8")) > 80:
        sys.exit("manifest description > 280 bytes or name > 80 bytes (Buzz rejects oversized manifests)")

    manifest_text = json.dumps(MANIFEST, ensure_ascii=False, indent=2) + "\n"

    out = ROOT / "dist" / "brain"
    out.mkdir(parents=True, exist_ok=True)
    (out / "plugin.js").write_text(ship, encoding="utf-8")
    (out / "manifest.json").write_text(manifest_text, encoding="utf-8")
    if (ROOT / "INSTALL.md").exists():
        (out / "INSTALL.md").write_text((ROOT / "INSTALL.md").read_text(encoding="utf-8"), encoding="utf-8")

    tb = ROOT / "test" / "build"
    tb.mkdir(parents=True, exist_ok=True)
    (tb / "plugin.js").write_text(full, encoding="utf-8")

    if not args.no_test:
        res = subprocess.run(["node", str(ROOT / "test" / "run.mjs")], capture_output=True, text=True)
        if res.returncode != 0:
            print(res.stdout[-2000:])
            print(res.stderr[-2000:], file=sys.stderr)
            sys.exit(f"build aborted: test/run.mjs failed (exit {res.returncode})")
        last = [line for line in res.stdout.splitlines() if "passed," in line]
        print("test run.mjs:", last[-1] if last else "ok")

    zpath = ROOT / "dist" / f"brain-{VERSION}-generic.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as zf:
        for fn in ("manifest.json", "plugin.js", "INSTALL.md"):
            fp = out / fn
            if fp.exists():
                zf.write(fp, f"brain/{fn}")

    print(
        f"built {out} (v{VERSION}, {len(starters)} starters): "
        f"plugin.js {(out / 'plugin.js').stat().st_size} B, "
        f"zip {zpath.stat().st_size} B, "
        f"manifest desc {len(MANIFEST['description'].encode())} B"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
