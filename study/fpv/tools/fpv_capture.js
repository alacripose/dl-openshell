// Capture the openlock FPV witness in headless Edge over the DevTools protocol.
//
//   node study/fpv/tools/fpv_capture.js
//
// Writes study/fpv/mod/proof/before.png, after-centre.png, after-lowered.png and
// study/fpv/mod/proof/capture-receipt.json. The browser profile lives in a named scratch folder
// inside the project (study/fpv/mod/.scratch) and is removed when the capture ends.
const fs = require("fs");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const PROOF = path.join(ROOT, "study", "fpv", "mod", "proof");
const SCRATCH = path.join(ROOT, "study", "fpv", "mod", ".scratch");
const WITNESS = "/study/fpv/mod/witness/fpv_witness.html";
const STATES = [
    { state: "before", file: "before.png", hero: "archer" },
    { state: "after-centre", file: "after-centre.png", hero: "archer" },
    { state: "after-lowered", file: "after-lowered.png", hero: "archer" },
    { state: "after-centre", file: "after-wall.png", hero: "archer", wall: "0.72" }
];
const MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png"
};

function findBrowser(explicit) {
    const candidates = [
        explicit,
        process.env.OPENLOCK_CHROMIUM,
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
    ].filter(Boolean);
    for (const c of candidates) if (fs.existsSync(c)) return c;
    throw new Error("no Chromium binary found; pass --browser <path>");
}

function startServer() {
    const server = http.createServer((request, response) => {
        let pathname;
        try {
            pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
        } catch (error) {
            response.writeHead(400).end("bad url");
            return;
        }
        const file = path.resolve(ROOT, "." + pathname);
        if (!file.startsWith(ROOT + path.sep)) {
            response.writeHead(403).end("outside root");
            return;
        }
        fs.readFile(file, (error, body) => {
            if (error) {
                response.writeHead(404, { "content-type": "text/plain" }).end("not found: " + pathname);
                return;
            }
            response.writeHead(200, {
                "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
                "cache-control": "no-store"
            });
            response.end(body);
        });
    });
    return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port })));
}

async function launchBrowser(binary) {
    const port = 9400 + Math.floor(Math.random() * 300);
    const profile = path.join(SCRATCH, "edge-profile");
    fs.rmSync(profile, { recursive: true, force: true });
    fs.mkdirSync(profile, { recursive: true });
    const child = spawn(binary, [
        "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
        "--disable-extensions", "--disable-background-networking", "--hide-scrollbars", "--mute-audio",
        "--remote-debugging-port=" + port, "--user-data-dir=" + profile, "about:blank"
    ], { stdio: "ignore", windowsHide: true });
    const deadline = Date.now() + 20000;
    let version = null;
    while (Date.now() < deadline) {
        try {
            const r = await fetch(`http://127.0.0.1:${port}/json/version`);
            if (r.ok) { version = await r.json(); break; }
        } catch (error) { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 150));
    }
    if (!version) {
        child.kill();
        throw new Error("the browser did not expose a DevTools endpoint");
    }
    return { child, port, profile, version };
}

async function openPage(port) {
    let target = null;
    for (const method of ["PUT", "GET"]) {
        const r = await fetch(`http://127.0.0.1:${port}/json/new?url=about:blank`, { method });
        if (r.ok) { target = await r.json(); break; }
    }
    if (!target) throw new Error("could not open a browser target");
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
        socket.addEventListener("open", resolve, { once: true });
        socket.addEventListener("error", () => reject(new Error("DevTools socket failed")), { once: true });
    });
    let nextId = 0;
    const pending = new Map();
    const listeners = [];
    socket.addEventListener("message", (event) => {
        const message = JSON.parse(event.data);
        if (message.id && pending.has(message.id)) {
            const entry = pending.get(message.id);
            pending.delete(message.id);
            if (message.error) entry.reject(new Error(message.method + ": " + message.error.message));
            else entry.resolve(message.result);
            return;
        }
        for (const listener of listeners) listener(message);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
    });
    const on = (listener) => listeners.push(listener);
    const waitEvent = (method, timeout = 20000) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("timed out waiting for " + method)), timeout);
        const listener = (message) => {
            if (message.method !== method) return;
            clearTimeout(timer);
            listeners.splice(listeners.indexOf(listener), 1);
            resolve(message.params);
        };
        listeners.push(listener);
    });
    return { socket, send, on, waitEvent };
}

async function evaluate(page, expression) {
    const result = await page.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
        throw new Error("page exception: " + ((result.exceptionDetails.exception && result.exceptionDetails.exception.description) || result.exceptionDetails.text));
    }
    return result.result ? result.result.value : undefined;
}

async function main() {
    const argv = process.argv.slice(2);
    const explicit = argv.indexOf("--browser") >= 0 ? argv[argv.indexOf("--browser") + 1] : "";
    const binary = findBrowser(explicit);
    fs.mkdirSync(PROOF, { recursive: true });
    fs.mkdirSync(SCRATCH, { recursive: true });
    const { server, port: httpPort } = await startServer();
    const baseUrl = `http://127.0.0.1:${httpPort}`;
    let browser = null, page = null;
    const receipt = {
        schema: "openlock.fpv.capture/1",
        capturedAt: new Date().toISOString(),
        browser: "",
        binary,
        witnessPath: "study/fpv/mod/witness/fpv_witness.html",
        hero: "archer",
        shotPosition: "target 1.80 m tall at 4.0 m straight ahead on the lane",
        captures: [],
        errors: [],
        ok: false
    };
    try {
        browser = await launchBrowser(binary);
        receipt.browser = browser.version["User-Agent"] || browser.version.Browser;
        page = await openPage(browser.port);
        await page.send("Runtime.enable");
        await page.send("Page.enable");
        await page.send("Log.enable");
        page.on((message) => {
            if (message.method === "Runtime.exceptionThrown") {
                const d = message.params.exceptionDetails;
                receipt.errors.push("exception: " + ((d.exception && d.exception.description) || d.text));
            } else if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
                receipt.errors.push("console error: " + message.params.args.map((a) => a.value || a.description).join(" "));
            }
        });
        await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
        for (const entry of STATES) {
            const url = `${baseUrl}${WITNESS}?state=${entry.state}&hero=${entry.hero}` + (entry.wall ? `&wall=${entry.wall}` : "");
            const loaded = page.waitEvent("Page.loadEventFired", 30000);
            await page.send("Page.navigate", { url });
            await loaded;
            const deadline = Date.now() + 15000;
            let ready = "";
            while (Date.now() < deadline) {
                ready = await evaluate(page, "document.documentElement.dataset.fpvReady || ''");
                if (ready === "1") break;
                await new Promise((r) => setTimeout(r, 100));
            }
            if (ready !== "1") throw new Error("witness did not become ready for " + entry.state);
            await new Promise((r) => setTimeout(r, 120));
            const witness = await evaluate(page, "window.__FPV_WITNESS");
            const shot = await page.send("Page.captureScreenshot", { format: "png", fromSurface: true });
            const bytes = Buffer.from(shot.data, "base64");
            const file = path.join(PROOF, entry.file);
            fs.writeFileSync(file, bytes);
            receipt.captures.push({
                state: entry.state,
                file: "study/fpv/mod/proof/" + entry.file,
                bytes: bytes.length,
                sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
                witness
            });
            console.log(`${entry.state}${entry.wall ? " wall=" + entry.wall : ""}: ${bytes.length} bytes -> ${entry.file}; gunInCentre=${witness.gunInCentre} clearance=${witness.gunClearance.toFixed(3)} aimError=${witness.aimErrorDeg}` + (witness.wallActive ? ` wallClearance=${witness.wallClearance.toFixed(3)} muzzleDepth=${witness.muzzleDepth.toFixed(3)}` : ""));
        }
        const wallCap = receipt.captures.find((c) => c.witness.wallActive === true);
        receipt.ok = receipt.errors.length === 0 && receipt.captures.length === STATES.length
            && receipt.captures[0].witness.gunInCentre === true
            && receipt.captures[1].witness.gunInCentre === false && receipt.captures[2].witness.gunInCentre === false
            && !!wallCap && wallCap.witness.gunInCentre === false && wallCap.witness.aimErrorDeg < 1e-6
            && wallCap.witness.wallClearance >= wallCap.witness.wallMargin - 1e-9
            && receipt.captures.every((c) => c.witness.rulerClear === true && c.witness.aimErrorDeg < 1e-6);
    } finally {
        try { if (page && page.socket) page.socket.close(); } catch (error) { /* closed */ }
        try { if (browser && browser.child) browser.child.kill(); } catch (error) { /* gone */ }
        server.close();
        await new Promise((r) => setTimeout(r, 300));
        try { fs.rmSync(path.join(SCRATCH, "edge-profile"), { recursive: true, force: true }); } catch (error) { /* locked */ }
        try { if (fs.existsSync(SCRATCH) && fs.readdirSync(SCRATCH).length === 0) fs.rmdirSync(SCRATCH); } catch (error) { /* locked */ }
    }
    receipt.captions = receipt.captures.map((c) => c.witness.caption);
    fs.writeFileSync(path.join(PROOF, "capture-receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
    console.log("RESULT: " + (receipt.ok ? "capture held" : "capture refused"));
    if (receipt.errors.length) console.log("errors: " + receipt.errors.join(" | "));
    return receipt.ok ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((error) => {
    console.error("fpv capture failed: " + (error && error.stack ? error.stack : error));
    process.exit(2);
});
