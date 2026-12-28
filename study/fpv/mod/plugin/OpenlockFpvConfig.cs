using DeadworksManaged.Api;

namespace Openlock.Fpv;

/// <summary>
/// Tunables for the openlock first-person camera. Written by Deadworks next to the plugin as
/// configs/OpenlockFpvPlugin/OpenlockFpvPlugin.jsonc on first load.
/// </summary>
public sealed class OpenlockFpvConfig : IConfig
{
    /// <summary>Master switch. Off clears this plugin's camera changes and gives the view back to the game.</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>
    /// Reticle setting: "centre" or "lowered". The HUD and viewmodel read the same value; the camera
    /// keeps the hero's eye height in both. Lowered shifts the camera side by <see cref="LoweredSideOffset"/>.
    /// </summary>
    public string Reticle { get; set; } = "centre";

    /// <summary>Camera distance behind the hero's look-at point while the first-person camera holds. 0 puts it at the hero.</summary>
    public float FirstPersonDistance { get; set; } = 0f;

    /// <summary>Seconds the pull-in takes. Keep it short so a hero spawn snaps to first person.</summary>
    public float LerpSeconds { get; set; } = 0.18f;

    /// <summary>Seconds each held camera setting is renewed for; the plugin re-issues it every frame.</summary>
    public float HoldSeconds { get; set; } = 0.5f;

    /// <summary>Sideways camera shift in game units when the reticle is lowered. 0 for the centred reticle.</summary>
    public float LoweredSideOffset { get; set; } = -8f;

    public bool IsLowered => string.Equals(Reticle, "lowered", StringComparison.OrdinalIgnoreCase);

    /// <summary>Keeps a hand-edited config inside safe ranges before the camera uses it.</summary>
    public void Validate()
    {
        Reticle = IsLowered ? "lowered" : "centre";
        FirstPersonDistance = Math.Clamp(FirstPersonDistance, 0f, 150f);
        LerpSeconds = Math.Clamp(LerpSeconds, 0.05f, 2f);
        HoldSeconds = Math.Clamp(HoldSeconds, 0.1f, 5f);
        LoweredSideOffset = Math.Clamp(LoweredSideOffset, -32f, 32f);
    }
}
