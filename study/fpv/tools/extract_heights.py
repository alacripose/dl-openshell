"""Extract hero pivot heights for all 44 hero models from the base game VPK.

Runs Source2Viewer-CLI with `-o -` so only the decompiled .vmdl goes to stdout (no clip dump
on disk). Writes evidence/base-heroes/heights-raw.json with every hero's attachments and
CitadelCameraSettings_t values. The base game VPK is the only source; no mod 762993 file is read.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "evidence" / "base-heroes" / "heights-raw.json"
SCRATCH = ROOT / "mod" / ".scratch" / "heights"
CLI = Path("C:/Users/ala/Downloads/cli-windows-x64/Source2Viewer-CLI.exe")
BASE_VPK = Path("D:/SteamLibrary/steamapps/common/Deadlock/game/citadel/pak01_dir.vpk")

# Hero key -> vmdl path inside the base game VPK.
HEROES = {
    "archer": "models/heroes_staging/archer/archer.vmdl_c",
    "astro": "models/heroes_staging/astro/astro.vmdl_c",
    "bebop": "models/heroes_staging/bebop/bebop.vmdl_c",
    "chrono": "models/heroes_staging/chrono/chrono.vmdl_c",
    "digger": "models/heroes_staging/digger/digger.vmdl_c",
    "gigawatt_prisoner": "models/heroes_staging/gigawatt_prisoner/gigawatt_prisoner.vmdl_c",
    "haze": "models/heroes_staging/haze/haze.vmdl_c",
    "hornet": "models/heroes_staging/hornet_v3/hornet.vmdl_c",
    "kelvin": "models/heroes_staging/kelvin_v2/kelvin.vmdl_c",
    "magician": "models/heroes_staging/magician_v2/magician.vmdl_c",
    "mirage": "models/heroes_staging/mirage_v2/mirage.vmdl_c",
    "nano": "models/heroes_staging/nano/nano_v2/nano.vmdl_c",
    "shiv": "models/heroes_staging/shiv/shiv.vmdl_c",
    "viper": "models/heroes_staging/viper/viper.vmdl_c",
    "viscous": "models/heroes_staging/viscous/viscous.vmdl_c",
    "warden": "models/heroes_staging/warden/warden.vmdl_c",
    "yamato": "models/heroes_staging/yamato_v2/yamato.vmdl_c",
    "abrams": "models/heroes_wip/abrams/abrams.vmdl_c",
    "artist": "models/heroes_wip/artist/artist.vmdl_c",
    "baba": "models/heroes_wip/baba/baba.vmdl_c",
    "bookworm": "models/heroes_wip/bookworm/bookworm.vmdl_c",
    "chessmaster": "models/heroes_wip/chessmaster/chessmaster.vmdl_c",
    "deadpack": "models/heroes_wip/deadpack/deadpack.vmdl_c",
    "doorman": "models/heroes_wip/doorman_v2/doorman.vmdl_c",
    "drifter": "models/heroes_wip/drifter/drifter.vmdl_c",
    "dynamo": "models/heroes_wip/dynamo/dynamo.vmdl_c",
    "familiar": "models/heroes_wip/familiar/familiar_wip.vmdl_c",
    "fencer": "models/heroes_wip/fencer/fencer.vmdl_c",
    "frank": "models/heroes_wip/frank/frank.vmdl_c",
    "geist": "models/heroes_wip/geist/geist.vmdl_c",
    "inferno": "models/heroes_wip/inferno/inferno.vmdl_c",
    "ivy": "models/heroes_wip/ivy/ivy.vmdl_c",
    "lash": "models/heroes_wip/lash/lash.vmdl_c",
    "mcginnis": "models/heroes_wip/mcginnis/mcginnis.vmdl_c",
    "necro": "models/heroes_wip/necro/necro.vmdl_c",
    "nurse": "models/heroes_wip/nurse/nurse.vmdl_c",
    "pocket": "models/heroes_wip/pocket/pocket.vmdl_c",
    "priest": "models/heroes_wip/priest/priest.vmdl_c",
    "punkgoat": "models/heroes_wip/punkgoat/punkgoat.vmdl_c",
    "ratking": "models/heroes_wip/ratking/ratking.vmdl_c",
    "unicorn": "models/heroes_wip/unicorn/unicorn.vmdl_c",
    "vampirebat": "models/heroes_wip/vampirebat/vampirebat.vmdl_c",
    "werewolf": "models/heroes_wip/werewolf/werewolf.vmdl_c",
    "wraith": "models/heroes_wip/wraith/wraith.vmdl_c",
}

CAMERA_KEYS = {
    "m_flCameraSideOffset": "cameraSideOffsetUnits",
    "m_flCameraBackOffset": "cameraBackOffsetUnits",
    "m_flCameraBackOffsetAiming": "cameraBackOffsetAimingUnits",
    "m_flCameraHeightStanding": "cameraHeightStandingUnits",
    "m_flCameraHeightCrouching": "cameraHeightCrouchingUnits",
}

NUM = r"[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?"


def decompile(hero: str, path: str) -> str:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    done = subprocess.run(
        [str(CLI), "-i", str(BASE_VPK), "-f", path, "-o", "-"],
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180,
    )
    if done.returncode != 0 or "relative_origin" not in done.stdout:
        raise RuntimeError(f"{hero}: dump failed exit={done.returncode}: {done.stderr[-300:]}")
    (SCRATCH / f"{hero}.vmdl").write_text(done.stdout, encoding="utf-8")
    return done.stdout


def parse(hero: str, text: str) -> dict:
    attachments = {}
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if 'name = "' not in line:
            continue
        m = re.search(r'name = "([^"]+)"', line)
        if not m:
            continue
        name = m.group(1)
        for j in range(i + 1, min(i + 6, len(lines))):
            om = re.search(r"relative_origin\s*=\s*\[\s*(" + NUM + r"),\s*(" + NUM + r"),\s*(" + NUM + r")\s*\]", lines[j])
            if om:
                if name not in attachments:
                    attachments[name] = [float(om.group(1)), float(om.group(2)), float(om.group(3))]
                break

    camera = {}
    for i, line in enumerate(lines):
        if 'game_class = "CitadelCameraSettings_t"' in line:
            for j in range(i, min(i + 30, len(lines))):
                km = re.search(r"(m_fl\w+)\s*=\s*(" + NUM + ")", lines[j])
                if km and km.group(1) in CAMERA_KEYS:
                    camera[CAMERA_KEYS[km.group(1)]] = float(km.group(2))
                if "m_vCameraParrotOffset" in lines[j]:
                    break
            break

    generic = {}
    for i, line in enumerate(lines):
        if 'game_class = "CCitadelHeroModelGameData_t"' in line:
            for j in range(i, min(i + 40, len(lines))):
                km = re.search(r"(m_fl\w+)\s*=\s*(" + NUM + ")", lines[j])
                if km:
                    generic[km.group(1)] = float(km.group(2))
                if "m_strZiplineAttachFX_AttachmentName" in lines[j]:
                    break
            break

    model = text.splitlines()[0].split("/")[-1].replace(".vmdl", "") if text else hero
    return {"model": model + ".vmdl", "camera": camera, "attachments": attachments, "generic": generic}


def main() -> int:
    raw = {"schema": "openlock.fpv.heights-raw/1", "unit": "Source 2 units (0.01905 m)",
           "source": "Base game pak01_dir.vpk hero .vmdl files decompiled with Source2Viewer-CLI -o -",
           "heroes": {}, "unreadable": []}
    unreadable = []
    for hero, path in HEROES.items():
        try:
            text = decompile(hero, path)
            rec = parse(hero, text)
            rec["sourceFile"] = path
            raw["heroes"][hero] = rec
            piv = rec["attachments"]
            print(f"{hero:18s} stand={piv.get('standing_pivot')} crouch={piv.get('crouching_pivot')} cam={rec['camera'].get('cameraHeightStandingUnits')}", flush=True)
        except Exception as exc:  # noqa: BLE001
            unreadable.append({"hero": hero, "sourceFile": path, "reason": str(exc)[:300]})
            print(f"FAIL {hero}: {exc}", file=sys.stderr, flush=True)
    for hero, rec in sorted(raw["heroes"].items()):
        missing_keys = [k for k in ("standing_pivot", "crouching_pivot") if k not in rec.get("attachments", {})]
        if missing_keys:
            unreadable.append({"hero": hero, "sourceFile": rec.get("sourceFile", HEROES[hero]),
                               "reason": "missing attachment: " + ", ".join(missing_keys)})
    raw["heroes"] = dict(sorted(raw["heroes"].items()))
    raw["unreadable"] = unreadable
    OUT.write_text(json.dumps(raw, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT}: {len(raw['heroes'])} heroes; unreadable={unreadable}")
    return 1 if unreadable else 0


if __name__ == "__main__":
    raise SystemExit(main())
