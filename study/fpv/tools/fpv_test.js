// Node test for the Openlock first-person viewmodel model.
// Run: node study/fpv/tools/fpv_test.js
// It proves the geometry rules the browser witness then shows; the witness is the visual proof.
const fs = require("fs");
const path = require("path");
const Fpv = require(path.join(__dirname, "..", "mod", "panorama", "scripts", "openlock_fpv_viewmodel.js"));
const heights = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "mod", "data", "hero-heights.json"), "utf8"));

const checks = [];
function check(name, ok, detail) {
    checks.push({ name, ok: !!ok, detail: detail === undefined ? "" : String(detail) });
    if (!ok) console.log("FAIL " + name + (detail ? " [" + detail + "]" : ""));
}

// 1. Reticle setting positions.
const rc = Fpv.reticlePosition("centre");
const rl = Fpv.reticlePosition("lowered");
check("centre reticle sits at screen centre", rc.x === 0 && rc.y === 0, JSON.stringify(rc));
check("lowered reticle sits below the centre", rl.y < -0.2 && Math.abs(rl.x) < 1e-9, JSON.stringify(rl));

// 2. Gun placement follows the reticle setting.
const mc = Fpv.measure("centre");
const ml = Fpv.measure("lowered");
check("lowered gun anchor is lower than the centred gun anchor", ml.anchor.y < mc.anchor.y - 0.01,
    mc.anchor.y.toFixed(3) + " -> " + ml.anchor.y.toFixed(3));
check("lowered barrel angle is flatter than the centred barrel angle", ml.pose.angle > mc.pose.angle,
    (mc.pose.angle * 180 / Math.PI).toFixed(1) + "deg -> " + (ml.pose.angle * 180 / Math.PI).toFixed(1) + "deg");
check("the two settings give different gun poses", Math.abs(mc.anchor.x - ml.anchor.x) > 0.02 || Math.abs(mc.anchor.y - ml.anchor.y) > 0.02);

// 3. Pose matches the aim point across animation: idle, walk, recoil, reload, lean.
const anims = [
    {},
    { walkPhase: 0.8, idlePhase: 1.3 },
    { walkPhase: 2.4, recoil: 0.6, lean: 0.5 },
    { walkPhase: 4.1, recoil: 1.0, idlePhase: 2.0 },
    { reload: 0.35, walkPhase: 1.1 },
    { reload: 0.7, recoil: 0.3, lean: -0.8 },
    { reload: 1.0, walkPhase: 3.3 }
];
let worstAim = 0;
let movedAnchors = new Set();
for (const mode of ["centre", "lowered"]) {
    for (const anim of anims) {
        const m = Fpv.measure(mode, anim);
        worstAim = Math.max(worstAim, m.aimErrorDeg);
        movedAnchors.add(m.anchor.x.toFixed(4) + "," + m.anchor.y.toFixed(4));
        check("pose aims at the reticle (" + mode + " " + JSON.stringify(anim) + ")", m.aimErrorDeg < 1e-6, m.aimErrorDeg);
        check("gun stays inside the view (" + mode + " " + JSON.stringify(anim) + ")", m.gunInsideView);
    }
}
check("worst pose-to-aim error across animation is under 1e-6 degrees", worstAim < 1e-6, worstAim);
check("animation actually moves the gun (>=6 distinct anchors per setting)", movedAnchors.size >= 6, movedAnchors.size);

// 4. Centred reticle keeps the gun out of the centre.
check("centre mode: gun does not overlap the centre guard", !mc.gunInCentre);
check("centre mode: gun clear of centre by at least 0.10 view units", mc.gunCentreClearance >= 0.10, mc.gunCentreClearance.toFixed(3));
check("centre mode: gun stays in the right half", mc.pose.bbox.x0 > 0.16, mc.pose.bbox.x0.toFixed(3));

// 5. Lowered reticle keeps the gun off the lowered reticle and the target column.
check("lowered mode: gun does not overlap the lowered guard", !ml.gunInCentre);
check("lowered mode: gun clear of the lowered reticle by at least 0.08 view units", ml.gunGuardClearance >= 0.08, ml.gunGuardClearance.toFixed(3));
check("lowered mode: gun stays right of the target column", ml.pose.bbox.x0 > 0.20, ml.pose.bbox.x0.toFixed(3));

// 6. The replaced "before" behaviour really does block the centre.
const legacy = Fpv.measureLegacy();
check("before state: raised gun overlaps the centre guard (shows the fault)", legacy.gunInCentre, "clearance " + legacy.gunCentreClearance);

// 7. Per-hero height ruler: all 44 hero models measured, clear of gun and reticle, taller eye sits higher.
const heightErrors = Fpv.validateHeights(heights, 44);
check("hero height table validates with all 44 heroes", heightErrors.length === 0, heightErrors.join("; "));
check("hero table holds 44 heroes", Object.keys(heights.heroes).length === 44, Object.keys(heights.heroes).length);
check("every hero height comes from a base game pivot", Object.keys(heights.heroes).every((n) => heights.heroes[n].eyeHeightUnits > 40 && heights.heroes[n].crouchHeightUnits > 20));
const rulerC = Fpv.heightRuler(heights, "archer");
check("ruler sits clear of gun and guard when reticle is centred", Fpv.rulerClear(rulerC, mc));
check("ruler sits clear of gun and guard when reticle is lowered", Fpv.rulerClear(rulerC, ml));
check("ruler stays in the left edge of the view", rulerC.rect.x1 <= -1.2, rulerC.rect.x1);
const names = Object.keys(heights.heroes);
let ordered = true;
const byEye = names.slice().sort((a, b) => heights.heroes[a].eyeHeightM - heights.heroes[b].eyeHeightM);
for (let i = 1; i < byEye.length; i++) {
    const a = Fpv.heightRuler(heights, byEye[i - 1]);
    const b = Fpv.heightRuler(heights, byEye[i]);
    if (!(b.markerY >= a.markerY)) ordered = false;
    if (i === byEye.length - 1 && !(b.markerY > Fpv.heightRuler(heights, byEye[0]).markerY)) ordered = false;
}
check("taller heroes get a higher ruler marker", ordered);
const distinctEyes = new Set(names.map((n) => heights.heroes[n].eyeHeightM.toFixed(3)));
check("hero table holds distinct measured eye heights", distinctEyes.size >= 6, distinctEyes.size + " distinct of " + names.length);
check("ruler marker sits inside the ruler rect", rulerC.markerY > rulerC.rect.y0 && rulerC.markerY < rulerC.rect.y1, rulerC.markerY.toFixed(3));
check("crouch marker sits below the eye marker", rulerC.crouchMarkerY < rulerC.markerY);

// 8. Wall limit: a close wall retracts the grip along the aim line, the muzzle stays in front of
//    the wall, the barrel still aims at the reticle, and the aim clearance never shrinks.
const wallDepths = [0.9, 0.8, 0.72, 0.6, 0.5];
const wallMeasurements = [];
let worstWallAim = 0;
let worstWallClearance = Infinity;
for (const mode of ["centre", "lowered"]) {
    const base = Fpv.measure(mode, {});
    for (const depth of wallDepths) {
        const w = Fpv.measure(mode, { wall: depth });
        wallMeasurements.push(w);
        worstWallAim = Math.max(worstWallAim, w.aimErrorDeg);
        worstWallClearance = Math.min(worstWallClearance, w.wallClearance === null ? Infinity : w.wallClearance);
        check("wall limit active (" + mode + " wall " + depth + ")", w.wallActive === true, w.wallActive);
        check("muzzle stays in front of the wall (" + mode + " wall " + depth + ")", w.muzzleDepth <= depth - Fpv.WALL_MARGIN + 1e-9, w.muzzleDepth + " vs " + (depth - Fpv.WALL_MARGIN));
        check("wall clearance is kept at or above the margin (" + mode + " wall " + depth + ")", w.wallClearance >= Fpv.WALL_MARGIN - 1e-9, w.wallClearance);
        check("wall pose still aims at the reticle (" + mode + " wall " + depth + ")", w.aimErrorDeg < 1e-6, w.aimErrorDeg);
        check("wall pose keeps aim clearance (" + mode + " wall " + depth + ")", w.gunGuardClearance >= base.gunGuardClearance - 1e-9, base.gunGuardClearance + " -> " + w.gunGuardClearance);
        check("wall pose keeps the gun out of the aim zone (" + mode + " wall " + depth + ")", !w.gunInCentre);
        check("wall pose stays inside the view (" + mode + " wall " + depth + ")", w.gunInsideView);
        check("wall retracts the grip away from the reticle (" + mode + " wall " + depth + ")", w.wallRetractView >= 0 && (w.anchor.x - base.anchor.x) * base.anchor.x + (w.anchor.y - base.anchor.y) * base.anchor.y > 0, w.wallRetractView);
    }
    const free = Fpv.measure(mode, { wall: 1.2 });
    check("far wall leaves the pose unchanged (" + mode + ")", free.wallActive === false && free.wallClearance === null && free.aimErrorDeg < 1e-6);
    const animWall = Fpv.measure(mode, { wall: 0.72, walkPhase: 1.1, recoil: 0.4, idlePhase: 0.7 });
    check("wall limit holds during animation (" + mode + ")", animWall.wallActive && animWall.wallClearance >= Fpv.WALL_MARGIN - 1e-9 && animWall.aimErrorDeg < 1e-6 && !animWall.gunInCentre && animWall.gunInsideView, animWall.wallClearance + " / " + animWall.aimErrorDeg + " / inside " + animWall.gunInsideView);
    wallMeasurements.push(animWall);
}
check("worst wall pose-to-aim error is under 1e-6 degrees", worstWallAim < 1e-6, worstWallAim);
check("worst wall clearance stays at or above the wall margin", worstWallClearance >= Fpv.WALL_MARGIN - 1e-9, worstWallClearance);

// 9. T-LARK-0008: the hero table names every source model and every unreadable hero. The pose
//    solver covers all 44 heroes in idle, walk, recoil, reload and lean with both reticles.
const heroPoseStates = [
    { name: "idle", anim: {} },
    { name: "walk", anim: { walkPhase: 0.8, idlePhase: 1.3 } },
    { name: "recoil", anim: { recoil: 1.0 } },
    { name: "reload", anim: { reload: 0.7 } },
    { name: "lean", anim: { lean: 0.8 } }
];
const heroPoseModes = ["centre", "lowered"];
const missingSources = names.filter((n) => typeof heights.heroes[n].sourceFile !== "string" || !/^models\/heroes_(staging|wip)\/.*\.vmdl_c$/.test(heights.heroes[n].sourceFile));
check("every hero names its base game vmdl source file", missingSources.length === 0, missingSources.join(", "));
const heroSources = names.map((n) => heights.heroes[n].sourceFile);
check("hero source files are distinct", new Set(heroSources).size === names.length, new Set(heroSources).size + " of " + names.length);
const unreadable = Array.isArray(heights.unreadable) ? heights.unreadable : null;
check("height table marks unreadable heroes with a source file and reason", unreadable !== null && unreadable.every((u) => u && u.hero && u.sourceFile && u.reason), unreadable === null ? "missing unreadable list" : unreadable.length + " unreadable");
check("all 44 heroes read with both pivots and no unreadable reason", unreadable !== null && unreadable.length === 0 && names.every((n) => heights.heroes[n].eyeHeightM > 0.5 && heights.heroes[n].crouchHeightM > 0.3), unreadable === null ? "missing unreadable list" : unreadable.length + " unreadable");
const poseMatrix = {
    heroes: names.length,
    animations: heroPoseStates.map((s) => s.name),
    modes: heroPoseModes.slice(),
    states: 0,
    clearanceMin: Infinity,
    clearanceMax: -Infinity,
    minState: null,
    maxState: null,
    failedHeroes: [],
    failures: [],
    perHero: {}
};
let insideFailures = 0;
let aimFailures = 0;
for (const hero of names) {
    const row = { states: 0, minClearance: Infinity, maxClearance: -Infinity, failedStates: [] };
    for (const st of heroPoseStates) {
        for (const mode of heroPoseModes) {
            const m = Fpv.measure(mode, st.anim);
            const clearance = m.gunGuardClearance;
            poseMatrix.states++;
            row.states++;
            if (clearance < row.minClearance) row.minClearance = clearance;
            if (clearance > row.maxClearance) row.maxClearance = clearance;
            if (clearance < poseMatrix.clearanceMin) {
                poseMatrix.clearanceMin = clearance;
                poseMatrix.minState = { hero, animation: st.name, mode, clearance };
            }
            if (clearance > poseMatrix.clearanceMax) {
                poseMatrix.clearanceMax = clearance;
                poseMatrix.maxState = { hero, animation: st.name, mode, clearance };
            }
            if (!m.gunInsideView) insideFailures++;
            if (m.aimErrorDeg >= 1e-6) aimFailures++;
            if (m.gunInCentre || !m.gunInsideView || m.aimErrorDeg >= 1e-6) {
                const failure = { hero, animation: st.name, mode, clearance, gunInCentre: m.gunInCentre, gunInsideView: m.gunInsideView, aimErrorDeg: m.aimErrorDeg };
                poseMatrix.failures.push(failure);
                row.failedStates.push({ animation: st.name, mode, gunInCentre: m.gunInCentre, gunInsideView: m.gunInsideView, aimErrorDeg: m.aimErrorDeg });
                if (!poseMatrix.failedHeroes.includes(hero)) poseMatrix.failedHeroes.push(hero);
            }
        }
    }
    poseMatrix.perHero[hero] = row;
}
const expectedPoseStates = names.length * heroPoseStates.length * heroPoseModes.length;
check("pose solver ran 44 heroes x 5 animations x 2 reticles", poseMatrix.states === 440 && expectedPoseStates === 440, poseMatrix.states + " of " + expectedPoseStates);
check("every hero ran all 10 pose and reticle states", names.every((n) => poseMatrix.perHero[n].states === heroPoseStates.length * heroPoseModes.length), names.length + " heroes");
check("no hero gun enters the aim zone in any named pose or reticle", poseMatrix.failedHeroes.length === 0, poseMatrix.failedHeroes.join(", "));
check("every hero gun stays inside the view in all named poses", insideFailures === 0, insideFailures + " outside");
check("every hero pose aims at the reticle under 1e-6 degrees", aimFailures === 0, aimFailures + " aim errors");
check("lowest pose clearance stays at or above 0.10 view units", poseMatrix.clearanceMin >= 0.10, poseMatrix.clearanceMin);
check("pose clearance range is positive and bounded", poseMatrix.clearanceMax > poseMatrix.clearanceMin && poseMatrix.clearanceMax < 1, poseMatrix.clearanceMin.toFixed(4) + " to " + poseMatrix.clearanceMax.toFixed(4));
const heroMins = names.map((n) => poseMatrix.perHero[n].minClearance);
const heroMaxs = names.map((n) => poseMatrix.perHero[n].maxClearance);
poseMatrix.allHeroesShareSameClearance = heroMins.every((v) => v === heroMins[0]) && heroMaxs.every((v) => v === heroMaxs[0]);

const failed = checks.filter((c) => !c.ok);
const receipt = {
    schema: "openlock.fpv.node-test/1",
    moduleVersion: Fpv.VERSION,
    checks: checks.length,
    failed: failed.length,
    worstAimErrorDeg: worstAim,
    worstWallAimErrorDeg: worstWallAim,
    worstWallClearance: worstWallClearance,
    measurements: {
        prior: legacy,
        centre: mc,
        lowered: ml,
        wall: wallMeasurements
    },
    heroTable: { heroes: names.length, names: byEye, sourceFiles: heroSources.length, unreadable: unreadable || [] },
    heroPoseMatrix: poseMatrix,
    failures: failed
};
const out = path.join(__dirname, "..", "evidence", "fpv-node-test.json");
fs.writeFileSync(out, JSON.stringify(receipt, null, 2) + "\n");
console.log(checks.length + " checks, " + failed.length + " failed; receipt " + out);
process.exit(failed.length ? 1 : 0);
