namespace Openlock.Fpv;

/// <summary>
/// Eye and crouch camera heights per hero, in Source 2 units (1 unit = 0.01905 m).
/// Values come from mod/data/hero-heights.json, which is built from the shipped game's own hero
/// vmdl attachments (standing_pivot, crouching_pivot). Unknown heroes fall back to the archer pivot
/// so the camera still goes first person at a sane height instead of at the floor.
/// </summary>
public static class OpenlockFpvHeroTable
{
    public const float DefaultEyeUnits = 80.625f;
    public const float DefaultCrouchUnits = 53.75f;

    private static readonly Dictionary<string, (float Eye, float Crouch)> Heroes = new(StringComparer.OrdinalIgnoreCase)
    {
        ["abrams"] = (103.68f, 71.28f),
        ["archer"] = (80.625f, 53.75f),
        ["artist"] = (88.0f, 60.0f),
        ["astro"] = (88.55f, 57.5f),
        ["baba"] = (102.0f, 65.0f),
        ["bebop"] = (97.75f, 74.75f),
        ["bookworm"] = (82.8f, 55.2f),
        ["chessmaster"] = (90.0f, 60.0f),
        ["chrono"] = (92.4f, 69.3f),
        ["deadpack"] = (95.0f, 66.0f),
        ["digger"] = (95.0f, 60.0f),
        ["doorman"] = (94.5f, 63.0f),
        ["drifter"] = (94.3f, 63.25f),
        ["dynamo"] = (97.785f, 73.935f),
        ["familiar"] = (71.4f, 56.1f),
        ["fencer"] = (95.55f, 54.6f),
        ["frank"] = (102.0f, 61.2f),
        ["geist"] = (93.5f, 66.0f),
        ["gigawatt_prisoner"] = (90.0f, 60.0f),
        ["haze"] = (86.25f, 57.5f),
        ["hornet"] = (87.36f, 80.64f),
        ["inferno"] = (94.5f, 57.75f),
        ["ivy"] = (76.0f, 52.25f),
        ["kelvin"] = (90.0f, 66.0f),
        ["lash"] = (92.448f, 77.04f),
        ["magician"] = (95.0f, 60.0f),
        ["mcginnis"] = (88.56f, 64.8f),
        ["mirage"] = (95.0f, 60.0f),
        ["nano"] = (92.0f, 63.25f),
        ["necro"] = (88.0f, 60.0f),
        ["nurse"] = (94.0f, 65.0f),
        ["pocket"] = (94.08f, 70.56f),
        ["priest"] = (90.0f, 62.4738f),
        ["punkgoat"] = (101.75f, 60.125f),
        ["ratking"] = (110.0f, 70.0f),
        ["shiv"] = (94.952f, 68.64f),
        ["unicorn"] = (85.0f, 60.0f),
        ["vampirebat"] = (91.52f, 62.4f),
        ["viper"] = (86.25f, 69.0f),
        ["viscous"] = (90.0f, 72.0f),
        ["warden"] = (97.2f, 77.76f),
        ["werewolf"] = (94.0f, 65.0f),
        ["wraith"] = (93.6f, 71.5f),
        ["yamato"] = (98.7f, 63.0f),
    };

    /// <summary>Turns a hero id such as "hero_archer" or "Archer" into the table key "archer".</summary>
    public static string KeyOf(string? heroId)
    {
        var raw = (heroId ?? string.Empty).Trim().ToLowerInvariant();
        var chars = raw.Where(c => char.IsLetter(c)).ToArray();
        var key = new string(chars);
        if (key.StartsWith("hero", StringComparison.Ordinal))
            key = key[4..];

        // Deadworks names heroes by their game enum (Orion, Atlas), while the height table uses
        // the model folder names (archer, abrams). Map the two playable capture heroes so the
        // ruler and eye height use their real pivots instead of the default.
        return key switch
        {
            "orion" => "archer",
            "atlas" => "abrams",
            _ => key
        };
    }

    public static bool TryGet(string? heroId, out float eyeUnits, out float crouchUnits)
    {
        if (Heroes.TryGetValue(KeyOf(heroId), out var pair))
        {
            eyeUnits = pair.Eye;
            crouchUnits = pair.Crouch;
            return true;
        }

        eyeUnits = DefaultEyeUnits;
        crouchUnits = DefaultCrouchUnits;
        return false;
    }

    public static float EyeHeightUnits(string? heroId) => TryGet(heroId, out var eye, out _) ? eye : DefaultEyeUnits;

    public static float CrouchHeightUnits(string? heroId) => TryGet(heroId, out _, out var crouch) ? crouch : DefaultCrouchUnits;
}
