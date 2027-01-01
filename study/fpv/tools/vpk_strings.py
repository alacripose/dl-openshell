"""Scan the extracted mod VPK payload for literal strings that name the new fp_aim clips
and report which nearby compiled assets contain them."""
from __future__ import annotations

import mmap
import re
import sys
from pathlib import Path

VPM = Path(__file__).resolve().parents[1] / "mod-762993" / "extracted" / "pak01_dir.vpk"


def main() -> int:
    needle = sys.argv[1].encode() if len(sys.argv) > 1 else b"fp_aim_stand_holliday"
    with VPM.open("rb") as f:
        mm = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
        hits = []
        pos = 0
        while True:
            i = mm.find(needle, pos)
            if i < 0:
                break
            hits.append(i)
            pos = i + 1
        print(f"needle {needle!r}: {len(hits)} hits in VPK payload")
        for i in hits[:20]:
            lo = max(0, i - 120)
            hi = min(len(mm), i + 160)
            chunk = mm[lo:hi]
            # show printable context
            text = "".join(chr(c) if 32 <= c < 127 else "." for c in chunk)
            print(f"@{i}: {text}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
