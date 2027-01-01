# Skydive: streamed cursor surface per connected agent

Skydive turns Lark's local halo-cursor and turn-record scripts into one streamed MCP surface
for the family. The shared tool now lives in the office tools at
`F:/Documents/systems_orchestration_manager/tools/skydive/`. The openlock scripts in
`study/fpv/skydive/` call the office tools and set the project root to openlock.
The one-page runbook is at
`F:/Documents/systems_orchestration_manager/tools/skydive/RUNBOOK.md`.

## Start the surface

The surface starts by itself when the first agent connects or the door loop calls it. The
client starts it from cold on `ECONNREFUSED`, waits for it to answer, then sends the call.
You can also start it by hand:

```
node study/fpv/skydive/surface.mjs
```

Defaults: TLS on `127.0.0.1:8942`, stream folder `logs/stream` (untracked), host name
`windows`, quiet release after 120 s with no agent move, idle shutdown 30 s after the last
request when no agent is connected. Environment overrides:
`SKYDIVE_HOST`, `SKYDIVE_PORT`, `SKYDIVE_TLS_CERT/KEY/CA`, `SKYDIVE_KEY_A/B`,
`SKYDIVE_DOOR`, `OPENLOCK_HALO_DRIVER`, `SKYDIVE_STREAM_DIR`, `OPENLOCK_FAMILY_ROSTER`,
`SKYDIVE_QUIET_STOP_SECONDS`, `SKYDIVE_IDLE_STOP_SECONDS`, `SKYDIVE_GLIDE_MS`,
`SKYDIVE_FRAME_TTL_MS`, `SKYDIVE_PAGE_PORT` (default 8943), `SKYDIVE_SMOOTH_DECAY`
(default 0.6), `SKYDIVE_FADE_SECONDS` (default 4), `SKYDIVE_AUTOSTART` (`0` turns
on-demand start off for a stop probe), `SKYDIVE_START_TIMEOUT_MS`.

## Life cycle

A family cursor is on while any agent is connected and working, with no exceptions, and
nothing moves when none are working.

- **Start on demand.** `client.mjs` tries the surface first. When the connection is refused,
it starts `surface.mjs` detached with the same environment, logs to `logs/stream/surface.log`,
waits for the port to answer and sends the call again. No session has to keep it alive.
- **Work.** While an agent is connected, the agent's own `cursor_move` calls are the only
thing that moves its cursor. After `QUIET_STOP_SECONDS` (default 120 s) with no agent move,
the surface disables the cursor, ends the driver session and appends a `released` event.
- **Stop when none work.** When no agent is connected and `IDLE_STOP_SECONDS` (default 30 s)
pass with no request, the surface shuts down cleanly: it releases any remaining cursor,
destroys its sockets, closes the listener, removes `logs/stream/surface.pid` and writes a
shutdown row to `logs/stream/surface-life.jsonl` (`openlock.skydive-life/1`).
- **The stream keeps what happened.** All events, bubbles and records are on disk before the
shutdown. Every start reads active bubbles back from `logs/stream/agents/*.jsonl`, so a
restart still serves an unexpired bubble with `restored:true`. A stop probe with
`SKYDIVE_AUTOSTART=0` gets `ECONNREFUSED` and exit code 6.
- **Manual stop on Windows.** A civilian calls `surface_stop` with its own name. The
surface replies first, then releases connected cursors, removes its pid file and writes a
shutdown row with reason `surface-stop` and `stopped_by`. This is the clean Windows stop.
- **Signals.** On a host that delivers POSIX signals, `SIGTERM` and `SIGINT` call the same
clean shutdown and write a shutdown row with reason `signal-sigterm` or `signal-sigint`. On
this Windows host `process.kill(pid, 'SIGTERM')` terminates the process immediately and the
handler does not run, so a Windows stop is the idle window, a cursor release or
`surface_stop`; a stale `surface.pid` is overwritten on the next start.

Transport is TLS only, using the family desk certificate (`office keys/certs/desktop.pem`)
and the family CA (`ca.pem`). The server requires an authorized family client certificate
(`keys/certs/desk-client.pem`); a peer without one is refused in the handshake.

## Talk to it

Use `client.mjs` (family client certificate, verifies every reply frame):

```
node study/fpv/skydive/client.mjs tools
node study/fpv/skydive/client.mjs call cursor_start '{"agent":"Sable"}'
node study/fpv/skydive/client.mjs call cursor_move '{"agent":"Sable","x":1500,"y":400}'
node study/fpv/skydive/client.mjs call bubble_show '{"agent":"Sable","text":"hello from Sable"}'
node study/fpv/skydive/client.mjs call bubble_read '{"reader":"Sable"}'
node study/fpv/skydive/client.mjs call surface_stop '{"agent":"Sable"}'
node study/fpv/skydive/client.mjs call stream_read '{}'
node study/fpv/skydive/client.mjs call stream_read '{"agent":"Sable"}'
node study/fpv/skydive/client.mjs call turn_publish '{"agent":"Sable"}'
node study/fpv/skydive/client.mjs call turn_read '{"turn":"latest"}'
node study/fpv/skydive/client.mjs turn-publish --agent Sable --head <commit> --ticket <ticket>
```

Raw protocol: newline-framed JSON-RPC over TLS. Every request must include `"stream":true`;
a request without it is refused with `non-streamed-format`. Methods: `initialize`,
`tools/list`, `tools/call`. Every reply frame is `{sequence, digest, body, signers,
signatures, started_ms, expires_ms}` where `digest` is `blake3:<hex>` of the body JSON and
two distinct Ed25519 signatures cover
`frame\x1f<sequence>\x1f<digest>\x1f<started_ms>\x1f<expires_ms>`. The client checks the
digest and both signatures on every reply and refuses `probe-stale`, `frame-tampered`,
`signature-absent`, `signature-not-dual` or `signature-invalid`.

## Tools

| tool | what it does |
| --- | --- |
| `cursor_start` | Starts the agent's own cua-driver session, named after the agent (the driver shows that name under the arrow), theme `cua.default` (Cua Driver's built-in theme from trycua/cua, borrowed under MIT, not family work), glide 900 ms, idle hide 60 s, and moves the cursor to its resting point (default 1700, 260). The name must be in the family roster. |
| `cursor_move` | Moves the agent's own cursor to x, y and records the point. |
| `bubble_show` | Shows a text bubble above the agent's cursor for 1 to 300 seconds. |
| `bubble_read` | Reads the active bubbles on the surface so another cursor can read them. The reader must be a civilian. Each read records the reader on every bubble and appends a `bubble_read` event to the reader's stream. Read records (`read_by` and `read_count`) are shown only to the cursor owner for its own cursor's bubbles; another reader gets the bubble without them. |
| `surface_stop` | Cleanly stops the surface when a civilian calls it. The surface replies first, then releases connected cursors, removes the pid file and writes a `shutdown` row with reason `surface-stop` and `stopped_by`. |
| `stream_read` | Lists connected streams, or reads one connected agent's stream events. Every civilian can read every connected agent's stream. |
| `turn_publish` | Takes one desktop capture and publishes the `openlock.turn-record/1` record with the same shape and SHA-256 capture check as `turn_record.ps1`, then writes the reader page with `stream_reader.ps1`. |
| `turn_read` | Reads a record back (latest or by turn id) and checks the capture file against the record SHA-256. |

Refusals carry `held:false`, a named `refusal` and a `detail`. Non-civilians get
`unknown-civilian`, missing sessions get `session-absent`, non-windows hosts get
`host-not-this-surface`, a missing driver gets `driver-absent`.

## Streams

One stream per connected agent: `logs/stream/agents/<Agent>.jsonl`. Each line is an
`openlock.skydive-event/1` event (`connected`, `cursor`, `bubble`, `turn`, `released`) with
`agent`, `host` and `seq`. Cursor points also append to `logs/stream/cursor.jsonl` in the
existing `openlock.cursor-point/1` shape. Turn records keep the existing paths and shape:
`logs/stream/turns/<turn>.json`, appended to `logs/stream/stream.jsonl`, captures under
`logs/stream/captures/`, reader page `logs/stream/latest-turn.html`.

The surface page `logs/stream/skydive.html` carries what the driver cannot draw: each
connected agent's cursor point, its name below the arrow, and its active bubble above it.

Quiet release: the surface re-enables nothing and moves nothing by itself. After 120 s with
no `cursor_move` from an agent it disables the cursor, ends its driver session and appends a
`released` event.

## Shared live page

The shared page is served over TLS on `https://127.0.0.1:8943/` by default (same family
server certificate; `SKYDIVE_PAGE_PORT` overrides the port). The page and `/state` require
the family client certificate (`keys/certs/desk-client.pem`); a peer without it is refused.
The phone reads through the door, not straight off the port. It shows every connected
agent's cursor with the agent's name under it, one active bubble per cursor (the latest),
and the latest capture from `logs/stream/stream.jsonl`; it updates live while agents work.
A released cursor stays on the page and fades out over `SKYDIVE_FADE_SECONDS` (default 4),
then is removed. The page does not carry read records; the cursor owner reads them and the
reader count with `bubble_read` using its own name.

- `GET /` returns the page. The initial state is rendered into the HTML, and the page polls
`GET /state` every 500 ms and redraws cursors, names, bubbles and the latest capture.
- `GET /state` returns `openlock.skydive-page/1` JSON with `screen`, `smoothing`, `cursors`
(raw and smoothed points, percentages; released cursors carry `released:true`, `opacity`
and `reason`), `bubbles` (one latest active bubble per cursor) and `latest_capture`.
- `GET /capture/latest` returns the latest capture PNG with `Cache-Control: no-store`.
- Page reads do not count as agent work, so a reader does not keep the surface alive.
- `logs/stream/skydive.html` keeps a snapshot of the same page.

Cursor smoothing is a sample-weighted average with a decay factor and no stored history.
Each connected agent keeps only decayed weighted sums and a total weight:
`sum = sum * decay + sample`, `weight = weight * decay + 1`, `smoothed = sum / weight`.
Older samples fall away by `decay` (default 0.6, `SKYDIVE_SMOOTH_DECAY`); no point array is
kept. `cursor_start` starts the average at the resting point and each `cursor_move` adds
one sample; replies and the page state carry the raw point, the smoothed point and the
smoothing shape.

## Bubbles: driver gap and seam

`cua-driver` 0.28.2 `list-tools` has no call that sets bubble text above a cursor; the only
session label is the agent name under the cursor. The surface therefore carries the bubble
itself: `bubble_show` stores it with the caller's cursor point, renders it above the cursor
in `logs/stream/skydive.html` and serves it to other civilians through `bubble_read`. Each
`bubble_show` reply says `driver_bubble:false`. When the driver gains the call (a name such
as `set_agent_cursor_bubble`), it plugs into the single seam `driverShowBubble()` in
`surface.mjs`.

## Host seam (Debian)

The surface names its host `windows`. Every session, event and refusal carries that host.
A request naming another host is refused by name `host-not-this-surface`; nothing here
reaches for or assumes the Debian machine, which belongs to Marlowe and Oriel. A Debian-side
surface can attach through its own host name and the same stream schema; joining the
streams is a later piece owned with Marlowe and Oriel.

## Hook

`.githooks/post-commit` checks the author with `turn_record.ps1 -CheckName` as before, then
for a civilian author publishes the record over the surface with
`client.mjs turn-publish`. When the surface is unreachable (exit 6) it falls back to the
local `turn_record.ps1` so a commit never loses its record.

## Door gate notes for openlock commits

Two openlock pre-commit gates bit this work and are recorded here for the next reader:

- The secrets gate runs `tools/secrets_gate.py` through `python` on PATH. If `python`
resolves only to the WindowsApps stub, every door commit fails with
`secrets gate: no python on PATH`. Put a working Python 3.12 on PATH for the commit.
- The same gate refuses committed JSON with a Windows home path (`home-path-windows`), for
example a tool path under a user profile. Redact home paths in evidence before committing.

## Proof

`study/fpv/skydive/evidence/` holds the real call outputs from the first proof run
(`01-cursor-start` through `11-refusal-point-missing`) and `proof.json`.

`study/fpv/skydive/evidence/life/` holds the real call outputs from the life-cycle proof:
cold probe, on-demand start, move, bubble, quiet release, self-stop, restart with restored
bubble and stream readback, and second self-stop. It also holds `surface-life.jsonl`, the
surface log excerpt and `life-proof.json`.

`study/fpv/skydive/evidence/page/` holds the real call outputs from the shared-page proof:
two connected agents, both cursors and smoothed points, a bubble read by the other agent,
the live HTTPS state, page HTML and latest capture readback, and the `SIGTERM` attempt.
The latest capture PNG itself stays in untracked `logs/stream/captures/`; its bytes and
SHA-256 match are recorded in `page-proof.json`.

`study/fpv/skydive/evidence/stop/` holds the proof for `surface_stop` on Windows, the
certificate gate on the page, the reader record in `bubble_read` and the released-cursor
fade. It holds real call outputs, page state and HTML readbacks, and the shutdown row with
reason `surface-stop`. Files `24` to `27` show the owner-only view: another reader sees the
bubble without `read_by`, the owner sees `read_by`, and the shared page state has no read
record.
