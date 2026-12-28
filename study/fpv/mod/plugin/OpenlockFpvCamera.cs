using DeadworksManaged.Api;

namespace Openlock.Fpv;

/// <summary>
/// First-person camera for openlock, built on the Deadworks PlayerCamera API
/// (CCitadelPlayerController.Camera, CameraSetting.Distance / VerticalOffset / HorizontalOffset).
///
/// The study found the reference mod edits CitadelCameraSettings_t inside every hero vmdl
/// (side offset to 0, back offset to -8, height to the hero's pivot). Game-file modding cannot be
/// used inside a running plugin, so this class asks the same thing through the camera API: pull
/// the distance to 0 and raise the camera to the hero's own eye height. Because each hero has a
/// different eye height, the horizon and the enemy's apparent height differ per hero.
///
/// Not yet run in a live match: the camera fields and units are read from DeadworksManaged.Api.xml;
/// the reticle and gun placement live in the Panorama viewmodel module.
/// </summary>
public sealed class OpenlockFpvCamera
{
    private readonly Dictionary<int, string> _applied = [];

    public int AppliedCount { get; private set; }

    public void Tick(OpenlockFpvConfig cfg)
    {
        if (!cfg.Enabled)
        {
            ReleaseAll();
            return;
        }

        foreach (var controller in Players.GetAll())
        {
            if (controller.IsBot)
                continue;

            var pawn = controller.GetHeroPawn();
            if (pawn is null)
                continue;

            var heroId = pawn.HeroID.ToString();
            var heroKey = OpenlockFpvHeroTable.KeyOf(heroId);
            var mode = cfg.IsLowered ? "lowered" : "centre";
            var stateKey = $"{heroKey}|{mode}|{cfg.FirstPersonDistance}";

            if (!_applied.TryGetValue(controller.Slot, out var previous) || previous != stateKey)
            {
                _applied[controller.Slot] = stateKey;
                Apply(controller, cfg, heroKey, mode);
            }
            else
            {
                Hold(controller, cfg);
            }

            AppliedCount = _applied.Count;
        }
    }

    private static void Apply(CCitadelPlayerController controller, OpenlockFpvConfig cfg, string heroKey, string mode)
    {
        var camera = controller.Camera;
        var eye = OpenlockFpvHeroTable.EyeHeightUnits(heroKey);
        var side = mode == "lowered" ? cfg.LoweredSideOffset : 0f;

        // From the shipped third-person distance (150 units) in to the first-person distance.
        camera.LerpDistance(150f, cfg.FirstPersonDistance, cfg.LerpSeconds);

        // Raise the camera from the hero's centre to the hero's own eye height, and keep the side
        // offset the reticle setting asks for. The lerp starts at 0 offset and holds after the lerp.
        camera.Lerp(CameraSetting.VerticalOffset, 0f, eye, cfg.LerpSeconds);
        camera.Lerp(CameraSetting.HorizontalOffset, 0f, side, cfg.LerpSeconds);

        Hold(controller, cfg);
    }

    private static void Hold(CCitadelPlayerController controller, OpenlockFpvConfig cfg)
    {
        var camera = controller.Camera;

        // Keep the end value of each lerp: Maintain starts after the lerp's duration, so the
        // setting holds at the target value instead of snapping back to the game's value.
        camera.Maintain(CameraSetting.Distance, cfg.HoldSeconds, cfg.LerpSeconds);
        camera.Maintain(CameraSetting.VerticalOffset, cfg.HoldSeconds, cfg.LerpSeconds);
        camera.Maintain(CameraSetting.HorizontalOffset, cfg.HoldSeconds, cfg.LerpSeconds);
    }

    /// <summary>Gives every player's camera back to the game by clearing only this plugin's context.</summary>
    public void ReleaseAll()
    {
        foreach (var controller in Players.GetAll())
        {
            try
            {
                controller.Camera.Clear();
            }
            catch
            {
                // A disconnected controller has no camera; nothing to release for it.
            }
        }

        _applied.Clear();
        AppliedCount = 0;
    }
}
