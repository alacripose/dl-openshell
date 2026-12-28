"""Inventory the GameBanana 762993 archive without extracting it.

Writes evidence/archive-inventory.json with every entry (name, size, compressed size,
CRC32, date and an extension bucket), plus top-level directory counts so the study can
name what the mod ships rather than guess.
"""
from __future__ import annotations

import hashlib
import json
import os
import stat
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "mod-762993" / "first-person-2026-12-25.zip"
OUT = ROOT / "evidence" / "archive-inventory.json"


def bucket(name: str) -> str:
    ext = os.path.splitext(name)[1].lower()
    return ext or "(no extension)"


def main() -> int:
    if not ARCHIVE.is_file():
        print(f"refused archive-absent: {ARCHIVE}")
        return 1
    with zipfile.ZipFile(ARCHIVE) as z:
        infos = z.infolist()
        rows = []
        for info in infos:
            rows.append({
                "name": info.filename,
                "size": info.file_size,
                "compressed": info.compress_size,
                "crc32": f"{info.CRC:08x}",
                "modified": "%04d-%02d-%02dT%02d:%02d:%02d" % info.date_time,
                "is_dir": info.is_dir(),
                "ext": bucket(info.filename),
            })
    by_top = Counter()
    by_depth2 = Counter()
    by_ext = defaultdict(lambda: {"count": 0, "bytes": 0})
    for row in rows:
        if row["is_dir"]:
            continue
        parts = row["name"].replace("\\", "/").split("/")
        by_top[parts[0]] += 1
        by_depth2["/".join(parts[:2])] += 1
        by_ext[row["ext"]]["count"] += 1
        by_ext[row["ext"]]["bytes"] += row["size"]
    digest = hashlib.sha256(ARCHIVE.read_bytes()).hexdigest()
    out = {
        "schema": "lark.fpv.archive-inventory/1",
        "archive": str(ARCHIVE.name),
        "bytes": ARCHIVE.stat().st_size,
        "sha256": digest,
        "entries": len(rows),
        "files": sum(1 for r in rows if not r["is_dir"]),
        "dirs": sum(1 for r in rows if r["is_dir"]),
        "uncompressed_bytes": sum(r["size"] for r in rows),
        "top_level": dict(by_top.most_common()),
        "second_level": dict(by_depth2.most_common(80)),
        "by_extension": {k: v for k, v in sorted(by_ext.items(), key=lambda kv: -kv[1]["bytes"])},
        "rows": rows,
    }
    OUT.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(f"entries={out['entries']} files={out['files']} dirs={out['dirs']}")
    print("top_level:", json.dumps(out["top_level"]))
    print("second_level:", json.dumps(out["second_level"]))
    print("ext:", json.dumps(out["by_extension"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
