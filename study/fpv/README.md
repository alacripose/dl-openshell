# openlock first-person viewmodel

| Field | Value |
|---|---|
| Source study | `study/fpv/STUDY.md` |
| Reference mod | GameBanana 762993, CC BY-NC-ND 4.0, study only |
| Our files | original, no copied asset, code or file |
| Module version | 1.3.0 |
| Start here page | `study/fpv/FOR-ALA.md` |
| Release note | `study/fpv/RELEASE.md` |

## What it does

- The camera holds first person at the hero eye height. Each hero uses the pivot height from its game model.
- The reticle setting picks the aim point. The gun pose solves its anchor, rotation and muzzle from that aim point.
- Animation moves the grip. The same solve re-points the barrel at the reticle on every frame.
- A centred reticle keeps the gun low and right, clear of the centre and the target.
- A lowered reticle drops the reticle, gun anchor and barrel to the lowered aim point together.
- A wall limit retracts the gun grip along the aim line when a wall is close. The muzzle stays in front of the wall and the barrel still aims at the reticle.
- A height ruler on the far left shows hero eye height and crouch height in metres. Its values come from base game hero vmdl pivots for all 44 hero models.

## Settings

| Setting | Values | Where | Effect |
|---|---|---|---|
| `Reticle` | `centre` (default), `lowered` | plugin config, `dw_fpv_reticle` convar, `openlock_fpv reticle` command, host attribute `dwv_fpv_reticle` | moves reticle, gun anchor and barrel together |
| `Enabled` | `true`, `false` | plugin config, `openlock_fpv on` or `openlock_fpv off` | releases or holds the first-person camera |
| `FirstPersonDistance` | default `0` | plugin config | camera distance behind the hero |
| `LerpSeconds` | default `0.18` | plugin config | pull-in time in seconds |
| `HoldSeconds` | default `0.5` | plugin config | camera hold renewal time in seconds |
| `LoweredSideOffset` | default `-8` | plugin config | sideways camera shift in lowered mode |
| hero | hero id, for example `archer` | host attribute `dwv_fpv_hero` | selects the ruler record |

## Commands

| Command | Effect |
|---|---|
| `openlock_fpv status` | shows enabled state, reticle setting and held player count |
| `openlock_fpv reticle centre` | centres the reticle and moves the gun low right |
| `openlock_fpv reticle lowered` | lowers the reticle and moves the gun to the lowered aim point |
| `openlock_fpv on` | enables the first-person camera |
| `openlock_fpv off` | releases the camera to the game |
| `openlock_fpv_hero archer` | switches the local player to the archer hero on the server |
| `openlock_fpv_hero abrams` | switches the local player to the tall abrams hero on the server |
| `dw_fpv_reticle centre` | sets the reticle convar from a player or the server console |
| `dw_fpv_reticle lowered` | sets lowered mode from a player or the server console |

## Files

| File | Role |
|---|---|
| `mod/panorama/scripts/openlock_fpv_viewmodel.js` | shared ES5 geometry model for reticle, gun solve, animation, clearance and ruler |
| `mod/panorama/scripts/openlock_fpv_hud.js` | Panorama glue that reads host attributes and places reticle, gun and ruler |
| `mod/panorama/layout/openlock_fpv.xml` | overlay layout |
| `mod/panorama/styles/openlock_fpv.css` | overlay styles |
| `mod/plugin/OpenlockFpvPlugin.cs` | Deadworks plugin entry and `openlock_fpv` command |
| `mod/plugin/OpenlockFpvCamera.cs` | holds `CameraSetting.Distance`, `VerticalOffset` and `HorizontalOffset` |
| `mod/plugin/OpenlockFpvHeroTable.cs` | eye and crouch heights in game units |
| `mod/data/hero-heights.json` | measured hero eye and crouch heights in metres |
| <a href="mod/witness/fpv_witness.html">local witness page</a> | local browser witness that draws the model |
| `mod/proof/` | before, after-centre, after-lowered and after-wall captures plus receipt |

## Install

`install-client.ps1` calls `install.ps1`. That script builds the first-person overlay as its own client addon VPK.
The script compiles the overlay sources from `study/fpv/mod` with the game's resource compiler.

It packs `dist/openlock_fpv/pak01_dir.vpk` and copies it to `game/citadel/addons/mods/openlock_fpv/pak01_dir.vpk`.
It adds `Game citadel/addons/mods/openlock_fpv` to `gameinfo.gi` SearchPaths as a second entry beside the shell addon.

1. Run `install-client.ps1` from the openlock checkout. Close the game first.
2. `install-client.ps1` calls `install.ps1`. That script builds the server plugin with `dotnet build -c Release study/fpv/mod/plugin/OpenlockFpv.csproj -p:DeadworksDir=<game>/bin/win64` and copies `OpenlockFpv.dll` into `game/bin/win64/managed/plugins`.
3. Manual step on a machine without `dotnet`: build with `dotnet build -c Release study/fpv/mod/plugin/OpenlockFpv.csproj -p:DeadworksDir=<game>/bin/win64`, then copy `study/fpv/mod/plugin/bin/Release/net10.0/OpenlockFpv.dll` into `game/bin/win64/managed/plugins`. The Deadworks server loads this DLL. The installer warns and keeps this step when `dotnet` is absent.
4. Start the Deadworks server. Set `Reticle` in the plugin config or run `openlock_fpv reticle lowered` in game.
5. Follow the rollback line in `study/fpv/RELEASE.md` to remove every file and SearchPaths line.

The PowerShell parser accepted `install.ps1` after I added the plugin DLL step. The packer wrote and read back a five-file test VPK. The plugin built with `0` warnings and `0` errors, and the receipt is `evidence/installer-wiring.json`.

We did not run the full installer on this desktop. The game was running, an online match was active, and drive C: had little free space.

## Live capture

The live capture runs with one command. The script checks free disk, commit memory and physical memory first. It refuses with one plain line before it starts a server or a match.

Close Deadlock and Deadworks, and keep Steam open. Free drive C: and commit memory to the levels in the table below. Type this single command in PowerShell from the openlock folder.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File study/fpv/tools/fpv_live_capture.ps1
```

| Preflight check | Refuse below | Value at check |
|---|---|---|
| Drive C: free | 1024 MB | 57 MB |
| Game drive free | 512 MB | 23 GB |
| Free commit memory | 6144 MB | 589 MB |
| Free physical memory | 2048 MB | 2913 MB |
| Running Deadlock or Deadworks | 0 processes | Deadlock open |

The script builds the plugin DLL and ensures the FPV addon VPK. It compiles and packs the addon when the installed copy is missing or stale.

It copies the VPK under `game/citadel/addons/mods/openlock_fpv` and adds its SearchPaths line. This is the manual fallback until the full `install.ps1` can run.

It also prepares the Deadworks client bootstrap copy and its SearchPaths lines when they are missing. The overlay cannot reach Ready without that bootstrap.

The server console commands are `dw_openlock_fpv status`, `dw_openlock_fpv_hero archer|abrams` and `dw_fpv_reticle centre|lowered`. The bare names `openlock_fpv` and `openlock_fpv_hero` return no status text. The `archer` value selects `Heroes.Orion`, and `abrams` selects `Heroes.Atlas`.

The RCON client reads one reply per command. Deadworks sends the reply with the command's own id and the full text in that packet.

The script waits for a short idle timeout to end the reply. A command with no output then returns an empty string.

It mounts the overlay with `UI.Panel.LoadXml` on `openlock-fpv`. The shell owns only its own UI panels, so it has no FPV mount.

The reticle reads the host attribute `dwv_fpv_reticle`. The convar `dw_fpv_reticle` feeds that attribute through the server plugin. The script sets the convar on the server console, and Deadworks also lets a client set it.

The script starts the server with `-nomaster` and records whether it sent the one `steam://connect` retry. It widens that retry window to 30 seconds and records the wait and outcome.

The script restores `gameinfo.gi` from its backup after the run and records that restore. It writes marked tails for the server, client and capture logs. The receipt carries a timestamped `runLog` so the next person can follow the run step by step.

It commits the live receipt and captures through the door after the run, even when the run fails. The receipt records the native client width and height for each capture.

### Cursor controller and halo cursor

Two separate tools move the cursor. The receipt names both.

The family rule is that the cursor stays on while an agent connects and works. That holds with games open and in any color.

### The arrow theme

The arrow is the built-in theme `cua.default` under the MIT licence. It comes from Cua Driver, the open-source trycua/cua project. The family borrows it under MIT and does not claim it as family work.

To get a family theme, build a custom theme with `cua-driver cursor-theme` and install it locally.

### Start the family cursor

This cursor is the agent's own cursor. Each connected agent has one. It is not a follower of the human mouse pointer.

Run this command from the openlock folder. It opens cursor session `family-halo` and places the agent cursor at a clear resting spot. Pass `-X` and `-Y` to pick another spot, so the cursor does not cover a game HUD.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File study/fpv/tools/halo_cursor.ps1
```

From another folder, put the full path to `study/fpv/tools/halo_cursor.ps1` after `-File`.

Each connected agent runs its own loop with its own `-Session` label. The driver draws that label under the arrow, so a civilian puts their own name there. For the civilian Lark, add `-Session Lark` to that command.

Any agent moves its cursor over the MCP surface to what it reads or acts on. It calls `cua-driver.exe call move_cursor` and puts the JSON argument on standard input. A move call returns after the glide ends.

The glide moves the arrow along a path from the old point to the new point. It does not jump. `glide_duration_ms` sets the glide time, and the script sets it to just under one second.

The loop runs only while an agent works. It reads `get_session` for `idle_seconds`, which counts the time since the last cursor move. When no agent move has come for two minutes, the loop stops and releases the cursor.

It does not start again by itself. Stop the loop with Ctrl+C in its window.

While the agent works quietly, the cursor stays still and keeps the theme's resting look. The loop runs no idle circuit, because a cursor move plays the theme's action animation.

The driver hides an idle cursor after one minute. The loop does not wake it with a move.

The next stage Ala named is a Skydive-style cursor stream over the MCP surface. That stream will carry one cursor per connected agent.

It will cross freely between the Debian and Windows machines. This loop is the first step: one local session and one overlay on this machine.

Ala also wants each cursor to show a message bubble above it, that the other cursors read. The local driver 0.28.2 has no bubble tool yet. This loop does not build bubbles yet.

A bubble will wait on a driver call that sets text above a session cursor. The message text will travel as a separate per-session message record on the shared stream. Other cursors will read that record.

### Turn record

The shared stream lives in `logs/stream` inside the openlock folder. It holds one record per turn and the capture that goes with it.

A door turn writes the record by itself. After every commit, the git post-commit hook calls one script with the commit author's name as the session. The script takes one desktop capture, the cursor point and the agent's name.

The hook records only when the commit author is a known civilian name. The names come from the family roster file at `F:/Documents/systems_orchestration_manager/orchestration-devkit/roster.json`. Set `OPENLOCK_FAMILY_ROSTER` to read another copy.

When the roster fails to load, the hook falls back to `study/fpv/tools/civilian-names.txt`. The roster wins when both exist, so a new civilian flows in without editing the list. The hook passes the author to `-CheckName` first, so a skip never opens the driver.

A commit by Ala or a plain tool writes no record and prints nothing.

The script writes the record and the page in the same call. It checks the capture hash and stops with a loud refusal and a non-zero exit on a mismatch.

When the screen capture fails, the script stops with one loud stderr line and exit 4. The hook relays that line as `TURN RECORD SKIPPED` and the commit stands.

The ticket comes from `DEVKIT_TICKET` when the door sets that variable. When it is empty or absent, `door.ticket` carries the commit head. The record never invents a ticket.

The same one call runs by hand or from a loop:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File study/fpv/tools/turn_record.ps1 -Session Lark
```

The hook lives in `.githooks/post-commit`, and the repository sets `core.hooksPath` to `.githooks`. Every clone therefore runs this hook on each commit.

The hook gets the agent's name from the commit author. The turn id comes from the door turn. It is `door-` plus the first twelve characters of the commit the door carried.

Pass `-DoorResult <file>` to read the head and ticket from the door result JSON. `-Turn` overrides the id.

The loop appends each point it moves the cursor to as one line in `logs/stream/cursor.jsonl`. The turn script takes the cursor point from the driver when the driver reports one. When the driver reports none, it takes the last point for that session from the cursor list.

Pass `-X` and `-Y` to set the point directly, for example after the agent moved the cursor itself.

The record lands in `logs/stream/turns/<turn>.json` and adds one line to `logs/stream/stream.jsonl`. The capture is a PNG in `logs/stream/captures`. The page lands in `logs/stream/latest-turn.html`.

To read the last record back and check the capture hash, pass `-Read latest` to the same script.

### Stream reader

`stream_reader.ps1` rebuilds or shows the latest turn for a person: who worked, the cursor point and the capture. It writes one local file and opens no port.

The turn record already writes `logs/stream/latest-turn.html` in the same call. To rebuild the page for a turn, run this command with `-Turn <turn>`. Then open the page in a browser.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File study/fpv/tools/stream_reader.ps1
```

The script checks the capture against the record hash and embeds the capture in the page. One file then shows everything. Pass `-Out <file>` to write the page elsewhere.

### What remains

- Bubbles wait on a driver call that sets text above a cursor. They also need a per-session message record on the same stream.
- The per-agent MCP surface over the lifestream is not built.
- The Debian side is with Marlowe and Oriel.
- A newcomer needs three scripts: `halo_cursor.ps1`, `turn_record.ps1` and `stream_reader.ps1`. All three sit in `study/fpv/tools`.
- The git hook runs the record after every commit by a civilian name.

| Tool | Job | Reuse |
|---|---|---|
| `soul-lens/tools/drive.py` | Moves the real pointer. It focuses the game window and parks the real pointer out of the way. | `drive.py focus`, then `drive.py move <x> <y>`. Set `OPENLOCK_CURSOR_CONTROLLER` to use another copy. |
| `cua-driver` agent cursor | Draws the agent cursor with Cua Driver's built-in theme `cua.default` (borrowed under MIT) as a click-through overlay. The theme color animates, and it never moves the real pointer. | See below. Set `OPENLOCK_HALO_DRIVER` to use another copy. |

On this machine the halo client is `AppData/Local/Programs/Cua/cua-driver/bin/cua-driver.exe` (cua-driver 0.28.2). The scheduled task `cua-driver-serve` starts its daemon at logon on the named pipe `\\.\pipe\cua-driver`. The daemon config is `~/.cua-driver/config.json`, with `agent_cursor.enabled` true.

The pink arrow is Cua Driver's built-in theme `cua.default` version 2.0.0 (profile `cua-driver-actions-v2`), borrowed under MIT. The script turns it on for the session `openlock-fpv` with these calls. Put the JSON argument on standard input, because PowerShell removes its double quotes from a direct argument.

```powershell
'{"session":"openlock-fpv","enabled":true}' | cua-driver.exe call set_agent_cursor_enabled
'{"session":"openlock-fpv","theme_id":"cua.default","reduced_motion":"off"}' | cua-driver.exe call set_agent_cursor_theme
```

It moves the overlay with `cua-driver.exe call move_cursor` and a JSON argument. The JSON names the session and the screen point. The overlay sits at 84 percent of the client width and 22 percent of the client height.

Both values are in screen pixels. The overlay hides after 20 seconds without motion. The script moves it again right before each capture.

The script raises the game window before it moves the halo. A foreground change after the move put the game above the overlay in attempt 8.

The capture reads the screen with `CopyFromScreen`. That puts the pink arrow in the PNG.

Each capture records `haloPixels` and `haloVisible`. The check counts pink pixels near the park point. It compares them with the halo color sampled from the desktop arrow.

The receipt holds the driver path and version, the daemon pid, the config path and the theme fields. It also holds every switch and move command, and the cursor state before and after the switch.

The script refuses with exit code 3 and one line on this machine. No server or client starts while preflight fails. The capture itself waits for machine room.

| Output | Path |
|---|---|
| Archer centred | `mod/proof/live-archer-centre.png` |
| Archer lowered | `mod/proof/live-archer-lowered.png` |
| Abrams centred | `mod/proof/live-abrams-centre.png` |
| Abrams lowered | `mod/proof/live-abrams-lowered.png` |
| Receipt | `mod/proof/live-capture.json` |
| Server log | `mod/proof/live-capture-server.log` |

## Proof

The three captures share one hero, one shot position and first person on. The hero is archer. The target is a 1.80 m enemy at 4.0 m on the lane.

| Proof fact | Value |
|---|---|
| Canvas size | 1280 by 800 |
| Hero | archer |
| Reticle modes | centred and lowered |
| Wall limit state | wall depth 0.72 |
| Witness page | <a href="mod/witness/fpv_witness.html">local witness page</a> |

| Image | Line |
|---|---|
| `mod/proof/before.png` | Before: reticle centred and the old raised gun covers the aim zone, clearance 0.000 |
| `mod/proof/after-centre.png` | After, reticle centred: gun sits low right, clearance 0.232, target and ruler clear |
| `mod/proof/after-lowered.png` | After, reticle lowered: reticle, gun and barrel drop together, clearance 0.343 |
| `mod/proof/after-wall.png` | Wall limit: grip retracts along the aim line, wall clearance 0.080, aim clearance 0.376 |

The witness is the visual surface. The Node test in `study/fpv/tools/fpv_test.js` passes all checks against the same module.
The receipt is `evidence/fpv-node-test.json`.

## Live match attempt

Deadworks v0.6.10 accepted the installed Deadlock build. The bootstrap resolved the four missing signatures, and the server loaded `openlock-fpv` v1.2.0.

| Live fact | Value |
|---|---|
| Deadworks version | v0.6.10, tag commit `31b922aa` |
| Deadworks build 6965 pull | PR 123, merge commit `65d9ea26` |
| Deadlock build | 6965 |
| Bootstrap refusal | none |
| Plugin load | observed, `[PluginLoader] Loaded plugin: openlock-fpv` |
| Match spawn | stopped at `Spawn Server: dl_midtown` |
| Refusal | `FATAL ERROR: ***** OUT OF MEMORY! /+/ Attempted allocation size: 92034376 ****` |
| Free virtual memory at idle | `44,548 KB` of `29,671,792 KB` |
| Pagefile | `12,722 MB`, fixed on drive C: |
| Drive C: free | `137 MB` |
| Minidump | `deadworks_2026_1227_201945_0_error.mdmp` |
| Receipts | `evidence/deadworks-v0610.json`, `mod/proof/live-proof.json` |
| Server logs | `mod/proof/live-server-v0610.log`, `mod/proof/live-server-v0610b.log` |

The second refusal is memory. Free virtual memory was low with the server idle, and the pagefile stays fixed on drive C:.

A second attempt stopped with an out-of-memory minidump during match spawn. The running Deadlock client was in an active online match with other players. I did not use that client.

The installer packs `openlock_fpv`, but I have not mounted it in the game. `install.ps1` did not run.

The plugin camera hold now starts `Maintain` after `LerpSeconds`. The plugin mounts the overlay and sends `fpv_reticle` and `fpv_hero` values.

These plugin changes build, but they did not run in a live match.

One thing to unblock: close Deadlock and free commit memory. Add pagefile headroom on D: or close unused apps. Then run the full `install.ps1` and connect a fresh local client.

### T-LARK-0004 result

The capture script compiles the first-person addon with the Reduced CSDK 13 compiler. The layout root panel no longer carries an id attribute, because the compiler rejects it. The addon now packs to a readable VPK with five compiled resources and one source layout.

The script passed its parser check and its refusal check on this machine. The refusal exited with code 3 and printed one line. No server, client or match started.

| T-LARK-0004 fact | Value |
|---|---|
| Script | `study/fpv/tools/fpv_live_capture.ps1` |
| Refusal result | exit 3, one stdout line, empty stderr |
| Addon VPK | 43,946 bytes, 6 files |
| Plugin build | 0 warnings, 0 errors, v1.3.0 |
| Hero switch | `openlock_fpv_hero archer` then `openlock_fpv_hero abrams` |
| Hero enum mapping | `Heroes.Orion`, `Heroes.Atlas` |
| Reticle convar | `dw_fpv_reticle`, host attribute `dwv_fpv_reticle` |
| Overlay mount | `UI.Panel.LoadXml` on `openlock-fpv`, the shell owns no FPV mount |
| Scratch removed | `study/fpv/mod/.scratch` |
| Scratch bytes freed | 26,382,797 bytes |
| Backup bytes freed | 26,301,540 bytes, 10 files |
| Cost | old v0.6.2 backup removed, v0.6.10 release recorded, `.reference/deadworks-v0.6.2.zip` remains |
| Live capture | not run, waiting for machine room |

My scratch cleanup removed `study/fpv/mod/.scratch`. That folder held the old Deadworks v0.6.2 backup and my drafting files. The v0.6.10 release stays recorded with its URL and checksum.

The reference archive `.reference/deadworks-v0.6.2.zip` remains. Rollback to v0.6.2 would need a fresh install.

The capture script builds, but I did not run a live match. The refusal check is the only runtime check so far. Live captures need the machine room described in the Live capture section.

### T-LARK-0005 preflight

The preflight receipt sits in the evidence folder. It checks the facts the capture script depends on against the game files and the family sources.

| Preflight item | Value |
|---|---|
| Preflight receipt | `evidence/t-lark-0005-preflight.json` |

| Preflight fact | Source | Script verdict |
|---|---|---|
| Archer is `Heroes.Orion`, game hero id 17 | Game `scripts/heroes.vdata_c`, family extraction lines 31591 and 31601 | right |
| Abrams is `Heroes.Atlas`, game hero id 6 | Game `scripts/heroes.vdata_c`, family extraction lines 10224 and 10234 | right |
| Reticle reads `dwv_fpv_reticle` | `openlock_fpv_hud.js` line 30 | right, wording clarified |
| Reticle convar is `dw_fpv_reticle` | `OpenlockFpvPlugin.cs` lines 32-44 | right |
| Panel is `openlock-fpv` with `openlock_fpv.xml` | Plugin lines 13-14, shell files mount their own panels | right |
| Ready needs `dw_addon.js` and `DWAddon.register` | Deadworks UI docs, shell `openlock_server_mount.js` | wrong, fixed |
| Client bootstrap needs `deadworks_mods` mount | Deadworks content docs, launcher backup, game files | wrong, fixed |
| Ready signal is `overlay addon state=Ready` | Plugin lines 114-124 | right after fix |
| Port is `27067` | Server docs and `deadworks.jsonc` has no port key | right |
| Server flag `-nomaster` | Deadworks content discovery docs | wrong, fixed |
| Native client size in receipt | `OpenlockCapture.CaptureClient` | right |
| `steam://connect` retry recorded | Script retry branch | wrong, fixed |

The game had the Deadworks client bootstrap VPK only in `deadworks_mods_off`, with no SearchPaths line. The FPV overlay also lacked the runtime addon handshake, so it could not reach Ready. The script now prepares the bootstrap mount and the layout registers through `DWAddon`.

The layout now includes `s2r://panorama/scripts/dw_addon.js` and the HUD script calls `DWAddon.register`. The server now launches with `-nomaster`. The receipt now records `steamRetryUsed`.

| T-LARK-0005 check | Result |
|---|---|
| Parser | pass |
| Node syntax | pass |
| Refusal | exit 3, one stdout line, empty stderr |
| Node test | 138 checks, 0 failed |
| Addon compile | 5 resources compiled, 0 failed |
| Addon VPK | 44,558 bytes, 6 files |
| Live capture | not run, waiting for machine room |

The live capture is still unrun. No match started. The Ready handshake and the `+connect` path stay open until Ala runs the script with room.

### T-LARK-0006 release

The release build ran through the installer path with `install.ps1 -BuildOnly`. The installer built the shell and the first-person addon without touching the install tree. The addon version is `1.3.0`.

| Release item | Value |
|---|---|
| Release receipt | `study/fpv/evidence/t-lark-0006-release.json` |
| Release note | `study/fpv/RELEASE.md` |
| Installer path | `install.ps1 -BuildOnly`, exit 0 |
| Packer output | `packed 6 file(s), 44558 bytes at <repo>/dist/openlock_fpv/pak01_dir.vpk` |
| Addon VPK | 44,558 bytes, sha256 `092e5f554f4d54b1c02395bd61da3d7604fe25d90f746b37335d5dfed173a39d` |
| Packaged files | 6 files, sizes and sha256 values in the release receipt |
| Plugin DLL | 17,920 bytes, version 1.3.0.0, sha256 `86cea0d8ae56ed88494943c1e3b7927cfca6d0fa9162f10db8c6f73fd756c4be` |
| Build-only fix | `install.ps1` no longer enforces the Live mount check during `-BuildOnly` |
| Live capture | not run, waiting for machine room |

The release note covers player changes, both reticle settings, install needs, rollback and limits. It stays in the project. The landing page did not change.

The capture script widens the one retry to 30 seconds. It records the wait and outcome.

It restores `gameinfo.gi` from backup and writes marked log tails. It commits the live receipt through the door. It still never calls `install.ps1`.

### T-LARK-0008 hero table and 44-hero pose run

The height table now names the base game vmdl source for every hero. All 44 base game hero models have records. Each record keeps the hero name, pivot heights and source file path.

No hero model is unreadable. The table carries an unreadable list for any future failure. That list records the hero, source file and reason.

| T-LARK-0008 fact | Value |
|---|---|
| Hero records | 44 |
| Source model paths | 44, all under `models/heroes_staging` or `models/heroes_wip` in `game/citadel/pak01_dir.vpk` |
| Unreadable heroes | 0 |
| Unreadable list | `[]` in `mod/data/hero-heights.json` and `evidence/base-heroes/heights-summary.json` |
| Node test | 149 checks, 0 failed |
| Pose states | 44 heroes x 5 animations x 2 reticles, 440 states |
| Clearance range | 0.135 to 0.293 view units |
| Lowest state | recoil, reticle lowered, clearance 0.135 |
| Highest state | reload, reticle centred, clearance 0.293 |
| Aim-zone failures | none, `failedHeroes: []` in `evidence/fpv-node-test.json` |
| Receipts | `evidence/fpv-node-test.json`, `evidence/base-heroes/heights-summary.json` |

The pose solver does not read hero height. Hero height sets the camera height and the left ruler. All 44 heroes therefore return the same clearance range in the solver.

The run is a model proof, not an in-game capture.

No hero fails the aim-zone check. The old raised-gun before pose still fails the centre guard in the node test. No hero in the current table uses that pose.

For a player, none of the 44 base heroes puts the gun over the reticle in the solver. This holds with either reticle setting.
