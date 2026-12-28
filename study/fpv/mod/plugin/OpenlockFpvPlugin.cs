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
    public const string ReticleConVar = "dw_fpv_reticle";

    public override string Name => "openlock-fpv";

    [PluginConfig]
    public OpenlockFpvConfig Config { get; set; } = new();

    private readonly OpenlockFpvCamera _camera = new();
    private readonly HashSet<int> _mounted = [];
    private readonly Dictionary<int, string> _published = [];
    private readonly Dictionary<int, AddonState> _addonStates = [];
    private string _reticle = "centre";

    /// <summary>
    /// Client console variable for the reticle mode. It is not server-only, so a player and the
    /// server console can both set it. The overlay still receives the mode as dwv_fpv_reticle.
    /// </summary>
    [ConVar(ReticleConVar, Description = "openlock first-person reticle: centre or lowered")]
    public string Reticle
    {
        get => _reticle;
        set
        {
            var next = (value ?? string.Empty).Trim().ToLowerInvariant();
            if (next is "centre" or "center")
                _reticle = "centre";
            else if (next == "lowered")
                _reticle = "lowered";
        }
    }

    /// <summary>Last state seen at load, for the status command and for a probe to read back.</summary>
    public string LoadNote { get; private set; } = "not loaded";

    public override void OnLoad(bool isReload)
    {
        _reticle = NormaliseReticle(Config.Reticle);
        Config.Reticle = _reticle;
        LoadNote = $"openlock-fpv {(isReload ? "reloaded" : "loaded")} v1.3.0 reticle={Config.Reticle} enabled={Config.Enabled}";
        if (isReload)
            PublishPlayers(Config, true);
    }

    public override void OnUnload() => _camera.ReleaseAll();

    public override void OnConfigReloaded()
    {
        _reticle = NormaliseReticle(Config.Reticle);
        Config.Reticle = _reticle;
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
        _addonStates.Remove(args.Slot);
    }

    public override void OnGameFrame(bool simulating, bool firstTick, bool lastTick)
    {
        if (!simulating)
            return;

        if (!string.Equals(Config.Reticle, _reticle, StringComparison.Ordinal))
            Config.Reticle = _reticle;

        _camera.Tick(Config);
        PublishPlayers(Config, false);
        CheckAddonStates();
    }

    private static string NormaliseReticle(string? value) =>
        string.Equals((value ?? string.Empty).Trim(), "lowered", StringComparison.OrdinalIgnoreCase)
            ? "lowered"
            : "centre";

    private void Mount(CCitadelPlayerController controller)
    {
        UI.Panel(PanelId).LoadXml(controller.Recipients, LayoutPath);
        _mounted.Add(controller.Slot);
        _addonStates.Remove(controller.Slot);
        Console.WriteLine(
            $"[openlock-fpv] overlay mount requested panel={PanelId} layout={LayoutPath} " +
            $"mount=UI.Panel.LoadXml slot={controller.Slot}");
    }

    private void CheckAddonStates()
    {
        foreach (var slot in _mounted)
        {
            var state = UI.Addon(slot, PanelId);
            if (state is AddonState.Unknown)
                continue;

            if (_addonStates.TryGetValue(slot, out var previous) && previous == state)
                continue;

            _addonStates[slot] = state;
            Console.WriteLine($"[openlock-fpv] overlay addon state={state} panel={PanelId} slot={slot}");
        }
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
            if (pawn is null)
                continue;

            var heroKey = OpenlockFpvHeroTable.KeyOf(pawn.HeroID.ToString());
            var mode = cfg.IsLowered ? "lowered" : "centre";
            var stateKey = $"{heroKey}|{mode}";

            if (_published.TryGetValue(controller.Slot, out var previous) && previous == stateKey)
                continue;

            _published[controller.Slot] = stateKey;
            UI.Panel(PanelId).Set(controller.Recipients, "fpv_reticle", mode);
            UI.Panel(PanelId).Set(controller.Recipients, "fpv_hero", heroKey);
            Console.WriteLine($"[openlock-fpv] state slot={controller.Slot} hero={heroKey} reticle={mode} pawn=ready");
        }
    }

    [Command("openlock_fpv_hero", Description = "Switch the local player's hero on the server: archer | abrams")]
    public void CmdHero(Caller caller, string hero = "")
    {
        var controller = caller.Player ?? Players.GetAll().FirstOrDefault(c => !c.IsBot);
        if (controller is null)
        {
            caller.Reply("[openlock-fpv] hero switch needs a connected player");
            return;
        }

        var name = (hero ?? string.Empty).Trim().ToLowerInvariant();
        Heroes target;
        switch (name)
        {
            case "archer":
            case "orion":
            case "grey talon":
            case "grey_talon":
                target = Heroes.Orion;
                break;
            case "abrams":
            case "atlas":
                target = Heroes.Atlas;
                break;
            default:
                caller.Reply("[openlock-fpv] usage: openlock_fpv_hero archer|abrams");
                return;
        }

        var before = controller.GetHeroPawn()?.HeroID.ToString() ?? "none";
        controller.SelectHero(target);
        Console.WriteLine(
            $"[openlock-fpv] hero switch requested hero={name} target={target} " +
            $"slot={controller.Slot} before={before}");
        caller.Reply($"[openlock-fpv] hero switch requested: {name} ({target}); waiting for spawn");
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
                Reticle = "centre";
                caller.Reply("[openlock-fpv] reticle centred: the gun moves low and right, clear of the centre");
                return;
            case "lowered":
                Config.Reticle = "lowered";
                Reticle = "lowered";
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
                caller.Reply($"[openlock-fpv] enabled={Config.Enabled} reticle={Config.Reticle} convar={ReticleConVar}:{Reticle} heldPlayers={_camera.AppliedCount}");
                return;
        }
    }
}
