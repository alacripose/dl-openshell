// Skydive: the family cursor stream surface.
//
// One TLS MCP endpoint (newline-framed NDJSON, stream:true, dual-signed frames) with tools to
// start an agent's own cursor session, move its cursor, show and read message bubbles, and
// publish and read back turn records. Each connected agent has one stream under
// logs/stream/agents/<Agent>.jsonl that other civilians can read with stream_read.
//
// Transport: TLS only, using the family desk certificate and requiring a family client
// certificate. A peer with no family certificate is refused in the handshake.
// Frames: each response frame carries a BLAKE3 digest of its body and two distinct Ed25519
// signatures over the signed claim, the same shape the family devkit stream uses.
//
// Bubbles: cua-driver 0.28.2 list-tools has no bubble call, so the driver cannot draw text
// above the cursor. The surface carries the bubble instead: it stores it with the agent's
// cursor point, serves it to other civilians through bubble_read, and draws it above the
// named cursor in logs/stream/skydive.html. The seam for a future driver call is the one
// function driverShowBubble() below.
//
// Debian seam: the surface names its host ("windows"). Every session and stream event
// carries that host. A request naming another host is refused by name
// (host-not-this-surface) instead of assuming a route. The Debian machine belongs to
// Marlowe and Oriel; a Debian-side surface attaches through its own host name and the same
// stream schema, and nothing here reaches for it.
//
// Life: the surface runs while any agent is connected and working, and stops itself when
// none are. The client starts the surface on demand when the first agent connects or the
// door loop calls it. After QUIET_STOP_SECONDS with no agent move, an agent's cursor is
// released; when no agent is connected and IDLE_STOP_SECONDS pass with no request, the
// surface shuts down cleanly, removes its pid file, writes a shutdown row to
// logs/stream/surface-life.jsonl and leaves every event on disk. Bubbles are restored from
// the agent streams on start, so a restart reads back the active bubbles that have not
// expired.
//
// Run: node study/fpv/skydive/surface.mjs
import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import https from 'node:https';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const OFFICE = process.env.DEVKIT_ROOT || 'F:/Documents/systems_orchestration_manager';
const STREAM_DIR = process.env.SKYDIVE_STREAM_DIR || path.join(REPO, 'logs', 'stream');
const AGENTS_DIR = path.join(STREAM_DIR, 'agents');
const TURNS_DIR = path.join(STREAM_DIR, 'turns');
const CAPTURES_DIR = path.join(STREAM_DIR, 'captures');
const CURSOR_FILE = path.join(STREAM_DIR, 'cursor.jsonl');
const STREAM_FILE = path.join(STREAM_DIR, 'stream.jsonl');
const PAGE_FILE = path.join(STREAM_DIR, 'skydive.html');
const READER = path.join(REPO, 'study', 'fpv', 'tools', 'stream_reader.ps1');
const DRIVER = process.env.OPENLOCK_HALO_DRIVER
    || path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Cua', 'cua-driver', 'bin', 'cua-driver.exe');
const DOOR = process.env.SKYDIVE_DOOR
    || path.join(OFFICE, 'orchestration-devkit', 'target', 'release', 'devkit-example.exe');
const CERT = process.env.SKYDIVE_TLS_CERT || path.join(OFFICE, 'keys', 'certs', 'desktop.pem');
const KEY = process.env.SKYDIVE_TLS_KEY || path.join(OFFICE, 'keys', 'certs', 'desktop.key');
const CA = process.env.SKYDIVE_TLS_CA || path.join(OFFICE, 'keys', 'certs', 'ca.pem');
const KEY_A = process.env.SKYDIVE_KEY_A || 'F:/Documents/civilians/keys/release-a.key';
const KEY_B = process.env.SKYDIVE_KEY_B || 'F:/Documents/civilians/keys/release-b.key';
const HOST = process.env.SKYDIVE_HOST || '127.0.0.1';
const PORT = Number(process.env.SKYDIVE_PORT || 8942);
const PAGE_PORT = Number(process.env.SKYDIVE_PAGE_PORT || 8943);
const SURFACE_HOST = 'windows';
const SMOOTH_DECAY = (() => {
    const d = Number(process.env.SKYDIVE_SMOOTH_DECAY ?? 0.6);
    return Number.isFinite(d) && d >= 0 && d < 1 ? d : 0.6;
})();
const PAGE_URL = `https://${HOST}:${PAGE_PORT}/`;
const QUIET_STOP_SECONDS = Number(process.env.SKYDIVE_QUIET_STOP_SECONDS || 120);
const IDLE_STOP_SECONDS = Number(process.env.SKYDIVE_IDLE_STOP_SECONDS || 30);
const FADE_SECONDS = (() => {
    const n = Number(process.env.SKYDIVE_FADE_SECONDS ?? 4);
    return Number.isFinite(n) && n >= 0 && n <= 60 ? n : 4;
})();
const FADE_MS = Math.max(1, FADE_SECONDS * 1000);
const PID_FILE = path.join(STREAM_DIR, 'surface.pid');
const LIFE_FILE = path.join(STREAM_DIR, 'surface-life.jsonl');
const GLIDE_MS = Number(process.env.SKYDIVE_GLIDE_MS || 900);
const FRAME_TTL_MS = Number(process.env.SKYDIVE_FRAME_TTL_MS || 30000);
const REST_X = 1700;
const REST_Y = 260;

const log = (line) => { try { process.stderr.write(`skydive: ${line}\n`); } catch {} };
const isoNow = () => new Date().toISOString();

function appendLine(file, line) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, line + '\n', 'utf8');
}
function writeAtomic(file, text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file);
}
function sha256File(file) {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function blake3(bytes) {
    const r = spawnSync(DOOR, ['hash', '-'], { input: bytes, encoding: 'utf8', timeout: 20000 });
    const out = (r.stdout || '').trim();
    if (r.status !== 0 || !/^blake3:[0-9a-f]{64}$/.test(out)) {
        throw new Error('blake3-unavailable: ' + ((r.stderr || '').trim() || 'door hash failed'));
    }
    return out;
}

// Two distinct Ed25519 keys sign each frame. The public key is derived from the seed, so the
// signers field in the frame is the key a third party checks the signatures against.
function loadKey(seedPath) {
    const hex = fs.readFileSync(seedPath, 'utf8').trim();
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error('key-malformed: ' + seedPath);
    const der = Buffer.concat([
        Buffer.from('302e020100300506032b657004220420', 'hex'),
        Buffer.from(hex, 'hex'),
    ]);
    const priv = crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
    const pub = crypto.createPublicKey(priv).export({ format: 'der', type: 'spki' })
        .subarray(-32).toString('hex');
    return { priv, pub };
}
const SIGN_KEYS = [loadKey(KEY_A), loadKey(KEY_B)];
if (SIGN_KEYS[0].pub === SIGN_KEYS[1].pub) throw new Error('signature-not-dual: the two signing keys are the same key');

function signedFrame(sequence, body) {
    const bodyText = JSON.stringify(body);
    const digest = blake3(Buffer.from(bodyText, 'utf8'));
    const started = Date.now();
    const expires = started + FRAME_TTL_MS;
    const claim = `frame\u001f${sequence}\u001f${digest}\u001f${started}\u001f${expires}`;
    const signatures = SIGN_KEYS.map((k) => crypto.sign(null, Buffer.from(claim, 'utf8'), k.priv).toString('hex'));
    return JSON.stringify({
        sequence,
        digest,
        body,
        signers: SIGN_KEYS.map((k) => k.pub),
        signatures,
        started_ms: started,
        expires_ms: expires,
    });
}

// Civilian names come from the family roster, with civilian-names.txt as the fallback.
function loadCivilians() {
    const rosterFile = process.env.OPENLOCK_FAMILY_ROSTER
        || path.join(OFFICE, 'orchestration-devkit', 'roster.json');
    const names = [];
    if (fs.existsSync(rosterFile)) {
        try {
            const rj = JSON.parse(fs.readFileSync(rosterFile, 'utf8'));
            for (const m of rj.members || []) if (m && m.name) names.push(String(m.name).trim());
        } catch { names.length = 0; }
    }
    if (names.length > 0) return { names, source: `the family roster at ${rosterFile}` };
    const fallback = [];
    const namesFile = path.join(REPO, 'study', 'fpv', 'tools', 'civilian-names.txt');
    if (fs.existsSync(namesFile)) {
        for (const line of fs.readFileSync(namesFile, 'utf8').split(/\r?\n/)) {
            const name = line.replace(/#.*/, '').trim();
            if (name) fallback.push(name);
        }
    }
    return { names: fallback, source: 'study/fpv/tools/civilian-names.txt' };
}
const CIVILIANS = loadCivilians();
const CIVILIAN_SET = new Set(CIVILIANS.names.map((n) => n.toLowerCase()));

const connected = new Map();
const releasedCursors = new Map();
let bubbles = [];
let latestCapture = null;
let lastActivity = Date.now();
let shuttingDown = false;
let stopScheduled = false;

// Cursor smoothing: a sample-weighted average with a decay factor and no stored history.
// Per agent we keep only the decayed weighted sums and total weight:
//   sum_new = sum_old * decay + sample,  weight_new = weight_old * decay + 1
//   smoothed = sum_new / weight_new
// Older samples fall away by decay per new sample; no point array is kept.
function addSmoothSample(sm, x, y) {
    sm.sumX = sm.sumX * SMOOTH_DECAY + x;
    sm.sumY = sm.sumY * SMOOTH_DECAY + y;
    sm.weight = sm.weight * SMOOTH_DECAY + 1;
    return { x: sm.sumX / sm.weight, y: sm.sumY / sm.weight };
}
function smoothingInfo() {
    return { method: 'sample-weighted-average-with-decay', decay: SMOOTH_DECAY, history_stored: false };
}
function round2(n) { return Math.round(n * 100) / 100; }

function driverCall(tool, arg, opts = {}) {
    if (!fs.existsSync(DRIVER)) {
        return { ok: false, refusal: 'driver-absent', detail: `cua-driver not found at ${DRIVER}` };
    }
    const argv = ['call', tool, ...(opts.extra || [])];
    const r = spawnSync(DRIVER, argv, {
        input: JSON.stringify(arg || {}),
        encoding: 'utf8',
        timeout: opts.timeout || 30000,
    });
    let json = null;
    try { json = JSON.parse((r.stdout || '').trim()); } catch {}
    return {
        ok: r.status === 0,
        code: r.status,
        text: (r.stdout || '').trim(),
        err: (r.stderr || '').trim(),
        json,
    };
}

let SCREEN = { width: 1920, height: 1080 };
function refreshScreen() {
    const scr = driverCall('get_screen_size', {});
    if (scr.ok && scr.json && scr.json.width && scr.json.height) {
        SCREEN = { width: Number(scr.json.width), height: Number(scr.json.height) };
    }
}

const streamSeq = new Map();
function countExisting(agent) {
    const file = path.join(AGENTS_DIR, `${agent}.jsonl`);
    if (!fs.existsSync(file)) return 0;
    return fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).length;
}
function appendEvent(agent, kind, payload) {
    let seq = streamSeq.get(agent);
    if (seq === undefined) seq = countExisting(agent);
    seq += 1;
    streamSeq.set(agent, seq);
    const event = {
        schema: 'openlock.skydive-event/1',
        seq,
        at: isoNow(),
        kind,
        agent,
        host: SURFACE_HOST,
        ...payload,
    };
    appendLine(path.join(AGENTS_DIR, `${agent}.jsonl`), JSON.stringify(event));
    return event;
}
function appendCursorPoint(agent, x, y, source) {
    appendLine(CURSOR_FILE, JSON.stringify({
        schema: 'openlock.cursor-point/1',
        stream: 'family-screen',
        session: agent,
        x,
        y,
        source,
        at: isoNow(),
    }));
}
function lastCursorFor(agent) {
    if (!fs.existsSync(CURSOR_FILE)) return null;
    const lines = fs.readFileSync(CURSOR_FILE, 'utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].trim()) continue;
        try {
            const row = JSON.parse(lines[i]);
            if (String(row.session) === agent && row.x !== undefined && row.y !== undefined) {
                return { x: Number(row.x), y: Number(row.y), source: 'loop' };
            }
        } catch {}
    }
    return null;
}

// Restore active bubbles from the agent streams. Each bubble is already an event, so a
// restart reads back every bubble whose TTL has not passed.
function loadBubblesFromStream() {
    const found = new Map();
    const reads = [];
    if (!fs.existsSync(AGENTS_DIR)) return [];
    for (const name of fs.readdirSync(AGENTS_DIR)) {
        if (!name.endsWith('.jsonl')) continue;
        let text;
        try { text = fs.readFileSync(path.join(AGENTS_DIR, name), 'utf8'); } catch { continue; }
        for (const line of text.split('\n')) {
            if (!line.trim()) continue;
            let ev;
            try { ev = JSON.parse(line); } catch { continue; }
            if (ev.kind === 'bubble_read' && ev.reader && Array.isArray(ev.bubble_ids)) {
                reads.push({ reader: String(ev.reader), bubble_ids: ev.bubble_ids.map(String), at: ev.at || ev.read_at || null });
                continue;
            }
            if (ev.kind !== 'bubble' || !ev.bubble || !ev.bubble.text || !ev.bubble.expires_at) continue;
            const b = ev.bubble;
            const id = String(b.id || `${String(ev.agent).toLowerCase()}-${ev.seq}`);
            found.set(id, {
                id,
                agent: ev.agent,
                host: ev.host || SURFACE_HOST,
                text: b.text,
                at: ev.at,
                ttl_seconds: b.ttl_seconds,
                expires_at: b.expires_at,
                cursor: b.cursor || null,
                restored: true,
                read_by: [],
            });
        }
    }
    for (const r of reads) {
        for (const id of r.bubble_ids) {
            const b = found.get(id);
            if (b && !b.read_by.some((x) => x.agent === r.reader)) b.read_by.push({ agent: r.reader, at: r.at });
        }
    }
    const now = Date.now();
    return [...found.values()]
        .filter((b) => Date.parse(b.expires_at) > now)
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function lifeRow(action, payload = {}) {
    appendLine(LIFE_FILE, JSON.stringify({
        schema: 'openlock.skydive-life/1',
        at: isoNow(),
        action,
        pid: process.pid,
        ...payload,
    }));
}

function escapeHtml(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// A released cursor stays on the page for a short fade, then leaves. Only the release
// snapshot and timestamp are kept; no cursor motion history is stored.
function pruneReleased(now) {
    const removed = [];
    for (const [agent, r] of [...releasedCursors.entries()]) {
        if (now - r.released_ms >= FADE_MS) {
            releasedCursors.delete(agent);
            removed.push(agent);
        }
    }
    return removed;
}
function releaseSnapshot(agent, c, reason) {
    if (!c) return;
    releasedCursors.set(agent, {
        agent: c.agent || agent,
        host: c.host || SURFACE_HOST,
        x: c.x,
        y: c.y,
        smoothed: { x: c.smoothed ? c.smoothed.x : c.x, y: c.smoothed ? c.smoothed.y : c.y },
        connected_at: c.connected_at,
        released_at: isoNow(),
        released_ms: Date.now(),
        reason,
    });
}

// The shared page state: what every reader sees, on this host or another.
function buildPageState() {
    const now = Date.now();
    pruneReleased(now);
    const activeBubbles = bubbles.filter((b) => Date.parse(b.expires_at) > now);
    const latestFor = new Map();
    for (const b of activeBubbles) {
        const prev = latestFor.get(b.agent);
        if (!prev || Date.parse(b.at) >= Date.parse(prev.at)) latestFor.set(b.agent, b);
    }
    // Read records are for the cursor owner only, so the shared page never carries them.
    const bubbleFor = (agent) => {
        const bubble = latestFor.get(agent);
        return bubble ? {
            id: bubble.id,
            agent: bubble.agent,
            text: bubble.text,
            at: bubble.at,
            expires_at: bubble.expires_at,
            ttl_seconds: bubble.ttl_seconds,
            cursor: bubble.cursor,
        } : null;
    };
    const row = (c, extra = {}) => {
        const sx = c.smoothed ? c.smoothed.x : c.x;
        const sy = c.smoothed ? c.smoothed.y : c.y;
        return {
            agent: c.agent,
            host: c.host,
            raw: { x: c.x, y: c.y },
            smoothed: { x: round2(sx), y: round2(sy) },
            left_pct: +((sx / SCREEN.width) * 100).toFixed(3),
            top_pct: +((sy / SCREEN.height) * 100).toFixed(3),
            connected_at: c.connected_at,
            bubble: bubbleFor(c.agent),
            released: false,
            ...extra,
        };
    };
    const connectedRows = [...connected.values()].map((c) => row(c));
    const fadingRows = [...releasedCursors.values()]
        .filter((r) => !connected.has(r.agent))
        .map((r) => {
            const age = Math.max(0, now - r.released_ms);
            const opacity = round2(Math.max(0, 1 - age / FADE_MS));
            return row(r, {
                released: true,
                released_at: r.released_at,
                released_ms: r.released_ms,
                reason: r.reason,
                opacity,
            });
        });
    const cursors = [...connectedRows, ...fadingRows];
    const visibleAgents = new Set(cursors.map((c) => c.agent));
    const pageBubbles = [...latestFor.entries()]
        .filter(([agent]) => visibleAgents.has(agent))
        .map(([agent]) => bubbleFor(agent))
        .filter(Boolean);
    const cap = latestCapture ? {
        turn: latestCapture.turn,
        at: latestCapture.at,
        agent: latestCapture.agent,
        cursor: latestCapture.cursor,
        file: latestCapture.capture.file,
        sha256: latestCapture.capture.sha256,
        bytes: latestCapture.capture.bytes,
        url: `/capture/latest?turn=${encodeURIComponent(latestCapture.turn)}`,
    } : null;
    return {
        schema: 'openlock.skydive-page/1',
        at: isoNow(),
        host: SURFACE_HOST,
        screen: { width: SCREEN.width, height: SCREEN.height },
        smoothing: smoothingInfo(),
        page_url: PAGE_URL,
        connected_count: connectedRows.length,
        releasing_count: fadingRows.length,
        cursors,
        bubbles: pageBubbles,
        latest_capture: cap,
    };
}

function cursorNodes(state) {
    if (!state.cursors.length) return '<p class="note" style="padding:12px">No connected cursors.</p>';
    return state.cursors.map((c) => {
        const bubble = c.bubble
            ? `<div class="bubble" data-agent="${escapeHtml(c.agent)}">${escapeHtml(c.bubble.text)}</div>`
            : '';
        const cls = c.released ? 'cursor released' : 'cursor';
        const style = `left:${c.left_pct}%;top:${c.top_pct}%` + (c.released ? `;opacity:${c.opacity}` : '');
        return `<div class="${cls}" data-agent="${escapeHtml(c.agent)}" style="${style}">
  <div class="dot"></div>
  <div class="arrow"></div>
  <div class="label">${escapeHtml(c.agent)}</div>
  ${bubble}
</div>`;
    }).join('\n');
}

function buildSurfaceHtml(state) {
    const initial = JSON.stringify(state).replace(/</g, '\\u003c');
    const captureHtml = state.latest_capture
        ? `<img id="latest-capture" data-turn="${escapeHtml(state.latest_capture.turn)}" src="${escapeHtml(state.latest_capture.url)}" alt="Latest desktop capture from ${escapeHtml(state.latest_capture.agent)}">`
        : '<img id="latest-capture" data-turn="" alt="Latest desktop capture" style="display:none">';
    const captureCaption = state.latest_capture
        ? `Last capture <code>${escapeHtml(state.latest_capture.turn)}</code> by <strong>${escapeHtml(state.latest_capture.agent)}</strong> at ${escapeHtml(state.latest_capture.at)} &mdash; cursor ${escapeHtml(JSON.stringify(state.latest_capture.cursor))}`
        : 'No turn capture published yet.';
    const listHtml = state.cursors.length
        ? state.cursors.map((c) => `<li><code>${escapeHtml(c.agent)}</code> raw ${c.raw.x}, ${c.raw.y}; smoothed ${c.smoothed.x}, ${c.smoothed.y} at ${c.left_pct}%, ${c.top_pct}% on ${escapeHtml(c.host)}${c.released ? ` releasing (opacity ${c.opacity})` : ''}</li>`).join('\n')
        : '<li>none</li>';
    const bubbleHtml = state.bubbles.length
        ? state.bubbles.map((b) => `<li><strong>${escapeHtml(b.agent)}</strong>: ${escapeHtml(b.text)} <span class="note">(expires ${escapeHtml(b.expires_at)})</span></li>`).join('\n')
        : '<li>none</li>';
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Skydive shared surface</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 20px; background: #12141a; color: #e6e8ee; font: 14px/1.4 system-ui, sans-serif; }
  main { max-width: 1100px; margin: 0 auto; }
  h1 { margin: 0 0 4px; font-size: 18px; font-weight: 600; }
  p.note { color: #9aa3b2; margin: 0 0 12px; }
  #status { color: #8fe3a8; font-weight: 600; }
  .stage { position: relative; width: 100%; aspect-ratio: ${state.screen.width} / ${state.screen.height}; background: #1a1d25; border: 1px solid #2a2f3a; border-radius: 8px; overflow: hidden; }
  .cursor { position: absolute; width: 0; height: 0; }
  .cursor.released { transition: opacity .4s linear; pointer-events: none; }
  .arrow { position: absolute; left: -4px; top: -4px; width: 0; height: 0; border-left: 9px solid #ff5dc8; border-bottom: 9px solid transparent; transform: rotate(-15deg); filter: drop-shadow(0 0 2px #000); }
  .dot { position: absolute; left: -3px; top: -3px; width: 6px; height: 6px; border-radius: 50%; background: #ff5dc8; }
  .label { position: absolute; left: 8px; top: 8px; white-space: nowrap; font-weight: 600; color: #ffd4f1; background: rgba(18,20,26,.78); padding: 1px 5px; border-radius: 4px; }
  .bubble { position: absolute; left: 0; top: 0; transform: translate(-50%, calc(-100% - 14px)); max-width: 260px; padding: 5px 9px; border-radius: 10px; background: #f4f7ff; color: #12141a; font-weight: 500; box-shadow: 0 2px 8px rgba(0,0,0,.45); white-space: pre-wrap; }
  .bubble:after { content: ""; position: absolute; left: 50%; bottom: -5px; margin-left: -5px; border-width: 5px 5px 0 5px; border-style: solid; border-color: #f4f7ff transparent transparent transparent; }
  h2 { font-size: 14px; margin: 18px 0 6px; color: #9aa3b2; font-weight: 600; }
  code { color: #cfd6e4; }
  ul { margin: 0; padding-left: 18px; }
  figure { margin: 0; }
  figure img { width: 100%; border: 1px solid #2a2f3a; border-radius: 8px; display: block; }
  figcaption { color: #9aa3b2; margin-top: 6px; }
</style>
</head>
<body>
<main>
<h1>Skydive shared surface</h1>
<p class="note">Live page for every connected agent. Cursors, names, bubbles and the latest capture update while agents work. <span id="status">connecting</span> &mdash; updated <span id="updated-at">${escapeHtml(state.at)}</span></p>
<div id="stage" class="stage">
${cursorNodes(state)}
</div>
<h2>Latest capture</h2>
<figure>
${captureHtml}
<figcaption id="capture-caption">${captureCaption}</figcaption>
</figure>
<h2>Connected cursors (<span id="connected-count">${state.connected_count}</span>)</h2>
<ul id="cursor-list">
${listHtml}
</ul>
<p class="note">Smoothing: <code>${escapeHtml(state.smoothing.method)}</code>, decay <code>${state.smoothing.decay}</code>, no stored history. Bubbles live on the surface because cua-driver 0.28.2 has no bubble call; the seam is <code>driverShowBubble</code> in <code>study/fpv/skydive/surface.mjs</code>.</p>
<h2>Active bubbles (<span id="bubble-count">${state.bubbles.length}</span>)</h2>
<ul id="bubble-list">
${bubbleHtml}
</ul>
</main>
<script>
window.__SKYDIVE_INITIAL__ = ${initial};
(function () {
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function render(state) {
    var stage = document.getElementById('stage');
    if (!state.cursors.length) {
      stage.innerHTML = '<p class="note" style="padding:12px">No connected cursors.</p>';
    } else {
      stage.innerHTML = state.cursors.map(function (c) {
        var bubble = c.bubble ? '<div class="bubble" data-agent="' + esc(c.agent) + '">' + esc(c.bubble.text) + '</div>' : '';
        var style = 'left:' + c.left_pct + '%;top:' + c.top_pct + '%' + (c.released ? ';opacity:' + c.opacity : '');
        return '<div class="' + (c.released ? 'cursor released' : 'cursor') + '" data-agent="' + esc(c.agent) + '" style="' + style + '">' +
          '<div class="dot"></div><div class="arrow"></div><div class="label">' + esc(c.agent) + '</div>' + bubble + '</div>';
      }).join('');
    }
    document.getElementById('connected-count').textContent = state.connected_count;
    document.getElementById('bubble-count').textContent = state.bubbles.length;
    document.getElementById('cursor-list').innerHTML = state.cursors.length ? state.cursors.map(function (c) {
      return '<li><code>' + esc(c.agent) + '</code> raw ' + c.raw.x + ', ' + c.raw.y + '; smoothed ' + c.smoothed.x + ', ' + c.smoothed.y + ' at ' + c.left_pct + '%, ' + c.top_pct + '% on ' + esc(c.host) + (c.released ? ' releasing (opacity ' + c.opacity + ')' : '') + '</li>';
    }).join('') : '<li>none</li>';
    document.getElementById('bubble-list').innerHTML = state.bubbles.length ? state.bubbles.map(function (b) {
      return '<li><strong>' + esc(b.agent) + '</strong>: ' + esc(b.text) + ' <span class="note">(expires ' + esc(b.expires_at) + ')</span></li>';
    }).join('') : '<li>none</li>';
    var img = document.getElementById('latest-capture');
    var cap = state.latest_capture;
    if (cap) {
      if (img.dataset.turn !== cap.turn) { img.src = cap.url; img.dataset.turn = cap.turn; }
      img.style.display = 'block';
      document.getElementById('capture-caption').innerHTML = 'Last capture <code>' + esc(cap.turn) + '</code> by <strong>' + esc(cap.agent) + '</strong> at ' + esc(cap.at) + ' &mdash; cursor ' + esc(JSON.stringify(cap.cursor));
    } else {
      img.style.display = 'none';
      document.getElementById('capture-caption').textContent = 'No turn capture published yet.';
    }
    document.getElementById('updated-at').textContent = state.at;
    document.getElementById('status').textContent = 'live';
  }
  render(window.__SKYDIVE_INITIAL__);
  setInterval(function () {
    fetch('/state', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('state'); return r.json(); }).then(render).catch(function () {
      document.getElementById('status').textContent = 'reconnecting';
    });
  }, 500);
})();
</script>
</body>
</html>
`;
}

function renderSurfacePage() {
    const state = buildPageState();
    const page = buildSurfaceHtml(state);
    writeAtomic(PAGE_FILE, page);
    return page;
}

function loadLatestCapture() {
    try {
        if (!fs.existsSync(STREAM_FILE)) return null;
        const lines = fs.readFileSync(STREAM_FILE, 'utf8').split('\n').filter((l) => l.trim());
        if (!lines.length) return null;
        const rec = JSON.parse(lines[lines.length - 1]);
        if (!rec.capture || !rec.capture.file) return null;
        const file = path.join(REPO, String(rec.capture.file).replace(/\//g, path.sep));
        if (!fs.existsSync(file)) return null;
        return { turn: rec.turn, at: rec.at, agent: rec.agent, cursor: rec.cursor, capture: rec.capture, file };
    } catch { return null; }
}

// The single seam for a driver bubble call. cua-driver 0.28.2 list-tools has no call that
// sets text above a session cursor, so this reports that plainly and the surface carries
// the bubble. When the driver gains the call (a name such as set_agent_cursor_bubble), it
// belongs here and nowhere else.
function driverShowBubble() {
    return {
        supported: false,
        driver: 'cua-driver 0.28.2',
        absent_call: 'set_agent_cursor_bubble',
        seam: 'driverShowBubble',
        detail: 'the driver has no bubble call; the surface stores, renders and serves the bubble above the cursor',
    };
}

function refuse(refusal, detail) {
    return { held: false, refusal, detail };
}
function hostRefusal(host) {
    if (host === undefined || host === null || host === '' || String(host).toLowerCase() === SURFACE_HOST) return null;
    return refuse('host-not-this-surface',
        `this surface carries the ${SURFACE_HOST} host only; host ${host} is the clean seam for the Debian-side surface (Marlowe and Oriel), not a route this surface assumes`);
}
function civilianRefusal(agent) {
    if (!CIVILIAN_SET.has(String(agent).toLowerCase())) {
        return refuse('unknown-civilian', `'${agent}' is not a known civilian name in ${CIVILIANS.source}`);
    }
    return null;
}
function intArg(v) {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : null;
}

function toolCursorStart(a) {
    const agent = String(a.agent || '').trim();
    if (!agent) return refuse('agent-absent', 'name the agent starting its own cursor session');
    const badName = civilianRefusal(agent); if (badName) return badName;
    const badHost = hostRefusal(a.host); if (badHost) return badHost;
    if (!fs.existsSync(DRIVER)) return refuse('driver-absent', `cua-driver not found at ${DRIVER}`);
    const x = a.x === undefined ? REST_X : intArg(a.x);
    const y = a.y === undefined ? REST_Y : intArg(a.y);
    if (x === null || y === null) return refuse('cursor-point-invalid', 'x and y must be numbers');
    refreshScreen();
    const steps = [
        ['start_session', { session: agent }],
        ['set_agent_cursor_theme', { session: agent, theme_id: 'cua.default', reduced_motion: 'off' }],
        ['set_agent_cursor_motion', { session: agent, idle_hide_ms: 60000, glide_duration_ms: GLIDE_MS }],
        ['set_agent_cursor_enabled', { session: agent, enabled: true }],
        ['move_cursor', { session: agent, x, y }],
    ];
    for (const [tool, arg] of steps) {
        const r = driverCall(tool, arg);
        if (!r.ok) return refuse('driver-call-failed', `${tool}: ${(r.err || r.text || 'driver refused').slice(0, 240)}`);
    }
    releasedCursors.delete(agent);
    connected.set(agent, {
        agent,
        host: SURFACE_HOST,
        x,
        y,
        smoothed: { x, y },
        smooth: { sumX: x, sumY: y, weight: 1 },
        connected_at: isoNow(),
        last_move_at: Date.now(),
    });
    appendCursorPoint(agent, x, y, 'surface-resting');
    appendEvent(agent, 'connected', { cursor: { x, y }, source: 'surface-resting' });
    renderSurfacePage();
    return {
        held: true,
        tool: 'cursor_start',
        agent,
        host: SURFACE_HOST,
        session: agent,
        cursor: { x, y },
        smoothed: { x, y },
        smoothing: smoothingInfo(),
        page_url: PAGE_URL,
        stream: `logs/stream/agents/${agent}.jsonl`,
        life: { quiet_release_seconds: QUIET_STOP_SECONDS, idle_stop_seconds: IDLE_STOP_SECONDS, stops_when_no_agent_connected: true },
        driver: {
            path: DRIVER,
            version: '0.28.2',
            theme: 'cua.default',
            theme_credit: 'Cua Driver built-in theme cua.default (trycua/cua), borrowed under MIT',
            glide_duration_ms: GLIDE_MS,
            idle_hide_ms: 60000,
            quiet_release_seconds: QUIET_STOP_SECONDS,
        },
    };
}

function toolCursorMove(a) {
    const agent = String(a.agent || '').trim();
    if (!agent) return refuse('agent-absent', 'name the agent moving its cursor');
    const badHost = hostRefusal(a.host); if (badHost) return badHost;
    const c = connected.get(agent);
    if (!c) return refuse('session-absent', `no cursor session for '${agent}'; call cursor_start first`);
    const x = intArg(a.x);
    const y = intArg(a.y);
    if (x === null || y === null) return refuse('cursor-point-required', 'x and y must be numbers');
    const r = driverCall('move_cursor', { session: agent, x, y });
    if (!r.ok) return refuse('driver-call-failed', `move_cursor: ${(r.err || r.text || 'driver refused').slice(0, 240)}`);
    c.x = x; c.y = y; c.last_move_at = Date.now();
    c.smoothed = addSmoothSample(c.smooth, x, y);
    appendCursorPoint(agent, x, y, 'surface');
    appendEvent(agent, 'cursor', { cursor: { x, y }, source: 'surface' });
    renderSurfacePage();
    return {
        held: true,
        tool: 'cursor_move',
        agent,
        host: c.host,
        cursor: { x, y },
        smoothed: { x: round2(c.smoothed.x), y: round2(c.smoothed.y) },
        smoothing: smoothingInfo(),
        at: isoNow(),
    };
}

function toolBubbleShow(a) {
    const agent = String(a.agent || '').trim();
    if (!agent) return refuse('agent-absent', 'name the agent showing the bubble');
    const badHost = hostRefusal(a.host); if (badHost) return badHost;
    const c = connected.get(agent);
    if (!c) return refuse('session-absent', `no cursor session for '${agent}'; call cursor_start first`);
    const text = String(a.text === undefined ? '' : a.text).trim();
    if (!text) return refuse('bubble-text-absent', 'a bubble needs text');
    if (text.length > 240) return refuse('bubble-text-too-long', 'keep the bubble to 240 characters or fewer');
    const ttl = a.ttl_seconds === undefined ? 20 : Number(a.ttl_seconds);
    if (!Number.isFinite(ttl) || ttl < 1 || ttl > 300) return refuse('bubble-ttl-invalid', 'ttl_seconds must be between 1 and 300');
    const at = isoNow();
    const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();
    const bubble = {
        id: `${agent.toLowerCase()}-${Date.now()}-${bubbles.length + 1}`,
        agent,
        host: c.host,
        text,
        at,
        ttl_seconds: ttl,
        expires_at: expiresAt,
        cursor: { x: c.x, y: c.y },
        read_by: [],
    };
    bubbles.push(bubble);
    appendEvent(agent, 'bubble', {
        bubble: { id: bubble.id, text, ttl_seconds: ttl, expires_at: expiresAt, cursor: bubble.cursor },
        driver_bubble: false,
    });
    renderSurfacePage();
    return {
        held: true,
        tool: 'bubble_show',
        agent,
        bubble,
        driver_bubble: false,
        surface: {
            stored: true,
            rendered: true,
            page: 'logs/stream/skydive.html',
            page_url: PAGE_URL,
            read_by: 'bubble_read',
            seam: 'driverShowBubble',
        },
        driver: driverShowBubble(),
        detail: 'cua-driver 0.28.2 has no bubble call; the surface carries the bubble above the cursor and other civilians read it with bubble_read',
    };
}

function toolBubbleRead(a) {
    const reader = String(a.reader ?? a.agent ?? '').trim();
    if (!reader) return refuse('reader-absent', 'name the civilian reading the bubbles with reader');
    const badName = civilianRefusal(reader); if (badName) return badName;
    const badHost = hostRefusal(a.host); if (badHost) return badHost;
    const readAt = isoNow();
    const now = Date.now();
    const includeExpired = a.include_expired === true;
    let list = bubbles.filter((b) => includeExpired || Date.parse(b.expires_at) > now);
    if (a.from) list = list.filter((b) => b.agent === String(a.from));
    if (a.host) list = list.filter((b) => b.host === String(a.host));
    for (const b of list) {
        if (!Array.isArray(b.read_by)) b.read_by = [];
        if (!b.read_by.some((r) => r.agent === reader)) b.read_by.push({ agent: reader, at: readAt });
    }
    if (list.length) {
        appendEvent(reader, 'bubble_read', {
            reader,
            bubble_ids: list.map((b) => b.id),
            bubbles: list.map((b) => ({ id: b.id, agent: b.agent })),
            read_at: readAt,
        });
    }
    // The reader record is shown only to the owner of each cursor's bubble.
    const view = list.map((b) => {
        const copy = { ...b };
        delete copy.read_by;
        if (b.agent === reader) {
            copy.read_by = b.read_by || [];
            copy.read_count = copy.read_by.length;
        }
        return copy;
    });
    const result = {
        held: true,
        tool: 'bubble_read',
        reader,
        at: readAt,
        count: list.length,
        bubbles: view,
        recorded: true,
        driver_bubble: false,
        detail: 'bubbles live on the surface; cua-driver 0.28.2 has no bubble call',
    };
    const owned = list.filter((b) => b.agent === reader);
    if (owned.length) {
        result.recorded_bubbles = owned.map((b) => ({ id: b.id, agent: b.agent, reader }));
    }
    return result;
}

function toolSurfaceStop(a) {
    const agent = String(a.agent || '').trim();
    if (!agent) return refuse('agent-absent', 'name the civilian stopping the surface');
    const badName = civilianRefusal(agent); if (badName) return badName;
    const badHost = hostRefusal(a.host); if (badHost) return badHost;
    if (!stopScheduled && !shuttingDown) {
        stopScheduled = true;
        setTimeout(() => shutdown('surface-stop', { stopped_by: agent }), 150);
    }
    return {
        held: true,
        tool: 'surface_stop',
        agent,
        stopping: true,
        reason: 'surface-stop',
        stopped_by: agent,
        detail: 'the surface releases connected cursors, removes its pid file and writes a shutdown row after this reply',
    };
}

function toolStreamRead(a) {
    if (a.agent === undefined || a.agent === null || a.agent === '') {
        const streams = [...connected.values()].map((c) => ({
            agent: c.agent,
            host: c.host,
            cursor: { x: c.x, y: c.y },
            connected: true,
            stream: `logs/stream/agents/${c.agent}.jsonl`,
            events: countExisting(c.agent),
        }));
        return { held: true, tool: 'stream_read', streams, count: streams.length, detail: 'one stream per connected agent; pass agent to read its events' };
    }
    const agent = String(a.agent);
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(agent)) return refuse('agent-name-invalid', 'agent names use letters, digits, dot, underscore and hyphen');
    const file = path.join(AGENTS_DIR, `${agent}.jsonl`);
    if (!fs.existsSync(file)) return refuse('stream-absent', `no stream for '${agent}' at logs/stream/agents/${agent}.jsonl`);
    const since = a.since === undefined ? 0 : Number(a.since);
    const events = [];
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try {
            const ev = JSON.parse(line);
            if (Number(ev.seq) > since) events.push(ev);
        } catch {}
    }
    return { held: true, tool: 'stream_read', agent, connected: connected.has(agent), stream: `logs/stream/agents/${agent}.jsonl`, count: events.length, events };
}

function pngSize(buf) {
    if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a) return null;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function toolTurnPublish(a) {
    const agent = String(a.agent || '').trim();
    if (!agent) return refuse('agent-absent', 'name the agent publishing the turn record');
    const badName = civilianRefusal(agent); if (badName) return badName;
    const badHost = hostRefusal(a.host); if (badHost) return badHost;
    if (!fs.existsSync(DRIVER)) return refuse('driver-absent', `cua-driver not found at ${DRIVER}`);
    refreshScreen();
    let px, py, src;
    if (a.x !== undefined && a.y !== undefined) {
        px = intArg(a.x); py = intArg(a.y); src = 'arg';
        if (px === null || py === null) return refuse('cursor-point-invalid', 'x and y must be numbers');
    } else if (connected.has(agent)) {
        const c = connected.get(agent);
        px = c.x; py = c.y; src = 'surface';
    } else {
        const last = lastCursorFor(agent);
        if (last) { px = last.x; py = last.y; src = last.source; }
        else { px = REST_X; py = REST_Y; src = 'resting'; }
    }
    const doorHead = String(a.door_head || '');
    let doorTicket = String(a.door_ticket || process.env.DEVKIT_TICKET || '');
    if (!doorTicket) doorTicket = doorHead;
    const cleanTurn = (s) => s.replace(/[^A-Za-z0-9._-]/g, '-');
    let turn;
    if (a.turn) turn = cleanTurn(String(a.turn));
    else if (doorHead) turn = 'door-' + doorHead.replace(/[^A-Za-z0-9]/g, '').toLowerCase().slice(0, 12);
    else turn = 'turn-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15);

    fs.mkdirSync(CAPTURES_DIR, { recursive: true });
    fs.mkdirSync(TURNS_DIR, { recursive: true });
    const capPath = path.join(CAPTURES_DIR, `${turn}.png`);
    const cap = driverCall('get_desktop_state', {}, { extra: ['--screenshot-out-file', capPath], timeout: 45000 });
    if (!fs.existsSync(capPath)) {
        return refuse('screen-capture-failed', `get_desktop_state wrote no capture at ${capPath}: ${(cap.err || cap.text || 'driver returned no file').slice(0, 240)}`);
    }
    const buf = fs.readFileSync(capPath);
    const size = pngSize(buf);
    if (!size) return refuse('capture-not-png', `the capture at ${capPath} is not a readable PNG`);
    const sha = sha256File(capPath);
    const rec = {
        schema: 'openlock.turn-record/1',
        stream: 'family-screen',
        turn,
        at: isoNow(),
        session: agent,
        agent,
        cursor: { x: px, y: py, source: src },
        screen: { width: SCREEN.width, height: SCREEN.height, capture_width: size.width, capture_height: size.height },
        capture: {
            file: path.relative(REPO, capPath).replace(/\\/g, '/'),
            sha256: sha,
            bytes: buf.length,
        },
        door: { head: doorHead, ticket: doorTicket },
        producer: 'study/fpv/skydive/surface.mjs',
    };
    const turnFile = path.join(TURNS_DIR, `${turn}.json`);
    fs.writeFileSync(turnFile, JSON.stringify(rec, null, 2), 'utf8');
    appendLine(STREAM_FILE, JSON.stringify(rec));

    // The same hash check the local writer used: recompute from the capture file and refuse
    // when it does not match the record, then let stream_reader.ps1 verify and build the page.
    const readback = sha256File(capPath);
    if (readback !== rec.capture.sha256) {
        return refuse('capture-hash-mismatch', `capture sha256 ${readback} does not match record ${rec.capture.sha256}`);
    }
    const rr = spawnSync('powershell.exe', [
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', READER, '-Turn', turn, '-StreamDir', STREAM_DIR,
    ], { encoding: 'utf8', timeout: 60000 });
    if (rr.status !== 0) {
        return refuse('capture-hash-check-failed', `stream_reader.ps1 exited ${rr.status}: ${((rr.stderr || rr.stdout) || '').trim().slice(0, 300)}`);
    }
    latestCapture = { turn, at: rec.at, agent, cursor: rec.cursor, capture: rec.capture, file: capPath };
    appendEvent(agent, 'turn', {
        turn,
        record_file: `logs/stream/turns/${turn}.json`,
        capture: rec.capture,
        verified: true,
    });
    renderSurfacePage();
    return {
        held: true,
        tool: 'turn_publish',
        agent,
        turn,
        verified: true,
        capture_sha256: readback,
        capture_sha256_match: true,
        record: rec,
        reader_page: 'logs/stream/latest-turn.html',
    };
}

function toolTurnRead(a) {
    const turn = a.turn === undefined || a.turn === null || a.turn === '' ? 'latest' : String(a.turn);
    let record;
    let source;
    try {
        if (turn === 'latest') {
            const lines = fs.readFileSync(STREAM_FILE, 'utf8').split('\n').filter((l) => l.trim());
            if (!lines.length) return refuse('record-absent', 'logs/stream/stream.jsonl holds no turn record');
            record = JSON.parse(lines[lines.length - 1]);
            source = 'logs/stream/stream.jsonl';
        } else {
            const file = path.join(TURNS_DIR, `${turn.replace(/[^A-Za-z0-9._-]/g, '-')}.json`);
            record = JSON.parse(fs.readFileSync(file, 'utf8'));
            source = `logs/stream/turns/${turn.replace(/[^A-Za-z0-9._-]/g, '-')}.json`;
        }
    } catch (e) {
        return refuse('record-absent', String(e && e.message || e));
    }
    const capPath = path.join(REPO, String(record.capture && record.capture.file || '').replace(/\//g, path.sep));
    const exists = fs.existsSync(capPath);
    const actual = exists ? sha256File(capPath) : '';
    const match = exists && actual === String(record.capture && record.capture.sha256);
    return {
        held: match,
        refusal: match ? null : 'capture-hash-mismatch',
        tool: 'turn_read',
        read_back: true,
        record_file: source,
        verified: match,
        verify: { capture_exists: exists, capture_sha256: actual, sha256_match: match },
        record,
    };
}

const TOOL_DEFS = [
    {
        name: 'cursor_start',
        description: 'Start the calling agent\'s own cursor session. The civilian name is the driver session label shown under the arrow. Theme cua.default is Cua Driver\'s built-in theme (trycua/cua), borrowed under MIT. The cursor is released after two quiet minutes with no agent move.',
        inputSchema: {
            type: 'object',
            properties: {
                agent: { type: 'string', description: 'civilian name from the family roster' },
                x: { type: 'number', description: 'resting x in screen pixels, default 1700' },
                y: { type: 'number', description: 'resting y in screen pixels, default 260' },
                host: { type: 'string', description: 'host name, default windows; other hosts are a named seam' },
            },
            required: ['agent'],
        },
    },
    {
        name: 'cursor_move',
        description: 'Move the calling agent\'s cursor to a screen point and record the point on its stream. The cursor never moves by itself.',
        inputSchema: {
            type: 'object',
            properties: {
                agent: { type: 'string' },
                x: { type: 'number' },
                y: { type: 'number' },
                host: { type: 'string' },
            },
            required: ['agent', 'x', 'y'],
        },
    },
    {
        name: 'bubble_show',
        description: 'Show a message bubble above the calling agent\'s cursor on the surface. cua-driver 0.28.2 has no bubble call, so the surface carries the bubble, renders it above the cursor, and serves it to other civilians through bubble_read.',
        inputSchema: {
            type: 'object',
            properties: {
                agent: { type: 'string' },
                text: { type: 'string', description: 'bubble text, 1 to 240 characters' },
                ttl_seconds: { type: 'number', description: 'seconds before the bubble expires, default 20, range 1 to 300' },
                host: { type: 'string' },
            },
            required: ['agent', 'text'],
        },
    },
    {
        name: 'bubble_read',
        description: 'Read the active message bubbles on the surface, so another cursor can read what other civilians show. Names the reader in reader and records which bubbles that reader read.',
        inputSchema: {
            type: 'object',
            properties: {
                reader: { type: 'string', description: 'civilian name reading the bubbles; recorded on the bubble and on the reader stream' },
                from: { type: 'string', description: 'only bubbles from this agent' },
                include_expired: { type: 'boolean', description: 'include expired bubbles, default false' },
                host: { type: 'string' },
            },
            required: ['reader'],
        },
    },
    {
        name: 'surface_stop',
        description: 'Stop the surface cleanly. The caller must be a civilian. The surface replies first, then releases connected cursors, removes its pid file and writes a shutdown row with reason surface-stop and stopped_by.',
        inputSchema: {
            type: 'object',
            properties: {
                agent: { type: 'string', description: 'civilian name stopping the surface' },
                host: { type: 'string' },
            },
            required: ['agent'],
        },
    },
    {
        name: 'stream_read',
        description: 'Read the per-agent stream of a connected agent, or list the connected streams when agent is omitted. Every civilian can read every connected agent\'s stream.',
        inputSchema: {
            type: 'object',
            properties: {
                agent: { type: 'string', description: 'connected agent whose stream to read; omit to list connected streams' },
                since: { type: 'number', description: 'return events with seq greater than this' },
            },
        },
    },
    {
        name: 'turn_publish',
        description: 'Publish the calling agent\'s turn record over the surface instead of a bare local folder. Takes one desktop capture, builds the openlock.turn-record/1 shape, checks the capture SHA-256 against the record and writes the reader page.',
        inputSchema: {
            type: 'object',
            properties: {
                agent: { type: 'string' },
                turn: { type: 'string', description: 'turn id, default door- plus the first 12 hex of door_head, or turn- plus a UTC stamp' },
                x: { type: 'number', description: 'cursor x, default the agent\'s connected cursor point' },
                y: { type: 'number', description: 'cursor y, default the agent\'s connected cursor point' },
                door_head: { type: 'string', description: 'door commit head' },
                door_ticket: { type: 'string', description: 'door ticket; DEVKIT_TICKET when absent' },
                host: { type: 'string' },
            },
            required: ['agent'],
        },
    },
    {
        name: 'turn_read',
        description: 'Read back a published turn record and check the capture file against the record SHA-256 hash.',
        inputSchema: {
            type: 'object',
            properties: {
                turn: { type: 'string', description: 'turn id or latest, default latest' },
            },
        },
    },
];

function callTool(name, arg) {
    const a = arg && typeof arg === 'object' ? arg : {};
    switch (name) {
        case 'cursor_start': return toolCursorStart(a);
        case 'cursor_move': return toolCursorMove(a);
        case 'bubble_show': return toolBubbleShow(a);
        case 'bubble_read': return toolBubbleRead(a);
        case 'surface_stop': return toolSurfaceStop(a);
        case 'stream_read': return toolStreamRead(a);
        case 'turn_publish': return toolTurnPublish(a);
        case 'turn_read': return toolTurnRead(a);
        default: return refuse('tool-unknown', `the tools are: ${TOOL_DEFS.map((t) => t.name).join(', ')}`);
    }
}

function handleRequest(req) {
    lastActivity = Date.now();
    const id = req && Object.prototype.hasOwnProperty.call(req, 'id') ? req.id : null;
    if (!req || typeof req !== 'object' || req.stream !== true) {
        return {
            jsonrpc: '2.0',
            id,
            error: { code: -32000, message: 'non-streamed-format', data: { refusal: 'non-streamed-format', detail: 'this surface streams; a request without stream:true is refused' } },
        };
    }
    const method = req.method || '';
    const params = req.params && typeof req.params === 'object' ? req.params : {};
    try {
        if (method === 'initialize') {
            return {
                jsonrpc: '2.0',
                id,
                result: {
                    protocolVersion: params.protocolVersion || '2025-06-18',
                    capabilities: { tools: {} },
                    serverInfo: { name: 'skydive', version: '0.1.0' },
                    instructions: 'Skydive streamed cursor surface: one stream per connected agent. Bubbles are carried by the surface; cua-driver 0.28.2 has no bubble call.',
                },
            };
        }
        if (method === 'tools/list') {
            return { jsonrpc: '2.0', id, result: { tools: TOOL_DEFS } };
        }
        if (method === 'tools/call') {
            const name = params.name || '';
            const result = callTool(name, params.arguments || {});
            return {
                jsonrpc: '2.0',
                id,
                result: {
                    content: [{ type: 'text', text: JSON.stringify(result) }],
                    structuredContent: result,
                    isError: result.held === false,
                },
            };
        }
        return { jsonrpc: '2.0', id, error: { code: -32601, message: 'method-not-found', data: { method } } };
    } catch (e) {
        return { jsonrpc: '2.0', id, error: { code: -32603, message: 'surface-error', data: { detail: String(e && e.message || e) } } };
    }
}

fs.mkdirSync(AGENTS_DIR, { recursive: true });
fs.mkdirSync(TURNS_DIR, { recursive: true });
fs.mkdirSync(CAPTURES_DIR, { recursive: true });
bubbles = loadBubblesFromStream();
latestCapture = loadLatestCapture();
refreshScreen();
renderSurfacePage();

for (const [label, file] of [['cert', CERT], ['key', KEY], ['ca', CA], ['signing key', KEY_A], ['signing key', KEY_B]]) {
    if (!fs.existsSync(file)) {
        console.error(`skydive REFUSED ${label}-absent: ${file}`);
        process.exit(1);
    }
}

const sockets = new Set();
const server = tls.createServer({
    key: fs.readFileSync(KEY),
    cert: fs.readFileSync(CERT),
    ca: fs.readFileSync(CA),
    requestCert: true,
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
}, (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    // Require an authorized family client certificate. Node can complete a handshake for a
    // peer that sends no certificate, so check authorization here and close those peers.
    if (!socket.authorized) {
        log(`refused family-key-absent: ${socket.authorizationError || 'no authorized family certificate'}`);
        socket.destroy();
        return;
    }
    const peer = socket.getPeerCertificate();
    const who = peer && peer.subject ? peer.subject.CN : 'unknown';
    log(`peer connected ${socket.remoteAddress || ''} cert=${who}`);
    let pending = '';
    let sequence = 0;
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
        pending += chunk;
        let idx;
        while ((idx = pending.indexOf('\n')) >= 0) {
            const line = pending.slice(0, idx).trim();
            pending = pending.slice(idx + 1);
            if (!line) continue;
            sequence += 1;
            let req;
            try { req = JSON.parse(line); } catch {
                const body = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'frame-malformed', data: { refusal: 'frame-malformed', detail: 'the frame is not JSON' } } };
                try { socket.write(signedFrame(sequence, body) + '\n'); } catch {}
                continue;
            }
            const body = handleRequest(req);
            try { socket.write(signedFrame(sequence, body) + '\n'); } catch (e) { log(`write failed ${e.code || e.message}`); }
        }
    });
    socket.on('error', (e) => log(`peer error ${e.code || e.message}`));
});
server.on('tlsClientError', (err) => log(`refused family-key-absent: ${err.code || err.message}`));
server.on('error', (err) => { log(`server error ${err.code || err.message}`); process.exit(1); });

// Shared live page over TLS on its own port with the same family server certificate. It is
// read by any civilian on another host or phone that trusts the family CA; the MCP client
// certificate gate stays on the MCP port above. Page requests do not count as agent work.
const pageSockets = new Set();
const pageServer = https.createServer({
    key: fs.readFileSync(KEY),
    cert: fs.readFileSync(CERT),
    ca: fs.readFileSync(CA),
    requestCert: true,
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
}, (req, res) => {
    try {
        if (!req.socket.authorized) {
            res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end('family-key-absent\n');
            return;
        }
        const url = new URL(req.url || '/', `https://${req.headers.host || `${HOST}:${PAGE_PORT}`}`);
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('method-not-allowed\n');
            return;
        }
        if (url.pathname === '/' || url.pathname === '/skydive.html') {
            const html = renderSurfacePage();
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(req.method === 'HEAD' ? undefined : html);
            return;
        }
        if (url.pathname === '/state') {
            const body = JSON.stringify(buildPageState());
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(req.method === 'HEAD' ? undefined : body);
            return;
        }
        if (url.pathname === '/capture/latest') {
            let stat = null;
            if (latestCapture && latestCapture.file && fs.existsSync(latestCapture.file)) {
                try { stat = fs.statSync(latestCapture.file); } catch { stat = null; }
            }
            if (!stat) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
                res.end('capture-absent\n');
                return;
            }
            res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': stat.size, 'Cache-Control': 'no-store, max-age=0' });
            if (req.method === 'HEAD') res.end();
            else fs.createReadStream(latestCapture.file).pipe(res);
            return;
        }
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('not-found\n');
    } catch (e) {
        log(`page request failed: ${e.message}`);
        try { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('page-error\n'); } catch {}
    }
});
pageServer.on('secureConnection', (socket) => {
    if (!socket.authorized) {
        log(`page refused family-key-absent: ${socket.authorizationError || 'no authorized family certificate'}`);
        socket.destroy();
        return;
    }
    pageSockets.add(socket);
    socket.on('close', () => pageSockets.delete(socket));
});
pageServer.on('tlsClientError', (err) => log(`page tls refused: ${err.code || err.message}`));
pageServer.on('error', (err) => { log(`page server error ${err.code || err.message}`); process.exit(1); });
pageServer.listen(PAGE_PORT, HOST, () => log(`shared page on https://${HOST}:${PAGE_PORT}/ (tls; family CA; live state at /state; latest capture at /capture/latest)`));

// Clean shutdown: release any remaining cursor sessions, destroy open sockets, remove the
// pid file and record one shutdown row. The stream files stay untouched on disk.
function shutdown(reason, extra = {}) {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(timer);
    log(`shutting down: ${reason}`);
    for (const [agent, c] of [...connected.entries()]) {
        driverCall('set_agent_cursor_enabled', { session: agent, enabled: false });
        driverCall('end_session', { session: agent });
        connected.delete(agent);
        releaseSnapshot(agent, c, reason);
        appendEvent(agent, 'released', { reason, cursor: { x: c.x, y: c.y } });
    }
    try { renderSurfacePage(); } catch {}
    try {
        if (fs.existsSync(PID_FILE) && fs.readFileSync(PID_FILE, 'utf8').trim() === String(process.pid)) {
            fs.unlinkSync(PID_FILE);
        }
    } catch {}
    lifeRow('shutdown', {
        reason,
        ...extra,
        connected: [...connected.keys()],
        idle_stop_seconds: IDLE_STOP_SECONDS,
        quiet_stop_seconds: QUIET_STOP_SECONDS,
    });
    for (const s of sockets) { try { s.destroy(); } catch {} }
    for (const s of pageSockets) { try { s.destroy(); } catch {} }
    server.close();
    pageServer.close();
    // Do not hang on a lingering handle after the close request.
    setTimeout(() => process.exit(0), 1500).unref();
}

server.listen(PORT, HOST, () => {
    try { fs.writeFileSync(PID_FILE, String(process.pid), 'utf8'); } catch {}
    lifeRow('start', {
        host: HOST,
        port: PORT,
        page_port: PAGE_PORT,
        surface_host: SURFACE_HOST,
        restored_bubbles: bubbles.length,
        restored_capture: latestCapture ? latestCapture.turn : null,
        smooth_decay: SMOOTH_DECAY,
        quiet_stop_seconds: QUIET_STOP_SECONDS,
        idle_stop_seconds: IDLE_STOP_SECONDS,
    });
    log(`surface on ${HOST}:${PORT} (tls; family certificate required; signed frames; stream dir logs/stream; host ${SURFACE_HOST}; page ${PAGE_URL}; smooth decay ${SMOOTH_DECAY}; idle stop ${IDLE_STOP_SECONDS}s; quiet release ${QUIET_STOP_SECONDS}s; restored bubbles ${bubbles.length})`);
});

const timer = setInterval(() => {
    if (shuttingDown) return;
    const now = Date.now();
    let releasedAny = false;
    for (const [agent, c] of [...connected.entries()]) {
        if ((now - c.last_move_at) / 1000 >= QUIET_STOP_SECONDS) {
            driverCall('set_agent_cursor_enabled', { session: agent, enabled: false });
            driverCall('end_session', { session: agent });
            connected.delete(agent);
            releaseSnapshot(agent, c, `no agent move for ${QUIET_STOP_SECONDS}s`);
            appendEvent(agent, 'released', { reason: `no agent move for ${QUIET_STOP_SECONDS}s`, cursor: { x: c.x, y: c.y } });
            log(`released ${agent}: no agent move for ${QUIET_STOP_SECONDS}s`);
            releasedAny = true;
        }
    }
    const before = bubbles.length;
    bubbles = bubbles.filter((b) => Date.parse(b.expires_at) > now);
    pruneReleased(now);
    if (bubbles.length !== before || releasedAny || connected.size > 0 || releasedCursors.size > 0) {
        try { renderSurfacePage(); } catch (e) { log(`page render failed ${e.message}`); }
    }
    // No cursor is connected or working: stop the surface after the idle window.
    if (connected.size === 0 && (now - lastActivity) / 1000 >= IDLE_STOP_SECONDS) {
        shutdown('idle-no-agent-working');
    }
}, 1000);
timer.unref();

process.on('SIGTERM', () => shutdown('signal-sigterm'));
process.on('SIGINT', () => shutdown('signal-sigint'));
