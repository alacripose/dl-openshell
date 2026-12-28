# For Ala: openlock first-person viewmodel

Read this first in the morning. It says what the mod does, what is proven, and how to finish the check.

## What the mod is

The mod holds the game camera in first person at the hero eye height. Crouch uses the hero crouch height. It draws the reticle, the gun viewmodel and a height ruler on the left.

The table covers all 44 base game hero models. Each record carries its name, pivot heights and source vmdl path. All 44 source paths exist in the base game VPK list and no hero row is unreadable.

The gun pose follows the reticle. A close wall pulls the grip back along the aim line. The muzzle stays in front of the wall and the barrel still aims at the reticle.

## Two reticle settings

| Setting | Default | How to select it | What it does |
|---|---|---|---|
| Centre | yes | `dw_fpv_reticle centre`, `openlock_fpv reticle centre`, or `Reticle` in the plugin config | keeps the gun low and right, clear of the screen centre |
| Lowered | no | `dw_fpv_reticle lowered`, `openlock_fpv reticle lowered`, or `Reticle` in the plugin config | moves reticle, gun anchor and barrel down together |

Centre is the default. The overlay reads the choice from host attribute `dwv_fpv_reticle`. A server console or a client console can set `dw_fpv_reticle`.

## What is proven, and by what

The model tests, the build, and the packing all passed on this machine. The table lists the result and the receipt.

| Proof | Result | Receipt or source |
|---|---|---|
| Hero height table | 44 heroes, 44 source paths, 0 unreadable | `study/fpv/mod/data/hero-heights.json`, `study/fpv/evidence/base-heroes/heights-summary.json` |
| Pose solver | 44 heroes x 5 animations x 2 reticles, 440 states, 0 failures | `study/fpv/evidence/fpv-node-test.json` |
| Clearance range | 0.135 to 0.293 view units | `study/fpv/evidence/fpv-node-test.json` |
| Lowest clearance | recoil with reticle lowered, 0.135 | `study/fpv/evidence/fpv-node-test.json` |
| Highest clearance | reload with reticle centred, 0.293 | `study/fpv/evidence/fpv-node-test.json` |
| Aim zone | no hero gun enters the aim zone in any state | `study/fpv/evidence/fpv-node-test.json` |
| Node test | 149 checks, 0 failed | `study/fpv/tools/fpv_test.js` |
| Prose gate | pass, 5 prose files, 1,129 strings, 0 findings | `study/fpv/evidence/prose-gate.json` |
| Addon build | installer BuildOnly exit 0, 5 addon resources compiled, 0 failed | `study/fpv/evidence/t-lark-0006-release.json` |
| Addon VPK | 47,538 bytes, 6 files, sha256 `feb92e4852de12ecb27506cc42eb7349956bed00fefa20469033f5130e498b6e` | `dist/openlock_fpv/pak01_dir.vpk` |
| Plugin build | 0 warnings, 0 errors, version 1.3.0 | `study/fpv/evidence/t-lark-0006-release.json` |
| Plugin DLL | 17,920 bytes, sha256 `7adf5b32c4791409c76e7503f184d92296247b801ae0ff28e88a5654c4ed3a36` | `study/fpv/mod/plugin/bin/Release/net10.0/OpenlockFpv.dll` |

The pose solver does not read hero height. Hero height sets the camera height and the left ruler. All 44 heroes therefore return the same clearance range.

No hero fails the aim-zone check. The old raised-gun before pose still fails the centre guard. No hero in the current table uses that pose.

## What is not proven

The live match did not run. No in-game capture exists yet. The game tree has no new FPV addon or plugin files from this build.

The pose matrix proves the model only. It does not prove the in-game view, the Ready handshake, or the connect path. The wall limit also stays unproven in game.

Drive C: has about 2.6 GB free as I write this. The table below gives the exact figure.

| Machine fact | Value |
|---|---|
| Drive C: free at 22:01 MST | 2,599.8 MB |
| Capture script disk floor | 1,024 MB |
| Capture script game disk floor | 512 MB |

The capture script still checks free commit memory and physical memory before it starts. Close Deadlock and Deadworks first, and keep Steam open.

## The one command that finishes it

Run this command from the openlock project folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File study/fpv/tools/fpv_live_capture.ps1
```

The script starts a local server, switches hero, captures both reticles for archer and abrams, and restores `gameinfo.gi`. It commits the live receipt through the door. It never calls `install.ps1`.

`install.ps1` stays a separate step for Ala's word. This build did not touch the landing page, repository settings, or the game tree. The release note sits in `study/fpv/RELEASE.md`.
