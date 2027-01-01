# First-person viewmodel study: Halo reticle video and Deadlock mod 762993

| Field | Value |
|---|---|
| Author | Lark (she and her) |
| Date | 2026-12-28 |
| Ticket | T-LARK-0001 to T-LARK-0004 |
| Mod | GameBanana 762993, "First Person Mod" for Deadlock by ShittyModMaker |
| Mod licence | CC BY-NC-ND 4.0, read and measured only |

## Sources and licence

The video is "The clever reason why Halo and Destiny LOWER their crosshairs" by Late Night Gaming. Link: `https://youtu.be/HrWDiMa8RoA`. Buffy's summary sits in `openlock-fpv-sources.md`.

The video claim: reticle position and gun animation form one system. Halo: Combat Evolved centred the reticle and raised the gun toward it. Later Halo games lowered the reticle and moved the gun aside.

Halo 5 recentred the reticle but kept lowered-reticle gun animation. The raised gun then blocked the view. Our mod solves that mismatch with one pose solver.

| Source | Value |
|---|---|
| Mod archive link | `https://gamebanana.com/dl/1952865` |
| Archive size | 300,335,227 bytes |
| Archive md5 | `faa2063b43f8c75cbfe5036f38570a8a` |
| Entry 1 | `pak01_dir.vpk`, 366,177,632 bytes, 4,632 entries |
| Entry 2 | `README.txt`, 4,358 bytes |
| Inventory files | `study/fpv/evidence/archive-inventory.json`, `download-resume.log` |

Our licence rule is strict. We only read the mod and measured it. No asset, code or file from that mod enters our mod.

## What the mod ships

Counts come from `study/fpv/evidence/vpk-summary.json`, `vpk-compare.json` and `vpk-compare.log`. The base listing sits in `study/fpv/evidence/base-vpk-list.log`. We compared mod paths and CRCs against that base listing.

| Kind | In mod | Replaces base path | Added | Notes |
|---|---|---|---|---|
| Base listing entries | 159,967 | none | none | `game/citadel/pak01_dir.vpk` entry count |
| Path totals | 4,632 | 3,601 | 1,031 | 3,600 replaced paths exist in base, three match base CRC |
| Hero model `.vmdl_c` | 44 | 44 | 0 | under `models/heroes_wip` and `models/heroes_staging` |
| Animation clip `.vnmclip_c` | 3,657 | 2,765 | 892 | added clips all carry the `fp_` prefix |
| Animgraph `.vnmgraph_c` | 457 | 454 | 3 | added graphs are the three `viscous_fp_kelvin_*` graphs |
| Particle `.vpcf_c` | 465 | 337 | 128 | new `fp_` muzzle, tracer and pulse variants |
| Shader `.vcs` | 3 | 0 | 3 | `dof_pc_50_ps.vcs`, `outline_buffer_pc_50_vs.vcs`, `pbr_pc_50_vs.vcs` |
| Particle snapshot `.vsnap_c` | 5 | 0 | 5 | under `particles/models/heroes_wip` |
| Key list `.lst` | 1 | 1 | 0 | `cfg/citadel_keys.lst` |

Raw lists sit in `study/fpv/evidence/vpk-list.log`, `base-vpk-list.log` and `vpk-detail.log`.

## Camera mechanism: first person

The mod edits camera numbers inside every hero `.vmdl_c`. Each file holds a `GameDataList` child with `game_class = "CitadelCameraSettings_t"`. The keys are `m_flCameraSideOffset`, `m_flCameraBackOffset`, `m_flCameraBackOffsetAiming`, `m_flCameraHeightStanding`, `m_flCameraHeightCrouching`, `m_flCameraSideOffsetZiplining`, `m_flCameraHeightOffsetZiplining` and `m_vCameraParrotOffset`.

Archer gives the measured example. Evidence sits in `study/fpv/evidence/vmdl-archer.diff` and `study/fpv/evidence/mod-meta/models/heroes_staging/archer/archer.vmdl`.

| Key | Base game | Mod | Effect |
|---|---|---|---|
| `m_flCameraSideOffset` | -32.0 | 0.0 | removes the over-shoulder side offset |
| `m_flCameraBackOffset` | 103.0 | -8.0 | moves the camera from behind the hero to 8 units before the head |
| `m_flCameraBackOffsetAiming` | 65.0 | -8.0 | aiming uses the same first-person offset |
| `m_flCameraHeightStanding` | 80.0 | 78.84 | standing camera at the hero eye pivot |
| `m_flCameraHeightCrouching` | 50.0 | 53.61 | crouch camera at the crouch pivot |
| `m_vCameraParrotOffset` | [-10.0, -10.0, 10.0] | [0.0, 0.0, 0.0] | removes the parrot camera offset |

The same vmdl moves four attachment entries. Base archer and mod archer differ as follows.

| Attachment | Base archer origin | Mod archer origin |
|---|---|---|
| `standing_pivot` | [0.000011, 0.000023, 80.624977] | [-1.999981, 0.0, 78.841743] |
| `crouching_pivot` | [0.000008, 0.000015, 53.75] | [-1.999987, 0.0, 53.612385] |
| `gunaim_00` | [-64.499985, -32.249969, 80.624985] | [6.000019, 0.0, 78.841743] |
| `gunaim_01` | [17.20002, -32.249939, 155.874954] | [-1.999983, 0.0, 70.841743] |
| `gunaim_02` | [3.224987, -32.249992, 5.374996] | [-1.999979, 0.0, 86.841743] |
| `aim`, `root_aim` | [0.000008, 0.000031, 69.084167] | unchanged |

So the first-person camera comes from the hero model camera data. The mod puts the camera at the hero eye pivot with zero side offset. The mod then anchors the gun aim attachments around that new camera point.

## Hero height difference

Each hero carries its own pivot height in its model. Base `standing_pivot` z values differ per hero. Values come from `study/fpv/evidence/base-heroes/heights-raw.json`.

| Hero | Standing pivot z (units) | Eye height (m) | Crouch pivot z (units) | Crouch height (m) |
|---|---|---|---|---|
| archer | 80.625 | 1.536 | 53.75 | 1.024 |
| haze | 86.25 | 1.643 | 57.5 | 1.095 |
| kelvin | 90.0 | 1.714 | 66.0 | 1.257 |
| viscous | 90.0 | 1.714 | 72.0 | 1.372 |
| shiv | 94.952 | 1.809 | 68.64 | 1.308 |
| bebop | 97.75 | 1.862 | 74.75 | 1.424 |
| abrams | 103.68 | 1.975 | 71.28 | 1.358 |

A first-person camera at that height moves the horizon and every target silhouette. That is how the player sees the height difference. The mod README states its camera covers 44 heroes, which matches the 44 edited vmdl files.

## Viewmodel mechanism: weapon, offset, rotation, animation, aim point

The mod ships no new weapon models. The game weapon meshes stay on the hero skeleton. The viewmodel comes from animation clips, animgraphs, particles and shaders.

**Clips:** The mod replaces existing clips at the same paths. Decompiled mod archer `weapon_stand_idle.vnmclip` names source `models/heroes_staging/archer/dmx/animation/weapon_stand_idle.dmx`. That clip also gains `m_nStartFrame = 0` and `m_nEndFrame = 89` over base.

The mod adds `fp_*` clips in several families. See the counts table above for the totals. Names include `fp_aim_stand_holliday.vnmclip`, `fp_aim_crouch_holliday.vnmclip`, `fp_dash_<hero>_air_*`, `fp_dash_<hero>_ground_*`, `fp_zip_<hero>_*`, `fp_fall_<hero>_*` and `fp_crouch_reload_*`.

| Added clip name | Copies | Note |
|---|---|---|
| `fp_crouch_reload_idle` | 18 | reload idle |
| `fp_crouch_reload_quick_idle` | 7 | quick reload idle |
| `fp_aim_stand_<hero>` | 1 per hero | standing aim |
| `fp_aim_crouch_<hero>` | 1 per hero | crouch aim |
| name counts | see `study/fpv/evidence/vpk-detail.log` | 1,415 distinct clip names |

**Hook into the animgraph:** The mod replaces 26 `hero_playercontrol.vnmgraph+<hero>.vnmgraph_c` files. The base holliday playercontrol graph holds no clip nodes and no `fp_` names. The mod holliday graph adds a `CNmGraphDocLocalLayerNode` named `Layer 10` and two `CNmGraphDocClipNode` nodes named `fp_crouch_layer`.

Those clip nodes point at `m_clip = "models/heroes_staging/astro/clips/fp_aim_stand_holliday.vnmclip"` and `m_clip = "models/heroes_staging/astro/clips/fp_aim_crouch_holliday.vnmclip"`. A float math node named `weight` drives that layer. The source graph sits at `study/fpv/evidence/mod-graphs/animgraphs/animgraph2/hero/hero_playercontrol.vnmgraph+holliday.vnmgraph`.

The clip nodes sit near the end of that graph file.

In total 24 mod graphs name an `fp_aim` clip. The mod also adds three `viscous_fp_kelvin_*` graphs under `animgraph2/hero/kelvin`.

**Aim point and animation controls:** Per-hero `*_aims.vnmgraph` files replace base graphs. Decompiled archer `archer_aims.vnmgraph` keeps the state machine `AIM_MotionSets` and the shared graph reference `hero_aim.vnmgraph+archer.vnmgraph`. The mod changes three ID comparison values from `out_of_combat` to `fp_unused_relaxed_state`.

Graph documents expose control parameters such as `look_pitch`, `look_heading`, `aim_set`, `camera_mode`, `movement_type`, `crouch_fraction`, `reload_state`, `reload_fraction`, `shoot` and `muzzle`. Evidence: `study/fpv/evidence/graph-archer-aims.diff` and `study/fpv/evidence/mod-meta/animgraphs/animgraph2/hero/archer/archer_aims.vnmgraph`.

**Aim attachments:** The model exposes attachment points `aim`, `crouch_aim`, `gunaim_00`, `gunaim_01`, `gunaim_02`, `root_aim`, `muzzle_fx`, `WeaponIK_L` and `WeaponIK_R`. The mod edits `gunaim_00` to `gunaim_02` as listed above. The mod keeps `muzzle_fx` at `[0, 0, 0]` on bone `muzzle_fx`.

**Muzzle flash and tracers:** The mod adds and replaces particles as the counts table lists above. Examples: `particles/weapon_fx/archer/archer_tracer_fp_line.vpcf_c`, `particles/weapon_fx/astro/astro_tracer_fp_line.vpcf_c`, `particles/weapon_fx/bull/bull_shotgun_tracer_fp_line_0.vpcf_c`, `particles/weapon_fx/bookworm/fp_bookworm_muzzle_flash_book.vpcf_c`, `particles/weapon_fx/fp_sky_kelvin_pulse.vpcf_c` and `particles/abilities/abrams/fp_abrams_ambient_book_glow.vpcf_c`.

The mod README states these particles give first-person muzzle and tracer origins for some heroes. We measured the file list only.

**Shaders:** The mod adds three compiled shaders. Names point at depth of field (`dof_pc_50_ps.vcs`), the outline pass (`outline_buffer_pc_50_vs.vcs`) and the forward PBR vertex shader (`pbr_pc_50_vs.vcs`).

The mod README says one shader hides the own body up close. It also says one shader removes player outlines. A third shader limits aim blur to hands and the gun back on DX11.

Source2Viewer failed to decompile the `.vcs` files here. We record the file names and the author statement as separate facts.

**Key list:** `cfg/citadel_keys.lst` differs from base at two lines only. `HideoutCameraIn` and `HideoutCameraOut` change their `"Action"` from `"citadel_orbit_camera_in"` and `"citadel_orbit_camera_out"` to `"echo"`. Evidence: `study/fpv/evidence/extracted-meta/cfg/citadel_keys.lst` and `study/fpv/evidence/base-meta/cfg/citadel_keys.lst`.

## Game camera API used by our mod

`DeadworksManaged.Api.xml` in the game managed folder exposes the camera to a Deadworks plugin. `CCitadelPlayerController.Camera` returns a `PlayerCamera`. `CameraSetting` has fields `Distance`, `Fov`, `Target`, `VerticalOffset` and `HorizontalOffset`.

`PlayerCamera` offers `Lerp`, `LerpDistance`, `LerpFov`, `LerpTarget`, `Maintain` and `Clear`. `DefaultContext` and `DefaultPriority` belong to the plugin.

`CCitadelPlayerController.SetCameraAngles` turns the view. `CCitadelPlayerPawn.EyePosition` and `CameraAngles` read the eye and view.

## The video lesson applied to our mod

The video shows one failure mode: a reticle setting and a gun pose designed for different reticles. Our mod ties them together in one solver.

| Rule | Behaviour |
|---|---|
| Reticle sets the aim point | `centre` gives view `(0, 0)`, `lowered` gives view `(0, -0.36)` |
| Pose follows the aim point | the solve sets anchor, barrel angle and muzzle from grip to aim point |
| Animation never fights the aim | animation offsets the grip, then the same solve re-points the barrel |
| Centred reticle clears the centre | anchor at `(0.72, -0.56)`, gun low and right |
| Lowered reticle moves the gun | anchor at `(0.80, -0.60)`, barrel drops to the lowered aim point |
| Height stays visible | eye and crouch ruler on the far left, values from real hero pivots |

Measured numbers sit in `study/fpv/evidence/fpv-node-test.json` and `study/fpv/mod/proof/capture-receipt.json`.

| State | Clearance to aim zone | Gun overlaps aim zone | Pose to aim error |
|---|---|---|---|
| Before, raised gun | 0.000 | true | below 0.000001 degrees |
| After, reticle centred | 0.232 | false | below 0.000001 degrees |
| After, reticle lowered | 0.343 | false | below 0.000001 degrees |

## Evidence index

| Evidence | Path |
|---|---|
| Archive inventory | `study/fpv/evidence/archive-inventory.json` |
| Mod VPK summary | `study/fpv/evidence/vpk-summary.json` |
| Mod VPK entry log | `study/fpv/evidence/vpk-list.log` |
| Base VPK entry log | `study/fpv/evidence/base-vpk-list.log` |
| Replace versus add comparison | `study/fpv/evidence/vpk-compare.json`, `vpk-compare.log` |
| VPK detail log | `study/fpv/evidence/vpk-detail.log` |
| Archer vmdl diff | `study/fpv/evidence/vmdl-archer.diff` |
| Base hero pivot heights | `study/fpv/evidence/base-heroes/heights-raw.json` |
| Decompiled mod graphs | `study/fpv/evidence/mod-graphs/`, holliday playercontrol clip nodes at lines 15520 to 16030 |
| Archer aims graph diff | `study/fpv/evidence/graph-archer-aims.diff` |
| Base and mod metadata dumps | `study/fpv/evidence/base-meta/`, `mod-meta/` |
| Node test receipt | `study/fpv/evidence/fpv-node-test.json` |
| Height summary | `study/fpv/evidence/base-heroes/heights-summary.json` |
| Installer wiring receipt | `study/fpv/evidence/installer-wiring.json` |
| Proof captures and receipt | `study/fpv/mod/proof/` |
| Live route refusal | `study/fpv/mod/proof/live-proof.json`, `live-server.log` |

## T-LARK-0002: heights, wall limit, installer, live route

The words for this pass come from the family prose writers in prose-fundamentals. `family_prose_gate.py --root study/fpv` reports pass with 0 findings.

### Hero heights

The base game VPK holds 44 hero `.vmdl_c` files. We decompiled each with Source2Viewer-CLI using `-o -`, so only the `.vmdl` text reached stdout. Every model holds both `standing_pivot` and `crouching_pivot`, including warden.

| Measure | Value |
|---|---|
| Hero models measured | 44 |
| Failures | 0 |
| Missing pivots | 0 |
| Lowest eye height | 1.3602 m |
| Highest eye height | 2.0955 m |
| Warden eye height | 1.8517 m |
| Warden crouch height | 1.4814 m |
| Receipt | `study/fpv/evidence/base-heroes/heights-summary.json` |

### Wall limit

The gun sits on a view plane one depth unit ahead of the camera. A close wall retracts the grip along the aim line. The solve re-aims the barrel at the reticle, and aim clearance can only grow.

| Measure | Value |
|---|---|
| Gun plane depth | 1.0 |
| Wall margin | 0.08 |
| View retract per depth unit | 0.40 |
| Max retract depth | 0.58 |
| Test wall depths | 0.9, 0.8, 0.72, 0.6, 0.5 |
| Worst wall pose aim error | 1.27e-14 degrees |
| Lowest wall clearance | 0.08 |
| Node checks | 138, 0 failed |
| Witness wall capture | `mod/proof/after-wall.png` at wall 0.72 |
| Capture muzzle depth | 0.640 |
| Capture wall clearance | 0.080 |
| Capture aim clearance | 0.376 |

### Installer wiring

`install.ps1` now compiles the FPV overlay as its own client addon VPK. It packs `dist/openlock_fpv/pak01_dir.vpk` from the compiled resources and the source layout.

The script copies the archive to `game/citadel/addons/mods/openlock_fpv/pak01_dir.vpk`. It adds `Game citadel/addons/mods/openlock_fpv` to SearchPaths. The plugin DLL stays a separate server install in `game/bin/win64/managed/plugins`.

| Check | Result |
|---|---|
| PowerShell parser on `install.ps1` | pass |
| Test VPK pack and read back | 5 files, 37,343 bytes |
| `dotnet build -c Release` | 0 warnings, 0 errors |
| Full installer run | did not run, game open, drive C: free space |
| Free drive C: space | 207 MB |
| Receipt | `study/fpv/evidence/installer-wiring.json` |

### Live route

The local dedicated server refused at the `deadworks.exe` bootstrap, before plugin load. The server log sits in `study/fpv/mod/proof/live-server.log` and the receipt sits in `study/fpv/mod/proof/live-proof.json`. No match started, the plugin did not load, and no in-game capture ran.

| Refusal fact | Value |
|---|---|
| Refusal point | `deadworks.exe` bootstrap before plugin load |
| Code | `unsupported-deadlock-build-6965` |
| Reported Deadlock build | 6965 |
| Missing signatures | `CCitadelGameRules::BuildGameSessionManifest`, `CCitadelPlayerPawn::AbilityThink`, `CCitadelPlayerPawn::SellItem`, `CitadelAbilityVData::CanImbueAbility` |
| Match reached | false |
| Plugin load observed | false |

Open item: upgrade Deadworks to a release that supports the installed Deadlock build. Then run one match and capture the centred and lowered reticle states.

## T-LARK-0003: Deadworks build 6965 and live route

The words for this pass come from the family prose writers in prose-fundamentals. `family_prose_gate.py --root study/fpv` reports pass with 0 findings.

Deadworks upstream carries the newer signature table and API for this Deadlock build. The upstream project published the release, and the merged build pull regenerated the game API. I installed v0.6.10 over v0.6.2 and kept the old files in `mod/.scratch/deadworks/backup-v0.6.2`.

No local rebuild ran, because the newer source tag already carries the fix. This machine lacks the required Visual Studio, protobuf and drive C: space.

| Deadworks fact | Value |
|---|---|
| Release | v0.6.10 |
| Tag commit | `31b922aa69641c8c60c6d9d4fa02888a1cb94922` |
| Release zip SHA-256 | `87e1f3f0589d1e14661f3302d9c1e54f90d9d9575f3c8195bc02d3133e09ce13` |
| Build 6965 pull | PR 123, merge commit `65d9ea2627031f5a76f1250330a29f76a954cdb3` |
| Signature table SHA-256 | `6c2a1fb4f71183e2a5b29057565f1c9c36ff0832c084138f68e49105983333f3` |
| Receipt | `study/fpv/evidence/deadworks-v0610.json` |

### Four missing signatures

| Signature | Change in v0.6.10 | Why |
|---|---|---|
| `CCitadelGameRules::BuildGameSessionManifest` | tail changes from `4C 8B F2` to `48 8D 0D` | build 6965 has `lea rcx,[rip+...]` after the prologue |
| `CCitadelPlayerPawn::SellItem` | pattern shortens to `40 55 53 41 54 41 55 41 57 48 8D 6C 24` | bytes after the stack setup changed |
| `CitadelAbilityVData::CanImbueAbility` | pattern starts `48 89 74 24 ?? 57 48 83 EC ?? 0F B6 41 ?? 48 8B FA` | build 6965 saves rsi and rdi, not rbx, rbp and rsi |
| `CCitadelPlayerPawn::AbilityThink` | pattern unchanged | v0.6.10 resolves and hooks it, `Hooked CCitadelPlayerPawn::AbilityThink` |

### Live route

| Live fact | Value |
|---|---|
| Bootstrap result | accepted build 6965, no refusal |
| Plugin load | observed, `openlock-fpv` v1.2.0 |
| Match spawn | stopped at `Spawn Server: dl_midtown` |
| Refusal | `FATAL ERROR: ***** OUT OF MEMORY! /+/ Attempted allocation size: 92034376 ****` |
| First attempt refusal | `FATAL ERROR: ***** OUT OF MEMORY! /+/ Attempted allocation size: 24 ****` |
| Free virtual memory at idle | 44,548 KB of 29,671,792 KB |
| Pagefile | 12,722 MB, fixed on drive C: |
| Drive C: free | 137 MB |
| Running client | in an active online match, not used for the local match |
| Match reached | false |
| In-game captures | none |
| Receipts | `study/fpv/mod/proof/live-proof.json`, `study/fpv/mod/proof/live-server-v0610*.log` |

The server log shows `.NET runtime initialized`, `Hooked CCitadelGameRules::BuildGameSessionManifest`, `Hooked CCitadelPlayerPawn::AbilityThink`, and `[PluginLoader] Loaded plugin: openlock-fpv`. The server stopped at match spawn with an out-of-memory minidump. No match started and no capture ran.

### Plugin and witness follow-ups

The camera hold now passes `LerpSeconds` as the `Maintain` delay. Before this change, `Maintain` started at delay `0` and did not keep the lerp end value. The plugin now mounts `openlock_fpv.xml` and sends `fpv_reticle` and `fpv_hero` values to the overlay host.

These changes build with `0` warnings and `0` errors. They did not run in a live match.

The witness metrics line fits the canvas width. The Node test passes all checks. I regenerated the witness captures.

## T-LARK-0004: one-command live capture and scratch cleanup

The live capture now runs from `study/fpv/tools/fpv_live_capture.ps1`. The script checks disk and memory before launch. It refuses with one plain line when the machine lacks room.

The script switches the hero on the server with `openlock_fpv_hero`. The `archer` value selects `Heroes.Orion`, and `abrams` selects `Heroes.Atlas`. The script waits for the plugin spawn line before each capture.

The reticle convar is `dw_fpv_reticle`, and the overlay keeps `dwv_fpv_reticle` as its host attribute. Both a player and the server can set the convar. The script sets the convar to `centre` and then `lowered` for each hero.

The shell owns only its own UI panels through `UI.Panel.LoadXml`. It has no FPV mount of its own. The FPV overlay therefore uses `UI.Panel.LoadXml` on `openlock-fpv`.

The resource compiler rejected the root panel id in `openlock_fpv.xml`. I removed that id from the root panel. The addon now compiles and packs to a readable VPK.

The script passed its parser check and its refusal check. The refusal exited with code 3 and printed one line. No server, client or match started.

| T-LARK-0004 check | Result |
|---|---|
| Parser | pass |
| Refusal exit | 3 |
| Refusal stdout | 1 line |
| Refusal stderr | empty |
| Plugin build | 0 warnings, 0 errors, v1.3.0 |
| Addon compile | 5 resources compiled, 0 failed |
| Addon VPK | 43,946 bytes, 6 files |
| Hero switch | `openlock_fpv_hero archer`, `openlock_fpv_hero abrams` |
| Reticle convar | `dw_fpv_reticle` |
| Host attribute | `dwv_fpv_reticle` |
| Overlay mount | `UI.Panel.LoadXml` on `openlock-fpv` |
| Live capture | not run, waiting for machine room |

My scratch cleanup removed `study/fpv/mod/.scratch`. That folder held the old Deadworks v0.6.2 backup and my drafting files. The v0.6.10 release stays recorded with its URL and checksum.

The reference archive `.reference/deadworks-v0.6.2.zip` remains. Rollback to v0.6.2 would need a fresh install. The cleanup cost only that local backup copy.

| Scratch item | Bytes |
|---|---|
| Backup v0.6.2 | 26,301,540 |
| Whole scratch folder | 26,382,797 |
| Drive C: free before | 34 MB |
| Drive C: free after | 59 MB |

The capture script builds, but I did not run a live match. The refusal check is the only runtime check so far. Live captures need the machine room in the README table.

## T-LARK-0005: preflight receipt

The preflight receipt sits in the evidence folder. It checks each fact the capture script depends on against the game and the family sources. No match started during this pass.

| Preflight item | Value |
|---|---|
| Preflight receipt | `study/fpv/evidence/t-lark-0005-preflight.json` |

The game hero table confirms the mapping. The archive contains `scripts/heroes.vdata_c`. The decompiled family copy at `deadlock-model-forge/artifacts/live-roster/scripts/heroes.vdata` lists `hero_orion` with id 17 and model `models/heroes_staging/archer/archer.vmdl`.

It lists `hero_atlas` with id 6 and model `models/heroes_wip/abrams/abrams.vmdl`. The Deadworks enum docs give `Orion` as 17 and `Atlas` as 6. The script mapping is right.

The reticle does not read the convar directly. The overlay script reads the host attribute `dwv_fpv_reticle`. The server plugin sends that attribute from `fpv_reticle`, which follows convar `dw_fpv_reticle`.

The script sets the convar from the server console. Deadworks also lets a client set it because the convar is not server-only.

The shell mounts only its own panels. `ShellMount` owns `openlock-shell` with `openlock_shell_server.xml`, and `AbilityHudHide` owns `openlock-hud` with `openlock_hud.xml`. The FPV plugin mounts `openlock-fpv` with `UI.Panel.LoadXml` and `file://{resources}/layout/openlock_fpv.xml`.

Two blockers were wrong in the script and the overlay. First, the Deadworks client bootstrap sat unused in `game/citadel/deadworks_mods_off` and `gameinfo.gi` had no mount line. The UI needs that bootstrap before any panel can mount.

Second, `openlock_fpv.xml` lacked the `dw_addon.js` include and the HUD script never called `DWAddon.register`. Without that call the addon stays Loaded and never reaches Ready.

The script now copies the bootstrap VPK from `deadworks_mods_off` when the mounted copy is missing. It adds `Game citadel/deadworks_mods` and `addonroot citadel/deadworks_addons` to `gameinfo.gi` SearchPaths. The layout now includes `s2r://panorama/scripts/dw_addon.js` and the HUD script calls `DWAddon.register`.

The script also launches the server with `-nomaster`. Deadworks docs say `-nomaster` keeps the server off Steam and stops content advertising. The manual addon mount does not need advertising.

The receipt now records `steamRetryUsed` for the one `steam://connect` retry.

| T-LARK-0005 check | Result |
|---|---|
| Parser | pass |
| Node syntax | pass |
| Refusal | exit 3, one stdout line, empty stderr |
| Node test | 138 checks, 0 failed |
| Addon compile | 5 resources compiled, 0 failed |
| Addon VPK | 44,558 bytes, 6 files, sha256 `092e5f554f4d54b1c02395bd61da3d7604fe25d90f746b37335d5dfed173a39d` |
| Live capture | not run, waiting for machine room |

The preflight leaves these open items. The live run did not happen. The bootstrap copy comes from Deadworks launcher version 8.

A launcher update may replace it. The preflight has not observed the Ready handshake or the `+connect` path in game. The script edits `gameinfo.gi` only on the live run and keeps `game/citadel/gameinfo.gi.pre-openlock-fpv` as its backup.

## T-LARK-0006: release build, release note and rollback

The release build ran through the installer path. `install.ps1 -BuildOnly` built the shell and the first-person addon without touching the install tree. The installer exited 0.

The `-BuildOnly` path had one bug. A running client triggered the Live mount branch, and that branch refused when `gameinfo.gi` lacked the addon mount. I put the Live mount check behind an `else` branch so `-BuildOnly` stays safe while the game runs.

| Release item | Value |
|---|---|
| Addon version | 1.3.0 |
| Release receipt | `study/fpv/evidence/t-lark-0006-release.json` |
| Release note | `study/fpv/RELEASE.md` |
| Installer command | `install.ps1 -DeadlockRoot <game> -SdkRoot <Reduced_CSDK_13> -BuildOnly -NoUi -NoRefresh -NoParity` |
| Installer exit | 0 |
| Packer output | `packed 6 file(s), 44558 bytes at <repo>/dist/openlock_fpv/pak01_dir.vpk` |
| Addon compile | 5 resources compiled, 0 failed |
| Addon VPK | 44,558 bytes, 6 files, sha256 `092e5f554f4d54b1c02395bd61da3d7604fe25d90f746b37335d5dfed173a39d` |
| Plugin DLL | 17,920 bytes, version 1.3.0.0, sha256 `86cea0d8ae56ed88494943c1e3b7927cfca6d0fa9162f10db8c6f73fd756c4be` |
| Plugin build | 0 warnings, 0 errors |
| Live capture | not run, waiting for machine room |

The release receipt lists every packaged file with its size and sha256 digest. The plugin project now declares version 1.3.0 to match the plugin load note and the README module version.

`RELEASE.md` holds the player release note, both reticle settings, install needs, rollback and limits. It stays in the project. The landing page did not change.

The capture script now follows five decisions from Buffy. It commits the live receipt through the door after the run, even on failure. It restores `gameinfo.gi` from backup and records that restore.

It keeps `install.ps1` behind Ala's word. It widens the one `steam://connect` retry window to 30 seconds and records the wait and outcome.

It writes the last two hundred lines of each log. Ready, connect and capture lines carry a mark.

The script parser passed. The refusal check exited 3 with one line on stdout and empty stderr. No server, client or match started.

## T-LARK-0008: height table finish and 44-hero pose run

The height table now carries the base game vmdl source for every hero. All 44 base game models read with a standing pivot and a crouching pivot. No hero is unreadable.

Each record keeps the hero name, both pivot heights and the `sourceFile` path. The `unreadable` list is empty. A future failed model will keep its hero, source file and reason.

`extract_heights.py` now writes `sourceFile` for each hero and records failures with a reason. `build_heights.py` derives the table from the raw record and checks the base hero map.

The height values did not change. `OpenlockFpvHeroTable.cs` keeps the same 44 hero values. I did not rebuild the addon VPK and plugin DLL from the earlier release.

The node test ran the pose solver for all 44 heroes. It used idle, walk, recoil, reload and lean with both reticles. The run covers every hero, animation and reticle pair.

| Animation | Reticle centred clearance | Reticle lowered clearance |
|---|---|---|
| idle | 0.233 | 0.176 |
| walk | 0.241 | 0.194 |
| recoil | 0.211 | 0.135 |
| reload | 0.293 | 0.208 |
| lean | 0.248 | 0.189 |

The clearance range is about 0.13 to 0.29 view units across all states. The lowest value is recoil with the reticle lowered. The highest value is reload with the reticle centred.

No hero gun enters the aim zone. All states stay inside the view and all aim errors stay under 1e-6 degrees. `failedHeroes` is empty in `evidence/fpv-node-test.json`.

The pose solver does not read hero height. Hero height sets the camera height and the left ruler. All 44 heroes therefore return the same clearance range.

The check proves the model across the full table. It does not prove the view in game.

No hero fails the aim-zone check. The old raised-gun before pose still fails the centre guard in section 6. That pose is the before case and no hero in the current table uses it.

For a player, no base hero puts the gun over the reticle in the solver. This holds with either reticle setting.

The node test receipt keeps the same path. It adds `heroTable.sourceFiles`, `heroTable.unreadable` and `heroPoseMatrix`.

| Check receipt fact | Value |
|---|---|
| Node test | 149 checks, 0 failed |
| Node test receipt | `evidence/fpv-node-test.json` |
| Prose gate receipt | `evidence/prose-gate.json` |

The source files for all 44 heroes are present in `evidence/base-vpk-list.log`. The table values still come from the base game VPK. The table uses no file from the reference mod.

## Open items and limits

- The local live route loaded the plugin but stopped at match spawn on an out-of-memory minidump. An in-game match needs free commit memory and a fresh local client.
- Panorama files were not mounted in game. The shared module runs in the browser witness and the Node test. In-game proof stays open.
- We did not run the full installer on this desktop. The game was open, an online match was active, and drive C: had little free space.
- This pass added the capture script, hero switch, reticle convar and manual mount fallback. The live capture waits for machine room.
- All 44 hero height records come from base game vmdls. No hero model is unreadable. The pose matrix is a solver proof only.
- Shader internals stay unmeasured. Source2Viewer could not decompile the `.vcs` files.
- Halo claims come from Buffy's summary of the video transcript.
