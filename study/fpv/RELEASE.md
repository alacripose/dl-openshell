# openlock first-person viewmodel release note

| Field | Value |
|---|---|
| Addon version | 1.3.0 |
| Release receipt | `study/fpv/evidence/t-lark-0006-release.json` |
| Scope | openlock FPV addon and Deadworks plugin |

## What this changes for a player

The mod holds the camera at the hero eye height. Crouch uses the hero crouch height.

The reticle controls the aim point and the gun pose together. Centre keeps the gun low and right. Lowered drops the reticle, gun anchor and barrel together.

A close wall retracts the gun grip along the aim line. The muzzle stays in front of the wall. The barrel still aims at the reticle.

The left ruler shows measured eye and crouch heights in metres.

## Two reticle settings

| Setting | Value | How a player selects it |
|---|---|---|
| Centre | `centre` | default, `dw_fpv_reticle centre`, `openlock_fpv reticle centre`, or `Reticle` in the plugin config |
| Lowered | `lowered` | `dw_fpv_reticle lowered`, `openlock_fpv reticle lowered`, or `Reticle` in the plugin config |

The default setting is centre. Centre keeps the gun low and right. Lowered drops the reticle, gun anchor and barrel to the lowered aim point.

A server console and a client console can set `dw_fpv_reticle`. The overlay receives the choice as host attribute `dwv_fpv_reticle`.

## What it needs installed

| Item | Path |
|---|---|
| Deadlock game | `D:\SteamLibrary\steamapps\common\Deadlock` or the player's install path |
| Deadworks server plugin DLL | `game/bin/win64/managed/plugins/OpenlockFpv.dll` |
| FPV addon VPK | `game/citadel/addons/mods/openlock_fpv/pak01_dir.vpk` |
| SearchPaths entry | `Game citadel/addons/mods/openlock_fpv` in `game/citadel/gameinfo.gi` |
| Deadworks client bootstrap | `game/citadel/deadworks_mods/pak01_dir.vpk` |
| Deadworks SearchPaths entries | `Game citadel/deadworks_mods` and `addonroot citadel/deadworks_addons` in `game/citadel/gameinfo.gi` |

`install.ps1` builds the addon VPK from `study/fpv/mod`. It copies the VPK and the plugin DLL.

Close the game and get Ala's word before you run `install.ps1`. The capture script uses a manual mount path and never calls `install.ps1`.

## How to turn it off

For a temporary stop, run `openlock_fpv off` in the server console. Set `Enabled` to `false` in the plugin config to keep the camera off across restarts.

The plugin config sits at `game/bin/win64/configs/OpenlockFpvPlugin/OpenlockFpvPlugin.jsonc`.

## Rollback line

1. Close Deadlock and Deadworks.
2. Delete `game/citadel/addons/mods/openlock_fpv/pak01_dir.vpk` and the folder `game/citadel/addons/mods/openlock_fpv`.
3. Open `game/citadel/gameinfo.gi` and remove the line `Game citadel/addons/mods/openlock_fpv`.
4. Delete `game/bin/win64/managed/plugins/OpenlockFpv.dll`.
5. Delete `game/bin/win64/configs/OpenlockFpvPlugin/OpenlockFpvPlugin.jsonc` to remove saved settings.
6. Restore `game/citadel/gameinfo.gi` from `game/citadel/gameinfo.gi.pre-openlock-fpv` when that backup exists. This step also removes the Deadworks bootstrap SearchPaths lines that the capture script adds.
7. Delete `game/citadel/deadworks_mods/pak01_dir.vpk` only when Deadworks did not install it. The launcher owns that file on a normal install.
8. Start Deadlock. The game loads no FPV plugin and no FPV overlay, so the vanilla camera returns.

After steps 2 to 5, the game has no FPV addon and no FPV plugin. Step 6 restores the original `gameinfo.gi` from this machine.

Keep `game/citadel/deadworks_mods_off/pak01_dir.vpk` in place. The launcher keeps that copy.

## Height table and pose check

The height table covers all 44 base game hero models. Each hero record carries its name, pivot heights and source vmdl path. All 44 models read with both pivots.

The unreadable list is empty. A future failed model will list its hero, source path and reason.

The pose solver ran idle, walk, recoil, reload and lean for every hero. It ran both reticle settings and covered every pose state. The table below gives the clearance range.

| Pose result | Value |
|---|---|
| Clearance range | 0.135 to 0.293 view units |
| Lowest state | recoil, reticle lowered, clearance 0.135 |
| Highest state | reload, reticle centred, clearance 0.293 |
| Failed heroes | none |

No hero gun sits in the aim zone in any state. A hero with its gun in the aim zone is a fault. None of the 44 base heroes has that fault in the solver.

The pose solver does not read hero height. Hero height sets the camera height and the left ruler. All 44 heroes therefore return the same clearance range.

The run proves the model across the table. It does not prove the view in game.

## What this mod does not do yet

- No live match proof yet. No in-game capture has run.
- Wall clearance runs in the pose solver. It remains unproven in game.
- The pose matrix covers the solver only. It does not prove the in-game view.
