// Openlock first-person viewmodel model (ours: written from the Halo/Destiny reticle study and the
// public behaviour of GameBanana 762993; no file or asset from that mod is copied here).
//
// View space: x is right, y is up, the screen centre is (0, 0), the 16:10 half-height is 1.0 and
// the half-width is 1.6. The reticle IS the aim point. The weapon pose (anchor, rotation, muzzle)
// is solved from the anchor to that aim point on every tick, so animation can move the gun without
// ever pulling the barrel off the reticle. When the reticle is centred the anchor sits low and to
// the right so the gun stays out of the centre; when the reticle is lowered the anchor and the
// barrel angle follow it down. The height ruler lives on the far left, away from both.
//
// ES5 only: this file is loaded by Panorama in the game, by the browser witness and by Node.
(function (root) {
    "use strict";

    var VERSION = "1.1.0";
    var HALF_WIDTH = 1.6;
    var HALF_HEIGHT = 1.0;
    var GUN_LENGTH = 0.46;

    // Reticle position per setting, in view space.
    var RETICLE = {
        centre: { x: 0.0, y: 0.0 },
        lowered: { x: 0.0, y: -0.36 }
    };

    // Where the gun hand sits (grip) per setting. Centred reticle: low and right, so the gun is
    // clear of the centre. Lowered reticle: slightly further right and lower, so the barrel drops
    // to the lowered aim point while the target column stays open.
    var ANCHOR = {
        centre: { x: 0.72, y: -0.56 },
        lowered: { x: 0.80, y: -0.60 }
    };

    // Protected rectangle around the aim point: the target's head and the reticle must stay clear.
    var GUARD_HALF = {
        centre: { hw: 0.16, hh: 0.15 },
        lowered: { hw: 0.17, hh: 0.15 }
    };

    // Gun body in local coordinates: +x points along the barrel from the grip, y is up.
    var GUN_POLYGON = [
        { x: -0.32, y: -0.16 },
        { x: 0.12, y: -0.16 },
        { x: 0.12, y: -0.07 },
        { x: GUN_LENGTH, y: -0.045 },
        { x: GUN_LENGTH, y: 0.045 },
        { x: 0.12, y: 0.10 },
        { x: -0.32, y: 0.10 }
    ];

    // Wall limit: the gun sits on a view plane one depth unit in front of the camera. When a wall
    // is closer than that plane plus the clearance margin, the solver retracts the grip along the
    // aim line (away from the reticle) until the muzzle stays wallMargin in front of the wall, then
    // re-aims the barrel at the same reticle point. Aim clearance can only grow when it retracts.
    var WALL_GUN_DEPTH = 1.0;
    var WALL_MARGIN = 0.08;
    var WALL_VIEW_PER_DEPTH = 0.40;
    var WALL_MAX_RETRACT_DEPTH = 0.58;

    // The old behaviour this mod replaces: a centred reticle with a gun raised to screen centre.
    var LEGACY_ANCHOR = { x: 0.30, y: -0.22 };

    function reticleModes() {
        return ["centre", "lowered"];
    }

    function normaliseMode(mode) {
        return mode === "lowered" ? "lowered" : "centre";
    }

    function reticlePosition(mode) {
        var m = normaliseMode(mode);
        return { x: RETICLE[m].x, y: RETICLE[m].y };
    }

    function guardRect(mode) {
        var m = normaliseMode(mode);
        var r = RETICLE[m];
        var half = GUARD_HALF[m];
        return {
            x0: r.x - half.hw,
            x1: r.x + half.hw,
            y0: r.y - half.hh,
            y1: r.y + half.hh
        };
    }

    // Animation offsets: idle sway, walk bob, recoil kick, reload dip and look lean. They move the
    // grip only; the aim solve below re-points the barrel at the reticle afterwards.
    function animationOffset(animation) {
        var a = animation || {};
        var walk = a.walkPhase || 0;
        var recoil = a.recoil || 0;
        var reload = a.reload || 0;
        var lean = a.lean || 0;
        var idle = a.idlePhase || 0;
        return {
            dx: 0.020 * Math.sin(walk) + 0.006 * Math.sin(idle) + 0.015 * lean - 0.045 * recoil + 0.030 * reload,
            dy: 0.016 * Math.sin(2 * walk) + 0.004 * Math.cos(idle) - 0.012 * Math.abs(lean) - 0.020 * recoil - 0.100 * reload,
            roll: 0.05 * Math.sin(walk) - 0.18 * reload * (0.5 + 0.5 * Math.sin(reload * Math.PI))
        };
    }

    function rotate(p, cos, sin) {
        return { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos };
    }

    function gunPolygon(anchor, angle) {
        var cos = Math.cos(angle);
        var sin = Math.sin(angle);
        var out = [];
        for (var i = 0; i < GUN_POLYGON.length; i++) {
            var r = rotate(GUN_POLYGON[i], cos, sin);
            out.push({ x: anchor.x + r.x, y: anchor.y + r.y });
        }
        return out;
    }

    function aabb(points) {
        var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (var i = 0; i < points.length; i++) {
            x0 = Math.min(x0, points[i].x);
            y0 = Math.min(y0, points[i].y);
            x1 = Math.max(x1, points[i].x);
            y1 = Math.max(y1, points[i].y);
        }
        return { x0: x0, y0: y0, x1: x1, y1: y1 };
    }

    // Solve the weapon pose: the grip sits at the setting's anchor plus the animation offset and
    // the barrel rotates so the muzzle lies exactly on the line from the grip to the aim point.
    // A wall closer than the gun plane retracts the grip along that same line; the aim solve then
    // runs again, so the barrel still points at the reticle and the aim clearance is kept.
    function solvePose(mode, animation) {
        var m = normaliseMode(mode);
        var aim = reticlePosition(m);
        var off = animationOffset(animation);
        var anchor = { x: ANCHOR[m].x + off.dx, y: ANCHOR[m].y + off.dy };
        var a = animation || {};
        var wallActive = typeof a.wall === "number" && a.wall < WALL_GUN_DEPTH + WALL_MARGIN;
        var retractDepth = 0;
        if (wallActive) {
            retractDepth = Math.min(WALL_MAX_RETRACT_DEPTH, WALL_GUN_DEPTH + WALL_MARGIN - a.wall);
            var awayX = anchor.x - aim.x;
            var awayY = anchor.y - aim.y;
            var awayLen = Math.sqrt(awayX * awayX + awayY * awayY);
            var retractView = WALL_VIEW_PER_DEPTH * retractDepth;
            anchor = { x: anchor.x + retractView * awayX / awayLen, y: anchor.y + retractView * awayY / awayLen };
        }
        var dx = aim.x - anchor.x;
        var dy = aim.y - anchor.y;
        var len = Math.sqrt(dx * dx + dy * dy);
        var ux = dx / len;
        var uy = dy / len;
        var angle = Math.atan2(uy, ux);
        var cos = Math.cos(angle);
        var sin = Math.sin(angle);
        var muzzle = { x: anchor.x + GUN_LENGTH * cos, y: anchor.y + GUN_LENGTH * sin };
        var poly = gunPolygon(anchor, angle);
        var muzzleDepth = WALL_GUN_DEPTH - retractDepth;
        return {
            mode: m,
            aimPoint: aim,
            anchor: anchor,
            angle: angle,
            roll: off.roll,
            muzzle: muzzle,
            polygon: poly,
            bbox: aabb(poly),
            direction: { x: ux, y: uy },
            wallActive: wallActive,
            wall: wallActive ? a.wall : null,
            wallMargin: WALL_MARGIN,
            wallRetractDepth: retractDepth,
            wallRetractView: WALL_VIEW_PER_DEPTH * retractDepth,
            muzzleDepth: muzzleDepth,
            wallClearance: wallActive ? a.wall - muzzleDepth : null
        };
    }

    // The replaced behaviour (shown in the "before" witness): centred reticle, gun raised to the
    // centre and aimed at the centre, so the barrel and muzzle cover the target's head zone.
    function solveLegacyPose() {
        var aim = RETICLE.centre;
        var anchor = { x: LEGACY_ANCHOR.x, y: LEGACY_ANCHOR.y };
        var dx = aim.x - anchor.x;
        var dy = aim.y - anchor.y;
        var len = Math.sqrt(dx * dx + dy * dy);
        var angle = Math.atan2(dy / len, dx / len);
        var muzzle = { x: anchor.x + GUN_LENGTH * Math.cos(angle), y: anchor.y + GUN_LENGTH * Math.sin(angle) };
        var poly = gunPolygon(anchor, angle);
        return {
            mode: "centre",
            legacy: true,
            aimPoint: aim,
            anchor: anchor,
            angle: angle,
            roll: 0,
            muzzle: muzzle,
            polygon: poly,
            bbox: aabb(poly),
            direction: { x: dx / len, y: dy / len }
        };
    }

    // --- geometry checks ----------------------------------------------------------------

    function axesOf(poly) {
        var axes = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
        for (var i = 0; i < poly.length; i++) {
            var a = poly[i];
            var b = poly[(i + 1) % poly.length];
            var ex = b.x - a.x;
            var ey = b.y - a.y;
            var l = Math.sqrt(ex * ex + ey * ey) || 1;
            axes.push({ x: -ey / l, y: ex / l });
        }
        return axes;
    }

    function projectPoly(poly, axis) {
        var lo = Infinity, hi = -Infinity;
        for (var i = 0; i < poly.length; i++) {
            var d = poly[i].x * axis.x + poly[i].y * axis.y;
            lo = Math.min(lo, d);
            hi = Math.max(hi, d);
        }
        return { lo: lo, hi: hi };
    }

    function projectRect(rect, axis) {
        var xs = [rect.x0, rect.x1];
        var ys = [rect.y0, rect.y1];
        var lo = Infinity, hi = -Infinity;
        for (var i = 0; i < 2; i++) {
            for (var j = 0; j < 2; j++) {
                var d = xs[i] * axis.x + ys[j] * axis.y;
                lo = Math.min(lo, d);
                hi = Math.max(hi, d);
            }
        }
        return { lo: lo, hi: hi };
    }

    function polygonIntersectsRect(poly, rect) {
        var corners = [
            { x: rect.x0, y: rect.y0 }, { x: rect.x1, y: rect.y0 },
            { x: rect.x1, y: rect.y1 }, { x: rect.x0, y: rect.y1 }
        ];
        var axes = axesOf(poly);
        for (var i = 0; i < axes.length; i++) {
            var a = projectPoly(poly, axes[i]);
            var b = projectRect(rect, axes[i]);
            if (a.hi < b.lo || b.hi < a.lo) return false;
        }
        // rect axes are the first two axes; keep the loop honest if the polygon changes.
        return true;
    }

    function rectsOverlap(a, b) {
        return !(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0);
    }

    // Distance from a point to a rectangle (0 inside).
    function pointRectDistance(p, rect) {
        var dx = Math.max(rect.x0 - p.x, 0, p.x - rect.x1);
        var dy = Math.max(rect.y0 - p.y, 0, p.y - rect.y1);
        return Math.sqrt(dx * dx + dy * dy);
    }

    // Clearance of a polygon to a rectangle: 0 when they touch or overlap, otherwise the smallest
    // vertex distance (the gun body is convex enough that the nearest point is at the muzzle or a
    // barrel corner, so this is conservative by at most the barrel half-thickness).
    function clearance(poly, rect) {
        var best = Infinity;
        if (polygonIntersectsRect(poly, rect)) return 0;
        for (var i = 0; i < poly.length; i++) best = Math.min(best, pointRectDistance(poly[i], rect));
        return best;
    }

    // Angle between the barrel axis and the line from the grip to the aim point. Measuring from the
    // grip keeps it defined even when a gun is placed so close that the muzzle passes the aim point.
    function aimErrorDegrees(pose) {
        var tx = pose.aimPoint.x - pose.anchor.x;
        var ty = pose.aimPoint.y - pose.anchor.y;
        var tl = Math.sqrt(tx * tx + ty * ty);
        if (tl === 0) return 0;
        var bx = Math.cos(pose.angle);
        var by = Math.sin(pose.angle);
        var dot = (bx * tx + by * ty) / tl;
        // atan2 of the cross and dot products stays accurate near zero, where acos loses precision.
        var cross = bx * ty - by * tx;
        return Math.abs(Math.atan2(cross, dot)) * 180 / Math.PI;
    }

    function insideView(poly) {
        var b = aabb(poly);
        return b.x0 >= -HALF_WIDTH && b.x1 <= HALF_WIDTH && b.y0 >= -HALF_HEIGHT && b.y1 <= HALF_HEIGHT;
    }

    // Full measurement for one state. Used by the Node test and by the witness readout.
    function measure(mode, animation) {
        var m = normaliseMode(mode);
        var pose = solvePose(m, animation);
        var guard = guardRect(m);
        var gunGuard = clearance(pose.polygon, guard);
        var overlaps = polygonIntersectsRect(pose.polygon, guard);
        var clearanceValue = overlaps ? 0 : gunGuard;
        var centre = { x0: -0.16, x1: 0.16, y0: -0.16, y1: 0.16 };
        return {
            mode: m,
            reticle: reticlePosition(m),
            guard: guard,
            pose: pose,
            aimErrorDeg: aimErrorDegrees(pose),
            gunCentreClearance: clearance(pose.polygon, centre),
            gunGuardClearance: clearanceValue,
            gunInCentre: overlaps,
            gunInsideView: insideView(pose.polygon),
            centreLaneOccupied: pose.bbox.x0 < 0.16,
            muzzle: pose.muzzle,
            anchor: pose.anchor,
            wallActive: pose.wallActive,
            wall: pose.wall,
            wallMargin: pose.wallMargin,
            wallRetractDepth: pose.wallRetractDepth,
            wallRetractView: pose.wallRetractView,
            muzzleDepth: pose.muzzleDepth,
            wallClearance: pose.wallClearance
        };
    }

    function measureLegacy() {
        var pose = solveLegacyPose();
        var centre = { x0: -0.16, x1: 0.16, y0: -0.16, y1: 0.16 };
        return {
            mode: "centre",
            legacy: true,
            reticle: reticlePosition("centre"),
            guard: centre,
            pose: pose,
            aimErrorDeg: aimErrorDegrees(pose),
            gunCentreClearance: clearance(pose.polygon, centre),
            gunInCentre: polygonIntersectsRect(pose.polygon, centre),
            gunInsideView: insideView(pose.polygon),
            centreLaneOccupied: pose.bbox.x0 < 0.16,
            muzzle: pose.muzzle,
            anchor: pose.anchor
        };
    }

    // --- per-hero height ruler ----------------------------------------------------------

    var UNITS_TO_METRES = 0.01905; // Source 2 unit: 0.75 inch.
    var RULER = { x0: -1.52, x1: -1.28, y0: -0.86, y1: 0.86 };
    var RULER_GROUND_Y = -0.82;
    var RULER_METRES_TO_VIEW = 0.85;

    function unitsToMetres(units) {
        return units * UNITS_TO_METRES;
    }

    function heroHeightRecord(data, heroId) {
        var key = String(heroId || "").toLowerCase();
        var heroes = (data && data.heroes) || {};
        if (heroes[key]) return heroes[key];
        var keys = Object.keys(heroes);
        for (var i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === key) return heroes[keys[i]];
        }
        return (data && data.default) || { display: String(heroId || "Hero"), eyeHeightM: 1.54, crouchHeightM: 1.02 };
    }

    function heightRuler(data, heroId) {
        var rec = heroHeightRecord(data, heroId);
        var eyeM = rec.eyeHeightM;
        var crouchM = rec.crouchHeightM;
        var clamp = function (m) { return Math.max(0.6, Math.min(2.0, m)); };
        return {
            hero: heroId,
            display: rec.display,
            eyeHeightM: eyeM,
            crouchHeightM: crouchM,
            rect: { x0: RULER.x0, x1: RULER.x1, y0: RULER.y0, y1: RULER.y1 },
            markerY: RULER_GROUND_Y + clamp(eyeM) * RULER_METRES_TO_VIEW,
            crouchMarkerY: RULER_GROUND_Y + clamp(crouchM) * RULER_METRES_TO_VIEW,
            groundY: RULER_GROUND_Y,
            metresToView: RULER_METRES_TO_VIEW,
            // The horizon sits at eye level for a first-person camera at eye height.
            horizonY: 0.0
        };
    }

    // Does the ruler stay clear of the gun and the protected zones in a measured state?
    function rulerClear(ruler, m) {
        return !rectsOverlap(ruler.rect, m.guard) && !rectsOverlap(ruler.rect, m.pose.bbox)
            && ruler.rect.x1 <= -1.2;
    }

    // Validate a hero table: every hero needs numeric positive eye and crouch heights, crouch below
    // eye, and the table must contain at least minHeroes entries.
    function validateHeights(data, minHeroes) {
        var errors = [];
        var heroes = (data && data.heroes) || {};
        var keys = Object.keys(heroes);
        if (keys.length < (minHeroes || 1)) errors.push("hero table has " + keys.length + " heroes, need " + (minHeroes || 1));
        for (var i = 0; i < keys.length; i++) {
            var h = heroes[keys[i]];
            if (!h || typeof h.eyeHeightM !== "number" || typeof h.crouchHeightM !== "number") {
                errors.push(keys[i] + ": missing numeric heights");
                continue;
            }
            if (!(h.eyeHeightM > 0.5 && h.eyeHeightM < 2.5)) errors.push(keys[i] + ": eye height out of range");
            if (!(h.crouchHeightM > 0.3 && h.crouchHeightM < h.eyeHeightM)) errors.push(keys[i] + ": crouch height must be below eye height");
        }
        return errors;
    }

    var api = {
        VERSION: VERSION,
        HALF_WIDTH: HALF_WIDTH,
        HALF_HEIGHT: HALF_HEIGHT,
        GUN_LENGTH: GUN_LENGTH,
        GUN_POLYGON: GUN_POLYGON,
        WALL_GUN_DEPTH: WALL_GUN_DEPTH,
        WALL_MARGIN: WALL_MARGIN,
        RETICLE: RETICLE,
        ANCHOR: ANCHOR,
        RULER: RULER,
        UNITS_TO_METRES: UNITS_TO_METRES,
        reticleModes: reticleModes,
        normaliseMode: normaliseMode,
        reticlePosition: reticlePosition,
        guardRect: guardRect,
        animationOffset: animationOffset,
        solvePose: solvePose,
        solveLegacyPose: solveLegacyPose,
        aabb: aabb,
        polygonIntersectsRect: polygonIntersectsRect,
        rectsOverlap: rectsOverlap,
        clearance: clearance,
        aimErrorDegrees: aimErrorDegrees,
        insideView: insideView,
        measure: measure,
        measureLegacy: measureLegacy,
        unitsToMetres: unitsToMetres,
        heroHeightRecord: heroHeightRecord,
        heightRuler: heightRuler,
        rulerClear: rulerClear,
        validateHeights: validateHeights
    };

    if (typeof module !== "undefined" && module.exports) module.exports = api;
    if (root) root.OpenlockFpv = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
