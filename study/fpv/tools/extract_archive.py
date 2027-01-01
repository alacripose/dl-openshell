"""Extract the public GameBanana 762993 archive into the named study folder.

Extraction is for reading and measurement only. Nothing extracted is copied into our
mod: the licence is CC BY-NC-ND 4.0.
"""
from __future__ import annotations

import hashlib
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "mod-762993" / "first-person-2026-12-25.zip"
OUT = ROOT / "mod-762993" / "extracted"


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(ARCHIVE) as z:
        for info in z.infolist():
            target = (OUT / info.filename).resolve()
            if not str(target).lower().startswith(str(OUT.resolve()).lower()):
                print("refused path-escape:", info.filename)
                return 1
            z.extract(info, OUT)
            print(f"extracted {info.filename} bytes={info.file_size}")
    for p in sorted(OUT.rglob("*")):
        if p.is_file():
            h = hashlib.sha256(p.read_bytes()).hexdigest()
            print(f"sha256 {h} {p.relative_to(OUT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
