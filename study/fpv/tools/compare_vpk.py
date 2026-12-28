"""Compare the mod VPK entries with the shipped game's pak01_dir.vpk entries.

Outputs evidence/vpk-compare.json plus a console summary: replacements vs additions,
grouped by file kind and clip/graph name.
"""
from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EV = ROOT / "evidence"
LINE = re.compile(r"^(\S+)\s+CRC:([0-9a-f]+)\s+size:(\d+)\s*$")


def parse(path: Path):
    out = {}
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        m = LINE.match(line.strip())
        if m:
            out[m.group(1)] = {"crc": m.group(2), "size": int(m.group(3))}
    return out


def kind(p: str) -> str:
    ext = "." + p.rsplit(".", 1)[1] if "." in p.rsplit("/", 1)[-1] else "(none)"
    if p.startswith("animgraphs/"):
        return "animgraph"
    if ext == ".vnmclip_c":
        return "clip"
    if ext == ".vmdl_c":
        return "model"
    if ext == ".vpcf_c":
        return "particle"
    if ext == ".vcs":
        return "shader"
    if ext == ".lst":
        return "keylist"
    return ext


def main() -> int:
    mod = parse(EV / "vpk-list.txt")
    base = parse(EV / "base-vpk-list.txt")
    replaced = [p for p in mod if p in base]
    added = [p for p in mod if p not in base]
    same_crc = [p for p in replaced if mod[p]["crc"] == base[p]["crc"]]
    kind_mod = Counter(kind(p) for p in mod)
    kind_repl = Counter(kind(p) for p in replaced)
    kind_add = Counter(kind(p) for p in added)
    added_clip_names = Counter(p.rsplit("/", 1)[1].replace(".vnmclip_c", "") for p in added if kind(p) == "clip")
    replaced_clip_names = Counter(p.rsplit("/", 1)[1].replace(".vnmclip_c", "") for p in replaced if kind(p) == "clip")
    fp_graphs = sorted(p for p in mod if kind(p) == "animgraph" and "fp_" in p)
    added_models = sorted(p for p in added if kind(p) == "model")
    added_particles = sorted(p for p in added if kind(p) == "particle")
    repl_particles = sorted(p for p in replaced if kind(p) == "particle")
    added_graphs = sorted(p for p in added if kind(p) == "animgraph")
    repl_graphs = sorted(p for p in replaced if kind(p) == "animgraph")
    fp_clips = sorted(p for p in added if kind(p) == "clip" and "fp_" in p.rsplit("/", 1)[1])
    print(f"mod entries {len(mod)}  base entries {len(base)}")
    print(f"replaced (path in base) {len(replaced)}  added (path not in base) {len(added)}")
    print(f"replaced with identical CRC {len(same_crc)}")
    print("BY KIND mod/replaced/added:")
    for k in sorted(kind_mod):
        print(f"  {k:10s} {kind_mod[k]:5d} {kind_repl[k]:5d} {kind_add[k]:5d}")
    print(f"fp_ named clips: {len(fp_clips)}; added clip names with fp_: {sum(added_clip_names.values())}")
    print("ADDED clip names:")
    for n, c in added_clip_names.most_common():
        print(f"  {c:4d} {n}")
    print("REPLACED clip names (top):")
    for n, c in replaced_clip_names.most_common(40):
        print(f"  {c:4d} {n}")
    print(f"ADDED graphs ({len(added_graphs)}):")
    for p in added_graphs[:80]:
        print("  ", p)
    print("FP graphs:")
    for p in fp_graphs[:60]:
        print("  ", p)
    print(f"ADDED particles ({len(added_particles)}):")
    for p in added_particles[:80]:
        print("  ", p)
    print(f"REPLACED particles ({len(repl_particles)}):")
    for p in repl_particles[:40]:
        print("  ", p)
    out = {
        "schema": "lark.fpv.vpk-compare/1",
        "mod_entries": len(mod),
        "base_entries": len(base),
        "replaced": len(replaced),
        "added": len(added),
        "replaced_same_crc": len(same_crc),
        "same_crc_paths": same_crc,
        "by_kind": {k: {"mod": kind_mod[k], "replaced": kind_repl[k], "added": kind_add[k]} for k in sorted(kind_mod)},
        "added_clip_names": dict(added_clip_names),
        "replaced_clip_names": dict(replaced_clip_names),
        "added_graphs": added_graphs,
        "replaced_graphs": repl_graphs,
        "fp_graphs": fp_graphs,
        "added_models": added_models,
        "added_particles": added_particles,
        "replaced_particles": repl_particles,
        "sample_added_clips": fp_clips[:200],
        "replaced_paths_sample": replaced[:80],
        "added_paths_sample": added[:80],
    }
    (EV / "vpk-compare.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
