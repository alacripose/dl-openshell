using DeadworksManaged.Api;
using DeadworksManaged.Api.UI;

namespace Openlock.Fpv;

/// <summary>
/// Deadworks plugin entry for the openlock first-person camera. It holds the hero's camera at
/// eye height and tells the Panorama overlay which reticle mode and hero height to draw.
/// </summary>
public sealed class OpenlockFpvPlugin : DeadworksPluginBase
{
    public const string PanelId = "openlock-fpv";
    public const string LayoutPath = "file://{resources}/layout/openlock_fpv.xml";

    public override string Name => "openlock-fpv";

    [PluginConfig]
    public OpenlockFpvConfig Config { get; set; } = new();

    private readonly OpenlockFpvCamera _camera = new();
    private readonly HashSet<int> _mounted = [];
    private readonly Dictionary<int, string> _published = [];

    /// <summary>Last state seen at load, for the status command and for a probe to read back.</summary>
    public string LoadNote { get; private set; } = "not loaded";

    public override void OnLoad(bool isReload)
    {
        LoadNote = $"openlock-fpv {(isReload ? "reloaded" : "loaded")} v1.2.0 reticle={Config.Reticle} enabled={Config.Enabled}";
        if (isReload)
            PublishPlayers(Config, true);
    }

    public override void OnUnload() => _camera.ReleaseAll();

    public override void OnConfigReloaded()
    {
        if (!Config.Enabled)
            _camera.ReleaseAll();
        PublishPlayers(Config, false);
    }

    public override void OnClientFullConnect(ClientFullConnectEvent args)
    {
        if (args.Controller is { IsBot: false } controller)
            Mount(controller);
    }

    public override void OnClientDisconnect(ClientDisconnectedEvent args)
    {
        _mounted.Remove(args.Slot);
        _published.Remove(args.Slot);
    }

    public override void OnGameFrame(bool simulating, bool firstTick, bool lastTick)
    {
        if (!simulating)
            return;

        _camera.Tick(Config);
        PublishPlayers(Config, false);
    }

    private void Mount(CCitadelPlayerController controller)
    {
        UI.Panel(PanelId).LoadXml(controller.Recipients, LayoutPath);
        _mounted.Add(controller.Slot);
    }

    /// <summary>Sends the reticle mode and hero key to the overlay host, remounting when asked.</summary>
    private void PublishPlayers(OpenlockFpvConfig cfg, bool mount)
    {
        foreach (var controller in Players.GetAll())
        {
            if (controller.IsBot)
                continue;

            if (mount || !_mounted.Contains(controller.Slot))
                Mount(controller);

            var pawn = controller.GetHeroPawn();
            var heroKey = pawn is null ? "archer" : OpenlockFpvHeroTable.KeyOf(pawn.HeroID.ToString());
            var mode = cfg.IsLowered ? "lowered" : "centre";
            var stateKey = $"{heroKey}|{mode}";

            if (_published.TryGetValue(controller.Slot, out var previous) && previous == stateKey)
                continue;

            _published[controller.Slot] = stateKey;
            UI.Panel(PanelId).Set(controller.Recipients, "fpv_reticle", mode);
            UI.Panel(PanelId).Set(controller.Recipients, "fpv_hero", heroKey);
        }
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
