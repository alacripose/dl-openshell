using DeadworksManaged.Api;

namespace Openlock.Fpv;

/// <summary>
/// Deadworks plugin entry for the openlock first-person camera. It only holds the hero's camera at
/// eye height; the reticle setting and the viewmodel pose are read by the Panorama module
/// (panorama/scripts/openlock_fpv_viewmodel.js) from the same "centre" / "lowered" setting.
/// </summary>
public sealed class OpenlockFpvPlugin : DeadworksPluginBase
{
    public override string Name => "openlock-fpv";

    [PluginConfig]
    public OpenlockFpvConfig Config { get; set; } = new();

    private readonly OpenlockFpvCamera _camera = new();

    /// <summary>Last state seen at load, for the status command and for a probe to read back.</summary>
    public string LoadNote { get; private set; } = "not loaded";

    public override void OnLoad(bool isReload)
    {
        LoadNote = $"openlock-fpv {(isReload ? "reloaded" : "loaded")} v1.1.0 reticle={Config.Reticle} enabled={Config.Enabled}";
    }

    public override void OnUnload() => _camera.ReleaseAll();

    public override void OnConfigReloaded()
    {
        if (!Config.Enabled)
            _camera.ReleaseAll();
    }

    public override void OnGameFrame(bool simulating, bool firstTick, bool lastTick)
    {
        if (!simulating)
            return;

        _camera.Tick(Config);
    }

    [Command("openlock_fpv", Description = "openlock first-person camera: status | reticle centre|lowered | on | off")]
    public void CmdFpv(Caller caller, string verb = "status")
    {
        var value = (verb ?? "status").Trim().ToLowerInvariant();
        switch (value)
        {
            case "centre":
            case "center":
                Config.Reticle = "centre";
                caller.Reply("[openlock-fpv] reticle centred: the gun moves low and right, clear of the centre");
                return;
            case "lowered":
                Config.Reticle = "lowered";
                caller.Reply("[openlock-fpv] reticle lowered: the gun anchor and barrel follow the lowered aim point");
                return;
            case "on":
                Config.Enabled = true;
                caller.Reply("[openlock-fpv] on");
                return;
            case "off":
                Config.Enabled = false;
                _camera.ReleaseAll();
                caller.Reply("[openlock-fpv] off; camera returned to the game");
                return;
            default:
                caller.Reply($"[openlock-fpv] enabled={Config.Enabled} reticle={Config.Reticle} heldPlayers={_camera.AppliedCount}");
                return;
        }
    }
}
