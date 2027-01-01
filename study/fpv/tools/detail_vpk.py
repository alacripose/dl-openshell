"""Print the structure that matters for the study: models, added fp_ clips, animgraphs,
shaders, particles and the key list."""
from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SUM = ROOT / "evidence" / "vpk-summary.json"


def main() -> int:
    rows = json.loads(SUM.read_text(encoding="utf-8"))["rows"]
    paths = [r["path"] for r in rows]

    vmdl = [p for p in paths if p.endswith(".vmdl_c")]
    print(f"VMDL ({len(vmdl)}):")
    for p in vmdl:
        print(" ", p)

    hero_dirs = defaultdict(list)
    for p in paths:
        if p.startswith("models/heroes_"):
            hero_dirs["/".join(p.split("/")[:3])].append(p)
    print(f"\nHERO MODEL DIRS ({len(hero_dirs)}):")
    for d in sorted(hero_dirs):
        print(" ", len(hero_dirs[d]), d)

    fp = [p for p in paths if "fp_" in p.lower() or "first" in p.lower()]
    print(f"\nFP_/FIRST PATHS ({len(fp)}):")
    for p in fp[:200]:
        print(" ", p)

    graphs = sorted(p for p in paths if p.endswith(".vnmgraph_c"))
    print(f"\nANIMGRAPHS ({len(graphs)}):")
    for p in graphs[:80]:
        print(" ", p)
    print("  ... tail:")
    for p in graphs[-20:]:
        print(" ", p)

    print("\nSHADERS:")
    for r in rows:
        if r["path"].endswith(".vcs") or r["path"].startswith("shaders/"):
            print(" ", r["size"], r["path"])
    print("\nCFG:")
    for r in rows:
        if r["path"].startswith("cfg/"):
            print(" ", r["size"], r["path"])
    print("\nOTHER NON-MODEL:")
    for r in rows:
        if not r["path"].startswith(("models/", "animgraphs/")):
            print(" ", r["size"], r["path"])

    clip_kinds = Counter()
    for p in paths:
        if p.endswith(".vnmclip_c"):
            name = p.rsplit("/", 1)[1].replace(".vnmclip_c", "")
            clip_kinds[name] += 1
    print(f"\nCLIP NAME COUNTS ({len(clip_kinds)} distinct):")
    for name, n in clip_kinds.most_common(80):
        print(f"  {n:4d} {name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
