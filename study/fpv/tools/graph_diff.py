"""Compare state-machine nodes and referenced assets of a base/mod animgraph pair."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EV = ROOT / "evidence"


def blocks(text: str, cls: str):
    out = []
    for m in re.finditer(r'_class = "' + re.escape(cls) + r'"\n', text):
        start = m.start()
        depth = 0
        i = text.index("{", start)
        j = i
        while j < len(text):
            c = text[j]
            if c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        out.append(text[start:j + 1])
    return out


def names(text: str, cls: str, key: str = "m_name"):
    res = []
    for b in blocks(text, cls):
        m = re.search(rf'{key} = "([^"]*)"', b)
        res.append(m.group(1) if m else None)
    return res


def main() -> int:
    rel = sys.argv[1] if len(sys.argv) > 1 else "animgraphs/animgraph2/hero/archer/archer_aims.vnmgraph"
    for tag in ("base", "mod"):
        p = EV / f"{tag}-meta" / rel
        t = p.read_text(encoding="utf-8", errors="replace")
        print(f"== {tag}: {rel}")
        for cls in ("CNmGraphDocument",):
            pass
        state_nodes = []
        for b in blocks(t, "CNmGraphDocStateNode"):
            nm = re.search(r'm_name = "([^"]*)"', b)
            state_nodes.append(nm.group(1) if nm else None)
        print("  StateNode names:", state_nodes)
        for cls in ("CNmGraphDocStateMachineNode", "CNmGraphDocReferencedGraphNode", "CNmGraphDocClipNode", "CNmGraphDocExternalGraphNode"):
            bn = names(t, cls)
            if bn:
                print(f"  {cls}: {bn}")
        refs = sorted(set(re.findall(r'"(?:models|animgraphs|particles)/[^"]+"', t)))
        print("  asset refs:", refs[:20])
        # state ids and state names
        ids = re.findall(r'm_stateID = "([0-9a-f-]+)"', t)
        print("  stateID refs:", len(ids), "unique", len(set(ids)))
        # list any keys that contain State
        keys = sorted(set(re.findall(r'\b(m_[A-Za-z0-9_]*[Ss]tate[A-Za-z0-9_]*)\b', t)))
        print("  state keys:", keys[:10])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
