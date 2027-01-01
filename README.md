## Two machine rule

The courts use two machines.

The Windows machine runs Freebuff Desktop.

The Windows machine is primary.

The Debian machine is the secondary.

A civilian like Marlowe moves the halo mouse.

Marlowe opens Freebuff on the Debian machine.

Marlowe reads every turn in full.

Extreme cases can use a family device like Mako.

Mako reads the chain of thought in the Android app.

The desktop app hid its chain of thought.

# dl-openshell UI Shell

dl-openshell is a **Panorama UI shell for Deadlock**: a window manager that runs over the live game,
frames the game's own HUD panels without reparenting them, and adds a launcher bar, taskbar,
toasts, a tools view and a small desktop-style workspace. The UI shell is the primary deliverable
and the release product. It mounts as a normal `pak01_dir.vpk` addon and does not require any
server-side plugin or custom game mode.

## What the shell does

- Draws windows declared in [shell/alpha-shell/package.shspec](shell/alpha-shell/package.shspec):
  geometry, titles, lanes, opacity, pins and elevation all come from the package.
- Frames live Deadlock panels (shop, map, minimap, abilities, combat log, escape menu and the
  rest) by tracking their real rect and moving them with a CSS transform. The panel stays in the
  game's tree, so the shop's parent assertion is never violated.
- Speaks the four procedural UI cues from the ala-cities reference — select, place, refuse and
  notify — synthesized at build time by [tools/gen_shell_audio.py](tools/gen_shell_audio.py),
  compiled as `Openlock.UI.*` soundevents, and fired by the shell's own actions. A client build
  without `PlayUISoundEvent` runs silently instead of refusing the layout.
- Keeps a taskbar, pinned windows, a drop grid for moving and resizing, and toast notifications
  that can open the window they name.
- Separates the **colour scheme** from the **chrome form**. `deadlock`, `alpha`, `holo`,
  `material`, `ios` and `touchwiz` are palettes; `material` (MD1), `ios` (iOS 6 SpringBoard) and
  `touchwiz` (Nature UX) also ship form rules for radius, borders, controls and the tab strip.
- Ships the **Popit as the in-game cell editor**, not a launcher, built to `POPIT-RE-AUDIT-v5`.
  A headless browser probe (`node tools/browser_probe.js`) drives the shipped module and CSS to
  record the root/child behaviour, the pair round-trip, the LBP3 role colours and the landing
  layout; its limits are recorded in `docs/UI-PASS.md` and the receipt.
  The root stays mounted with six sections (Cursor, Palette, Goodies, Stickers, Tools, Color) and
  opening one reveals a contextual child that Back closes. The cursor lists only live windows and
  cells, outlines the selected target in the Player Colour, and the Goodies, Stickers, Tools and
  Color sections write materials, decorations, corners, borders, opacity and colour on that cell.
  The Palette section carries all 37 Popit Forge player colours, grouped by game, with Classic as
  the opt-out. A cell's style and the chosen pair both travel in the saved layout row as a fixed
  alphabet the C# parser validates. The Picker remains the scrub-and-inspect tool for a live
  panel. `docs/popit-elements.json` inventories every implemented element and cites the LBP
  systems it follows.
- Package `layer` declarations remain **tool actions** on a window's context menu and still route
  as `layer:<window>:<action>`; a layer action may open another declared window. They are no
  longer drawn as the Popit surface.
- Ships a **Performance** window: measured UI-frame graph, apply/write counters, per-window apply
  cost and the bounded refusal/package/perf log. The same log records every client refusal.
- Accepts **live package and observer payloads**: `addons` merges or removes package windows in
  connected shells, builds source XML as a node tree without remounting, and `observer` carries
  observer toasts (and an optional live XML surface). `openlock_toast` lets a server owner or a
  connected tools instance send a notice without inventing a window.
- Exposes a Tools window fed by the install: live build stage and VPK size when the server bridge
  is connected, the last baked record otherwise, update state, tool presence and the mounted search
  paths, plus the generated refusals list. A small non-interactive strip shows the running stage.
- Mounts windows declared by Deadworks addon packages. New packages are canonical
  `secure-shell.package/<32 hex>` directories (`.pkg`) whose payload is a
  `secure-shell.surface/<32 hex>` declaration; the BLAKE3 identity is checked before the
  surface is read. A numeric legacy header is read and upgraded on emission, never emitted as
  current. Each window's title-bar
  controls come from the surface's `chrome`/`moves`, including whether it may be pinned. Surface
  nodes are rendered as a client-built DOM tree, so controls stay clickable. Legacy
  `SHPKG002`/`SHPKG003` frames remain readable as a read-only decoder, never as an emit target.
- Delivers a package to already-connected players with `dl_openshell_deliver`, the live bridge:
  the XML and CSS travel in the addon payload and the shell builds the window without a new
  resource path, VPK mount or reconnect. `openlock_observer <window-id>` sends a package window as
  an observer toast; `openlock_toast <title>|<body>[|<window>]` sends a plain observer notice.
- Reports in the World window the current server hostname, map, player count, the maps the engine
  can load and the client content actually mounted; the API window describes the Deadworks API
  surface this plugin builds on.
- Includes a console that opens any declared window or loads any Panorama layout present in the
  installed game, including layouts contributed by mounted addons.

## Design

The visual authority is the family register and synthesis in
[`openlock_modern/docs/design/`](../openlock_modern/docs/design/): `family-design-tokens.json`,
`FAMILY-BRAND-SYNTHESIS.md` and the `family_design_audit.py` receipt. The register holds the
palette and the mark; this repository reads both from there.

- **Landing (web dark).** The page names the family roles `ground`, `surface`, `raised`, `line`,
  `line-strong`, `ink`, `muted`, `dim`, `faint`, `attention`, `verified`, `refused` and
  `telemetry`. Gold is the landing accent; the agent interaction purple is reserved for the CUA
  surface. The mark is the 20x20 square-in-square: 1.5 px outer stroke, 8x8 filled centre, 2 px
  radii, 8 px clear space. The page uses Archivo and IBM Plex Mono, a 64 px app bar, the 8 dp
  structural grid, the 3/4/8 px radius roles and the named elevation tiers. The page renders dark;
  the declared light set has no rendered witness yet.
- **Family package target.** The landing's family section names the shell repos and the one-way
  legacy-to-modern package pipeline. Each project's old frame and magic is an import input behind a
  read-only decoder; the explicit rewrite record carries source and target ids, the old digest, the
  new `name@rev+blake3` identity, lost fields, actor and ticket; new emissions use the modern carrier
  only. BLAKE3 covers canonical content, with framing, encryption, the revision and the signature
  outside the preimage. `goose.mod/0aae19884ea41415867d1385deea60e3`, `goose.vanilla/109e73f54aaaa7e072bbcb452569ebde` and `goose.client/d6f8a8b171f8c253b095d99f92e95b4a` are current
  hash-pinned module ids; each family also reads a numeric legacy id and re-emits its hashed id. Unknown inputs are refused by name. `dle-migrate` is on `dl-enclave`'s
  Phase 1 list, so the page states the target, not a shipped migration.
- **Panorama (game medium).** A scheme is the medium's role map, not a second family token file.
  `alpha` and `material` fill `ground`, `surface`, `raised`, `line`, `line-strong`, `ink`, `muted`,
  `attention`/`interaction` and `refused`; forms own geometry. Measured ink/body, muted/body and
  accent/body are 15.33/6.66/9.91:1 for alpha and 18.73/8.64/5.10:1 for material. The shell window
  radius ceiling is 8 px, a corner grip has a 24 dp pointer target, and the 30 dp title strip is
  the shell's pointer-dense translation of the family app-bar grammar.
- **Limits.** The family audit reads the register. It does not inspect a drawn surface. No person
  has looked at the built client, so the render is `not-implemented`; see
  [docs/UI-PASS.md](docs/UI-PASS.md) §8 for the adoption record and the remaining deviations.

The family audit is run from the sibling tree:

```powershell
python <home>\Documents\openlock_modern\tools\family_design_audit.py
```

## Install

### Release install

Download `install.cmd` and `install.ps1` from the [latest release](https://github.com/alacripose/dl-openshell/releases/latest),
put both in `game/bin/win64` beside `deadlock.exe`, close Deadlock, and double-click `install.cmd`.
Windows blocks a downloaded `.ps1` under the default execution policy, so the launcher starts it
with a process-scoped bypass; `install.ps1` stays the installer. The release script asks for the
shell grade, downloads `openshell-player.vpk`, verifies its published SHA-256, installs it under
`game/citadel/addons/mods`, and adds that directory to `SearchPaths`. It writes one archive at
`game/citadel/addons/mods/pak01_dir.vpk`; if that filename already exists, the release replaces
it, so move another manager's archive aside first. It does not install into
`citadel/addons/openlock_ui` or touch another addon folder. It does not require a checkout,
Python, or the CSDK. To run the script directly instead, right-click it → Properties → Unblock,
then choose “Run with PowerShell”.

The public landing page is [the Pages site](https://alacripose.github.io/dl-openshell/). Release
assets are built locally because compiling Panorama needs the game's CSDK; see
[tools/build_release.ps1](tools/build_release.ps1).

### Boot shell

`launch.ps1` is the entry point when the shell is installed from a checkout. It scans the standard
Steam-library, reduced-CSDK and tools locations, lists every game/tools tree with its mount state
and build record, installs or updates the chosen tree through `install.ps1`, and launches it.

The shell is loaded through the **CSDK10 installer shell** for development: the reduced tools
client hosts the same Panorama shell at the tools dashboard, so the shell under test is the shell
that ships without opening the game. The **in-game shell is the fallback**, used only when a
mountable game package and the game itself are available; a game tree is installed through its
tools host and then launched normally, with the shell mounting from the packaged VPK.

```powershell
./launch.ps1
./launch.ps1 -Root '<home>\Downloads\Reduced_CSDK_12' -Install
./launch.ps1 -SelfTest
```

The boot surface is never a console-only install and never the installer's WinForms window:
`-Headless`, `-NoUi` and `-List` are refused by name, and `install.ps1` is driven with
`-BootShellHost` so the installer shell owns the surface. A bare CS2 tools tree is listed but not
selected; it needs its own Citadel addon package first, and without a tools host the boot shell
refuses rather than falling back. `-Grade dev|observer|player` is passed through, and the script
watches the client's own `console.log` for the mount, shell-ready and idle-chrome lines.

Before mounting, the worktree is read by `tools/axis_witness.py`: one code witness per declared
segment and per worktree change, `held` or `absent`, with refusals named. The run is written to
MongoDB (`openlock_axis`), read back, and then re-derived and compared with the stored run. A
reading that cannot be recorded refuses the mount. Requirements: Python 3 with `pymongo`, and a
local MongoDB (the script probes `127.0.0.1:27017` and `:27018`, or `OPENLOCK_MONGO_URI`).

Before launching, `tools/parity_check.py` re-reads the install instead of trusting the installer's
record: it hashes the installed VPK against the archive this checkout built, extracts the commit
and grade baked into the VPK's shell data, and compares them with the worktree and `origin/main`.
A stale or hand-copied install refuses the launch. The live Steam client is read the same way and
reported as its own cell; a shipping client on another build is named as an absence, not treated
as a reason to refuse a local mount. The parity run is written to the same `openlock_axis`
database and read back. `launch.ps1 -SelfTest` loads the gate without running an install.

### Build from a checkout

Requirements: Deadlock, Python 3, the CSDK `resourcecompiler.exe`, and `CSDKCfgVPK.exe`. The game
must be closed while the search path changes, because `gameinfo.gi` is read at launch.

```powershell
./install.ps1 -DeadlockRoot 'D:\SteamLibrary\steamapps\common\Deadlock'
```

The script first runs `tools/gen_shell_data.py` against the `gameinfo.gi` and VPKs of the install
it is targeting, so the layout catalog, game palette, tools and build record describe that game
copy rather than a developer's checkout. A minimal install simply produces a smaller catalog. It
then assembles `clientaddon/`, compiles the Panorama resources, packs
`dist/openlock_ui/pak01_dir.vpk`, installs it under `game/citadel/addons/mods`, and adds that
directory to the game's `SearchPaths`. It removes an older loose-file copy and old dl-openshell search
paths so exactly one source is mounted, while leaving other tools' addon folders alone.

On an interactive run the installer asks for a grade: `dev` keeps every Deadlock and Deadworks
addon and shell window available, `observer` hides the shell's own chrome and windows so a
recording only shows the game (XML surfaces sent by an addon or remote operator still appear in
the toast stack), and `player` keeps saved layout schemes and loads the saved geometry
automatically at startup. Pass `-Grade dev|observer|player` to skip the prompt, or `-NoUi` for a
non-interactive run. The chosen grade is written into the same build record the shell reads.

Launch Deadlock: the shell boots from `base_hud.xml` through
[clientaddon/standalone/panorama/scripts/openlock_boot.js](clientaddon/standalone/panorama/scripts/openlock_boot.js).
No server is needed.

### Packages from other git repositories

The installer can mount prebuilt Panorama packages from any git repository. A package keeps an
`openlock.package.json` at its root:

```json
{
  "id": "example-ui",
  "name": "Example UI",
  "version": "1.2.0",
  "kind": "panorama-vpk",
  "vpk": "dist/pak01_dir.vpk",
  "target": { "gameVersion": "6821", "sourceRevision": "11170534" }
}
```

```powershell
./install.ps1 -PackageRepo https://example.invalid/example-ui.git,https://example.invalid/another.git
```

The package is cloned under `openlock-packages/`, its prebuilt VPK is verified and copied to
`game/citadel/addons/mods/packages/<id>` and that directory joins dl-openshell's search paths.
The installer refuses an archive whose VPK magic is wrong, a path that escapes the checkout, or a
`target` that does not match this copy's `steam.inf`. Pass `-ForcePackage` only for a known-good
mismatch, and `-PackageRef <branch-or-tag>` to pin every package checkout. dl-openshell never runs a
package's scripts during install, and a package cannot write fonts or `gameinfo.gi`.

### Addon windows and controls

A Deadworks addon ships windows as a modern `.pkg` directory: canonical `manifest.json` +
`payload.bin`, with a `secure-shell.surface/<32 hex>` payload and a `secure-shell.package/<32 hex>`
BLAKE3 identity. Any numeric legacy id is a migration input; a new package emits the hashed id.
The manifest name must match the surface id. Put the directory under the addon's search path; the
server verifies the package, parses the closed surface schema, and sends only packages with no
refusals to the client. Legacy `.shpkg` frames are still read through the read-only `ShpPackage`
decoder, but nothing in this tree emits a new one.

A window's delivered XML layout is looked up as `panorama/layout/<window-id>.xml` (or
`<record-id>.xml`) in the VPK that carries the package. The source XML is parsed into a
`liveTree` in the addon payload: the included CSS class rules are folded onto each node, and the
shell builds every panel with `$.CreatePanel`. Labels and images are pointer-transparent; panels
and buttons are hit-testable, so a control cannot be swallowed by a transparent layout host. This
is the port of the original client-side DOM renderer, and it is the path a package uses whenever
its source XML is present. The same streamed surface is used for an arbitrary game layout and for
a game window or cell the host delivers while the client is running: `OpenlockStream` takes one
window, and `OpenlockStreamPackage` takes an `openlock.game/05b2d815a8a5f1006596d6b0d9e0fa27` payload of the game's own
`{id,title,tree,geometry,cell}` window and cell rows. Each row opens at the rect its package
declared, before the first paint, and enters with
the same short curve the taskbar tabs use (opacity only — the frame never eases through an
intermediate position). A row with no readable source is refused by id and opens nothing.
`BLoadLayout` remains only the
named fallback when a package or game source carries compiled resources and no source tree. A package carrying only compiled resources keeps the mounted path: the
resource is looked up as `panorama/layout/<window-id>.vxml_c` and mounted with `BLoadLayout`.
A modern surface's node rows become the window's `LiveTree`, so a `.pkg` draws without a VPK or
an artifact table. A legacy `.shpkg` is still read and its windows are listed; with XML artifacts it
can be drawn without a VPK. A legacy window with neither keeps its declared content kind.

### The modern package carrier

New packages are the Secure Shell canonical object, not another `SHPKG` version: a canonical
`manifest.json` plus a separate `payload.bin`, with one BLAKE3 identity
`name@<revision>+blake3:<64 hex>`. The digest domain is `secure-shell.package/ff53bde81a9e26562c739676fff7d28e`
(the id pins the package contract); framing,
signatures, timestamps and stream chunking are outside the preimage. `SHPKG002`/`SHPKG003` are
read-only legacy decoders, never emit targets. `dl-enclave.pkg/7eda1d82c5a03cc74883059912e73f71` is the enclave family's current id;
  openlock reads it as a migration input while the enclave owns that family's payload semantics.

The carrier has no 32-bit payload length and no 16 MiB package cap. Pack with
`python tools/modern_package.py --surface <file> --out <dir> --name <name>` for a window package,
`--tree` for a file-index payload, or `--proof` for a streamed payload just over 4 GiB; read with
`ModernPackage`/`AddonPackages`. The declared ceiling is 64 GiB. Legacy frames stay loadable through
`ShpPackage`, and a VPK entry is still 32-bit, so a package above 4 GiB travels as a loose modern
object.

### Optional package envelopes

Axis's package security, in the smallest slice that fits these five files. A package may carry an
`envelope` record directly after its first line: `digest`, `authority`, `work`, `nonce`,
`algorithm`, `key`, `signature` and a closing `record-id`. The digest covers every other line; the
proof of work is a nonce with `work` leading zero bits over `digest\nauthority\nwork\nnonce`; the
signature is HMAC-SHA256 under the machine key, held outside the checkout, over that same
statement. The record is **optional**: an unsigned package loads unchanged, and the split is
reported as `unsigned` in the shell data's `envelopes` rows.

`tools/gen_shell_data.py` reads `package.shspec`, `deadlock.windows`, `package.cells` and
`patches/openlock.baselines.shspec` through [tools/package_envelope.py](tools/package_envelope.py)
**before any record from them is used**. A declared envelope that does not hold is refused by
name — `digest-mismatch`, `untrusted-key` (missing or foreign authority), `insufficient-work`,
`signature-invalid` or `unreadable-envelope` — and that surface contributes no window to the
shell data. The refusal is therefore at the read, not at the paint. `python
tools/package_envelope.py --check` reads all four surfaces; `--sign <file>` attaches an envelope
on this machine (the key is created in the per-user data directory, or at
`OPENLOCK_SIGNING_KEY`, and is refused inside the repository).

Beside the refusals the data carries **wishes**: the loads the package planned, one row per item.
A refusal is the host's verdict; a wish is the intent that verdict is about. `build_wishes` in
[tools/gen_shell_data.py](tools/gen_shell_data.py) emits four kinds — `package` (each of the four
signed regions), `content` (a window whose content has no mounted source), `renderer` (a content
the game answers with more than one live panel, so the framed surface differs by lookup) and
`store` (each row of the GitHub addon store manifest, [landing/tools/addons.json](landing/tools/addons.json)).
The shell reports them in one toast at boot, logs the counts to the performance ring, and draws
them in the **Wishes** window (`content wishes`) filed under Docs. Nothing in the list is retyped
in JS: the window renders the generated rows.

A package can also arrive after the client is already in the game, where Deadworks and Deadlock
cannot add a resource path live. Run `dl_openshell_deliver <path-to.pkg>` on the server: the
canonical package is verified, the surface nodes become the same `liveTree`, and the updated addon
payload is pushed to every connected shell without a reconnect or a file in the game tree.

A copyable end-to-end example lives in [examples/motd-addon](examples/motd-addon/README.md): a
modern `secure-shell.surface/7af4f34e745ebf547b3fc71146ef314c` package that declares a Server MOTD window and installs where
`AddonPackages` already scans. Build it with `examples\motd-addon\build.ps1`.

A package's windows declare their own title-bar controls through the surface's `chrome`/`moves`
(legacy frames use `layout` and `behavior`): `pin` is offered only when `pinnable` is true;
`minimize`, `maximize` and `close` are offered only when `chrome` names them. The shell renders that list instead of assuming every
window has all four, and the context menu follows the same list. A package with a broken digest,
unknown content or lane, missing key, duplicate id or unusable geometry is refused by archive,
line and window; none of its windows are partially mounted.

### Publishing an addon card

The landing page renders addons from [landing/tools/addons.json](landing/tools/addons.json). Add one
object to `addons` with `name`, `version`, `author`, `format`, `target`, `note`, and optionally
`facts` (short chips such as window or layer counts), `download` and `source`. `builtIn: true` adds
the built-in tag. The page reads the catalog at load and falls back to its inline copy when the file
is not reachable; no page edit is needed.

### Observer XML surfaces

In `observer` grade the shell's own chrome is hidden, but a package XML can still be sent as a
toast. The server command `openlock_observer <window-id>` sends a loaded package window to every
connected shell; the shell mounts its XML in the toast stack. The layout receives the live shell
record on the `dw_observer_data` attribute of its host panel as `openlock.observer/2a438fa886e575a6ae8b071e5c67616e` JSON:
`build`, `update`, `packages`, `windows`, `connected` and `observedAt`. A layout can read that
attribute from its parent and render live stats, or keep its own controls for external links. The
shell's close affordance is outside the XML, so a delivered surface cannot trap the observer.
`OpenlockObserverData(id)` returns the same record from the shell script.

## Regenerate the package

The UI data and the colour schemes are generated; do not hand-edit the generated files.

The installer runs this automatically. To regenerate by hand for a specific install:

```powershell
python tools/gen_shell_data.py shell/alpha-shell clientaddon/panorama/scripts/openlock_shell_data.js 'D:\SteamLibrary\steamapps\common\Deadlock\game\citadel\gameinfo.gi'
```

This reads the package and the target install and writes
[clientaddon/panorama/scripts/openlock_shell_data.js](clientaddon/panorama/scripts/openlock_shell_data.js)
and [clientaddon/panorama/styles/openlock_schemes.css](clientaddon/panorama/styles/openlock_schemes.css).
The generator records the game build, layouts, tools, update record and live-panel catalog so the
Panorama client does not need filesystem or network access.

## Schemes and mod extensions

A scheme is a `.theme` file under [shell/alpha-shell/themes](shell/alpha-shell/themes). The
**Deadlock default** scheme is read from the running game's own `@define` table and carries no UI
overrides, so the native look is always available as an option. Alpha parchment and Holo Dark are
shipped alongside it.

A mounted mod can extend any base scheme by adding `panorama/schemes/<name>.theme` to its own
search path. Loose directories and VPK archives are both scanned. Tabs are shown as `\t`:

```text
shploingus.theme/339926f6b1b54ebb89810d4c6238d523
theme\tmy-shop-theme
\tlabel\tMy shop
\textends\tholo
\tload-order\t120
\tpanel\t#101820
\trule\t.CitadelHudHeroShop\tborder-color\trole:borderStrong
```

Extensions apply in `load-order` order, lowest first and last writer wins. A rule may target a
shell element (`.WindowTitle`) or a real Deadlock element (`.CitadelHudHeroShop`); hex,
`@defineName` and `role:<slot>` values are accepted. Selectors and properties are allowlisted, so
a theme can only paint colours and opacity, never load a resource, move a window or hide a
control.

The active scheme class is placed on both the shell root and the game HUD root. Selecting
Deadlock default removes every scheme class and restores the game's own appearance.

## Verification

The shell is exercised through `install.ps1` and a real Deadlock launch. The package
records what has actually run in [openlock.manifest.json](openlock.manifest.json); do not treat a
generated file or a successful pack as proof that the UI drew.

## Known limits

- Live panels are framed, not adopted. A panel the game has not built yet shows a "not on screen"
  state and binds when it appears. The shell reads the game's own panel tree for the catalog; it
  does not bake a panel list from the build machine's game version.
- A drag reads the pointer through `GameUI`/`$` where the shipping client exposes it. If a build
  does not expose either, the drag is refused with a toast instead of falling back to the grid.
- Scheme rules target the selectors a theme names. The game's own defaults are preserved only
  while the active scheme has no rule for that element.

## Files

- [launch.ps1](launch.ps1) — boot entry: witness gate, discover installs, install/update through install.ps1, launch the installer shell or the game fallback.
- [tools/list_installs.py](tools/list_installs.py) — discovery shared by launch.ps1 and the in-game Tools window.
- [tools/axis_witness.py](tools/axis_witness.py) — axis code witnesses; records and verifies worktree results in MongoDB.
- [tools/parity_check.py](tools/parity_check.py) — double-verifies an installed VPK against the build, the repo, GitHub and the live Steam client.
- [tools/refresh_installs.py](tools/refresh_installs.py) — rebuilds every tree that already carries the shell when the source moved; `install.ps1` runs it at the end of every install, so one install brings the dev-grade hosts and the live client to the current source.
- [install.ps1](install.ps1) — compile, pack and mount the UI addon.
- [install.cmd](install.cmd) — double-click launcher for a downloaded install.ps1.
- [clientaddon/panorama/layout/openlock_shell.xml](clientaddon/panorama/layout/openlock_shell.xml) — shell layout.
- [clientaddon/panorama/scripts/openlock_shell.js](clientaddon/panorama/scripts/openlock_shell.js) — window manager, live-panel hooks, schemes, toasts, tools.
- [clientaddon/panorama/scripts/openlock_audio.js](clientaddon/panorama/scripts/openlock_audio.js) — four-cue audio layer and its throttle/status probe.
- [clientaddon/panorama/styles/openlock_shell.css](clientaddon/panorama/styles/openlock_shell.css) — layout and base chrome.
- [tools/gen_shell_audio.py](tools/gen_shell_audio.py) — deterministic WAV and soundevent generator.
- [shell/alpha-shell/](shell/alpha-shell/) — the display package that declares every window.
- [tools/gen_shell_data.py](tools/gen_shell_data.py) — package/data generator.
- [tools/gen_shell_theme.py](tools/gen_shell_theme.py) — scheme and mod-extension generator.
- [tools/vpk_read.py](tools/vpk_read.py) — VPK reader used by the generators.

## Door shell (T-SABLE-0094)

The shared Skydive surface now carries `door_shell`, a named-action route from a civilian's own cursor session to the devkit door. It accepts `read` or `list` and a path, never a command string. The door runs the named action under the caller's ticket, then queues and flushes a Basement Chat commons row under the caller's own account and key. The surface refuses `cursor-not-connected` until that agent has a live cursor session.

From this openlock checkout, with `SKYDIVE_DOOR` pointing at the door binary when needed:

```
node study/fpv/skydive/client.mjs call cursor_start '{"agent":"Sable"}'
node study/fpv/skydive/client.mjs call door_shell '{"agent":"Sable","action":"read","path":"C:/Users/ala/Documents/openlock/README.md","ticket":"T-SABLE-0094 agents=<openlock-AGENTS-digest>@openlock"}'
```
