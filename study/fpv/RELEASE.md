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

Run `install.ps1` only when the game is closed and Ala gives her word. The capture script uses a manual mount path and never calls `install.ps1`.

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

## What this mod does not do yet

- No live match proof yet. No in-game capture has run.
- The mod has height records for seven heroes so far: archer, haze, kelvin, viscous, shiv, bebop and abrams.
- Wall clearance runs in the pose solver. It remains unproven in game.
