"""Group and inspect the mod VPK file listing.

Reads evidence/vpk-list.txt (Source2Viewer --vpk_list output) and reports:
- counts by top directory and by extension (with bytes)
- every entry whose path mentions key, camera, vdata, shader, anim, hero script
- a JSON summary at evidence/vpk-summary.json
"""
from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LIST = ROOT / "evidence" / "vpk-list.txt"
OUT = ROOT / "evidence" / "vpk-summary.json"
LINE = re.compile(r"^(\S+)\s+CRC:([0-9a-f]+)\s+size:(\d+)\s*$")


def main() -> int:
    rows = []
    for line in LIST.read_text(encoding="utf-8", errors="replace").splitlines():
        m = LINE.match(line.strip())
        if not m:
            continue
        path, crc, size = m.group(1), m.group(2), int(m.group(3))
        rows.append({"path": path, "crc": crc, "size": size})
    by_top = Counter()
    by_top_bytes = Counter()
    by_ext = Counter()
    by_ext_bytes = Counter()
    by_group = Counter()
    by_group_bytes = Counter()
    for r in rows:
        parts = r["path"].split("/")
        top = parts[0]
        group = "/".join(parts[:2]) if len(parts) > 1 else parts[0]
        ext = ("." + parts[-1].rsplit(".", 1)[1]) if "." in parts[-1] else "(none)"
        by_top[top] += 1
        by_top_bytes[top] += r["size"]
        by_ext[ext] += 1
        by_ext_bytes[ext] += r["size"]
        by_group[group] += 1
        by_group_bytes[group] += r["size"]
    interesting = [r for r in rows if any(k in r["path"].lower() for k in (
        "key", "camera", "vdata", "shader", "heroes.vdata", "animgraph", "aim", "weapon", "viewmodel"
    )) and not r["path"].startswith("animgraphs/")]
    out = {
        "schema": "lark.fpv.vpk-summary/1",
        "entries": len(rows),
        "total_bytes": sum(r["size"] for r in rows),
        "by_top": [{"name": k, "count": by_top[k], "bytes": by_top_bytes[k]} for k in sorted(by_top, key=lambda x: -by_top_bytes[x])],
        "by_group": [{"name": k, "count": by_group[k], "bytes": by_group_bytes[k]} for k in sorted(by_group, key=lambda x: -by_group_bytes[x])],
        "by_ext": [{"ext": k, "count": by_ext[k], "bytes": by_ext_bytes[k]} for k in sorted(by_ext, key=lambda x: -by_ext_bytes[x])],
        "animgraph_count": sum(1 for r in rows if r["path"].startswith("animgraphs/")),
        "models_count": sum(1 for r in rows if r["path"].startswith("models/")),
        "interesting": interesting[:200],
        "rows": rows,
    }
    OUT.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print("entries", out["entries"], "bytes", out["total_bytes"])
    print("BY TOP:")
    for g in out["by_top"]:
        print(" ", g["count"], g["bytes"], g["name"])
    print("BY GROUP (top 30):")
    for g in out["by_group"][:30]:
        print(" ", g["count"], g["bytes"], g["name"])
    print("BY EXT:")
    for g in out["by_ext"]:
        print(" ", g["count"], g["bytes"], g["ext"])
    print("INTERESTING:")
    for r in interesting[:120]:
        print(" ", r["size"], r["path"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
