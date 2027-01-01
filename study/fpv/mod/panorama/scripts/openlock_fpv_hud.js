// Panorama glue for the openlock first-person viewmodel overlay.
//
// The Deadworks shell forwards server Set values as dwv_<key> attributes on the addon host:
//   dwv_fpv_reticle  "centre" | "lowered"   (the reticle setting; moves reticle and gun)
//   dwv_fpv_hero     hero id, e.g. "archer"  (selects the height ruler record)
// The geometry comes from openlock_fpv_viewmodel.js, the same module the witness and Node test use.
(function () {
    "use strict";
    var Fpv = $.GetContextPanel ? null : window.OpenlockFpv; // resolved lazily below
    var panel = $.GetContextPanel();
    function byId(id) { return panel.FindChildTraverse ? panel.FindChildTraverse(id) : null; }
    Fpv = (typeof window !== "undefined" && window.OpenlockFpv) ? window.OpenlockFpv : Fpv;

    function hostAttr(name, fallback) {
        var p = panel;
        var depth = 0;
        while (p && depth < 12) {
            try {
                var v = p.GetAttributeString ? p.GetAttributeString(name, "") : "";
                if (v) return v;
            } catch (e) { /* attribute not present on this panel */ }
            p = p.GetParent ? p.GetParent() : null;
            depth++;
        }
        return fallback;
    }

    function apply() {
        if (!Fpv) return;
        var mode = Fpv.normaliseMode(hostAttr("dwv_fpv_reticle", "centre"));
        var hero = hostAttr("dwv_fpv_hero", "archer").toLowerCase();
        var m = Fpv.measure(mode, { idlePhase: 0.7 });
        var reticle = byId("OpenlockFpvReticle");
        var gun = byId("OpenlockFpvGun");
        var muzzle = byId("OpenlockFpvMuzzle");
        var ruler = byId("OpenlockFpvRuler");
        var modeLabel = byId("OpenlockFpvMode");
        if (reticle) reticle.SetHasClass("Lowered", mode === "lowered");
        if (gun) {
            gun.SetHasClass("Centred", mode === "centre");
            gun.SetHasClass("Lowered", mode === "lowered");
            // Rotate the gun to the solved barrel angle so the muzzle points at the reticle.
            gun.style.transform = "rotate(" + (-m.pose.angle * 180 / Math.PI) + "deg)";
        }
        if (ruler) {
            var data = (typeof window !== "undefined" && window.OPENLOCK_FPV_HEIGHTS) || null;
            if (data) {
                var r = Fpv.heightRuler(data, hero);
                // markerY in [-0.86, 0.86] -> top = (0.86 - markerY) / 1.72
                var top = (0.86 - r.markerY) / 1.72 * 100;
                var marker = ruler.FindChildTraverse ? ruler.FindChildTraverse("OpenlockFpvRulerMarker") : null;
                if (marker) marker.style.top = top + "%";
            }
        }
        if (modeLabel) modeLabel.text = "first person · reticle " + mode;
    }

    function start() {
        apply();
        if ($.Schedule) $.Schedule(0.1, function poll() { apply(); $.Schedule(0.1, poll); });
    }

    // The Deadworks bootstrap reports the addon Ready only after the runtime addon
    // registers through DWAddon. Polling dw_addon.js's plain DW.registerPanel entry
    // never reaches Ready.
    if (typeof DWAddon !== "undefined" && DWAddon && typeof DWAddon.register === "function") {
        DWAddon.register({
            init: function () { start(); },
            render: function () { apply(); }
        });
    } else {
        start();
    }
})();
