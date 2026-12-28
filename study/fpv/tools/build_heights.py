"""Build the openlock FPV hero height table from the shipped game's hero vmdl files.

The first run decompiled evidence/base-heroes/<key>/**/*.vmdl from the base game pak01_dir.vpk
(no mod files involved) and saved the parsed values to evidence/base-heroes/heights-raw.json.
Later runs read that raw record and write mod/data/hero-heights.json and hero-heights.js.
Each hero record carries the base game vmdl path it came from. Any hero that cannot be read is
listed with the vmdl path and the reason in the table and the summary.

Per hero:
- CitadelCameraSettings_t game keys (third-person camera offsets the game ships),
- the model's standing_pivot and crouching_pivot attachment origins (camera pivot heights),
- heights in metres using the Source 2 unit (0.01905 m).
"""
from __future__ import annotations

import json
from pathlib import Path

from extract_heights import HEROES

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "evidence" / "base-heroes"
RAW = BASE / "heights-raw.json"
SUMMARY = BASE / "heights-summary.json"
OUT_MOD = ROOT / "mod" / "data" / "hero-heights.json"
UNITS_TO_METRES = 0.01905

DISPLAY = {
    "archer": "Archer (Vindicta)",
    "abrams": "Abrams",
    "bebop": "Bebop",
    "haze": "Haze",
    "kelvin": "Kelvin",
    "shiv": "Shiv",
    "viscous": "Viscous",
}


def csharp_float(value: float) -> str:
    text = f"{value:.4f}".rstrip("0")
    if text.endswith("."):
        text += "0"
    return text + "f"


def update_csharp_table(heroes: dict) -> None:
    path = ROOT / "mod" / "plugin" / "OpenlockFpvHeroTable.cs"
    if not path.exists():
        return
    text = path.read_text(encoding="utf-8")
    lines = ["    private static readonly Dictionary<string, (float Eye, float Crouch)> Heroes = new(StringComparer.OrdinalIgnoreCase)", "    {"]
    for key in sorted(heroes):
        h = heroes[key]
        lines.append(f'        ["{key}"] = ({csharp_float(h["eyeHeightUnits"])}, {csharp_float(h["crouchHeightUnits"])}),')
    lines.append("    };")
    block = "\n".join(lines)
    start = text.index("    private static readonly Dictionary<string, (float Eye, float Crouch)> Heroes")
    end = text.index("    };", start) + len("    };")
    path.write_text(text[:start] + block + text[end:], encoding="utf-8")


def main() -> int:
    raw_doc = json.loads(RAW.read_text(encoding="utf-8"))
    raw = raw_doc["heroes"]
    unreadable = []
    seen_unreadable = set()
    for item in raw_doc.get("unreadable") or []:
        key = item.get("hero")
        if key and key not in seen_unreadable:
            seen_unreadable.add(key)
            unreadable.append({"hero": key, "sourceFile": item.get("sourceFile") or HEROES.get(key, ""),
                               "reason": item.get("reason") or "unreadable model"})
    raw_changed = False
    mod_heroes = {}
    for key in sorted(HEROES):
        source = HEROES[key]
        rec = raw.get(key)
        if rec is None:
            if key not in seen_unreadable:
                seen_unreadable.add(key)
                unreadable.append({"hero": key, "sourceFile": source,
                                   "reason": "model record missing from heights-raw.json"})
            continue
        if not rec.get("sourceFile"):
            rec["sourceFile"] = source
            raw_changed = True
        if rec["sourceFile"] != source:
            if key not in seen_unreadable:
                seen_unreadable.add(key)
                unreadable.append({"hero": key, "sourceFile": rec["sourceFile"],
                                   "reason": "source file does not match the base hero map"})
            continue
        attachments = rec.get("attachments") or {}
        missing_keys = [name for name in ("standing_pivot", "crouching_pivot") if name not in attachments]
        if missing_keys:
            if key not in seen_unreadable:
                seen_unreadable.add(key)
                unreadable.append({"hero": key, "sourceFile": source,
                                   "reason": "missing attachment: " + ", ".join(missing_keys)})
            continue
        stand = attachments["standing_pivot"][2]
        crouch = attachments["crouching_pivot"][2]
        cam = rec.get("camera") or {}
        mod_heroes[key] = {
            "display": DISPLAY.get(key, key.replace("_", " ").title()),
            "eyeHeightUnits": stand,
            "crouchHeightUnits": crouch,
            "eyeHeightM": round(stand * UNITS_TO_METRES, 4),
            "crouchHeightM": round(crouch * UNITS_TO_METRES, 4),
            "cameraHeightStandingUnits": cam.get("cameraHeightStandingUnits"),
            "cameraHeightCrouchingUnits": cam.get("cameraHeightCrouchingUnits"),
            "sourceFile": rec["sourceFile"],
        }
        print(f"{key:18s} eye {mod_heroes[key]['eyeHeightM']:.3f} m  crouch {mod_heroes[key]['crouchHeightM']:.3f} m  {rec['sourceFile']}")
    if raw_changed or raw_doc.get("unreadable") != unreadable:
        raw_doc["unreadable"] = unreadable
        RAW.write_text(json.dumps(raw_doc, indent=2) + "\n", encoding="utf-8")
    data = {
        "schema": "openlock.fpv.hero-heights/2",
        "unit": "metres",
        "unitsToMetres": UNITS_TO_METRES,
        "source": "Base game hero vmdl files (game/citadel/pak01_dir.vpk) for all 44 hero models, decompiled with Source2Viewer: standing_pivot and crouching_pivot attachment origins plus CitadelCameraSettings_t game keys. No file from mod 762993 is used.",
        "measuredOn": "2026-12-28",
        "readableCount": len(mod_heroes),
        "unreadableCount": len(unreadable),
        "unreadable": unreadable,
        "heroes": mod_heroes,
        "default": {"display": "Unknown hero", "eyeHeightUnits": 80.625, "crouchHeightUnits": 53.75, "eyeHeightM": 1.536, "crouchHeightM": 1.024},
    }
    OUT_MOD.parent.mkdir(parents=True, exist_ok=True)
    OUT_MOD.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    js = OUT_MOD.with_suffix(".js")
    js.write_text("// Generated by study/fpv/tools/build_heights.py from hero-heights.json.\n"
                  "window.OPENLOCK_FPV_HEIGHTS = " + json.dumps(data, indent=2) + ";\n", encoding="utf-8")
    update_csharp_table(mod_heroes)
    summary = {
        "schema": "openlock.fpv.heights-summary/1",
        "heroes": len(mod_heroes),
        "failed": [item["hero"] for item in unreadable],
        "missingPivots": [item["hero"] for item in unreadable if "pivot" in item["reason"]],
        "unreadable": unreadable,
        "sourceFiles": len(mod_heroes),
        "warden": {
            "eyeHeightM": mod_heroes["warden"]["eyeHeightM"],
            "crouchHeightM": mod_heroes["warden"]["crouchHeightM"],
        } if "warden" in mod_heroes else None,
        "minEyeM": min(h["eyeHeightM"] for h in mod_heroes.values()) if mod_heroes else None,
        "maxEyeM": max(h["eyeHeightM"] for h in mod_heroes.values()) if mod_heroes else None,
        "tool": "Source2Viewer-CLI -o - per hero vmdl from the base game VPK",
        "evidence": "study/fpv/evidence/base-heroes/heights-raw.json",
    }
    SUMMARY.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print("wrote", OUT_MOD, "and", js, "with", len(mod_heroes), "heroes; unreadable =", len(unreadable))
    return 0 if not unreadable else 1


if __name__ == "__main__":
    raise SystemExit(main())
