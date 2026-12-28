param(
    [string]$Session = 'family-halo',
    [int]$X = 1700,
    [int]$Y = 260,
    [int]$KeepAliveSeconds = 20,
    [double]$IdleAfterSeconds = 8,
    [double]$IdleStepSeconds = 2.5,
    [int]$GlideMs = 900,
    [double]$SmoothAlpha = 0.7
)

# Family agent cursor: one cua-driver agent cursor per connected agent.
#
# This is the agent's own cursor, not the human mouse pointer. The agent that owns this session
# moves it over the MCP surface to what it reads or acts on:
#   cua-driver.exe call move_cursor  {"session":"<Session>","x":<X>,"y":<Y>}
# The overlay is click-through and never moves the real mouse pointer. The driver draws the
# session label under the arrow, so each civilian passes their own name as -Session. The arrow
# theme cua.default is Cua Driver's built-in theme (trycua/cua, MIT), not a family theme.
#
# What this loop does:
#   1. opens cursor session <Session> with theme cua.default, animation on and a 900 ms glide,
#   2. places the cursor at the resting spot (X, Y) in screen pixels,
#   3. leaves the cursor to the agent while the agent moves it (get_session idle_seconds stays low),
#   4. runs the idle flow when the agent is quiet: after IdleAfterSeconds of quiet it glides the
#      cursor on a small circuit. The circuit centres on the agent's last point when the driver
#      reports that point (get_agent_cursor_state position). When the driver reports no point,
#      the circuit centres on the resting spot. Each circuit point is smoothed with an
#      exponential weighted average  y = a * y_prev + (1 - a) * x,  a = SmoothAlpha,
#      so the newest point stays in charge and early jitter drops out with no stored history,
#   5. re-places the cursor at the resting spot only when the driver says it is hidden
#      (get_session cursor_visible is false), and revives the session every KeepAliveSeconds.
#   6. appends each point it moves the cursor to, as one line in logs/stream/cursor.jsonl, so a
#      turn record can name the agent's cursor point.
# The driver hides an idle cursor after one minute and caps idle_hide_ms at one minute. The
# session also expires after a few minutes without activity. That is why the loop checks in.
#
# Each connected agent runs its own loop with its own -Session name and resting spot. Pass -X
# and -Y to pick another spot, so the cursor does not cover a game HUD.
$ErrorActionPreference = 'Stop'
$driver = Join-Path $env:LOCALAPPDATA 'Programs\Cua\cua-driver\bin\cua-driver.exe'
if (-not (Test-Path -LiteralPath $driver)) { throw "cua-driver not found at $driver; set the Cua install path" }

$repoRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
$streamDir = Join-Path $repoRoot 'logs\stream'
$cursorFile = Join-Path $streamDir 'cursor.jsonl'

function Call-Cua {
    param([string]$Tool, [string]$Json)
    $out = ($Json | & $driver call $Tool 2>&1 | Out-String)
    return @{ code = $LASTEXITCODE; text = $out.Trim() }
}

function Set-Halo {
    Call-Cua 'start_session' ('{"session":"' + $Session + '"}') | Out-Null
    Call-Cua 'set_agent_cursor_theme' ('{"session":"' + $Session + '","theme_id":"cua.default","reduced_motion":"off"}') | Out-Null
    Call-Cua 'set_agent_cursor_motion' ('{"session":"' + $Session + '","idle_hide_ms":60000,"glide_duration_ms":' + $GlideMs + '}') | Out-Null
    Call-Cua 'set_agent_cursor_enabled' ('{"session":"' + $Session + '","enabled":true}') | Out-Null
}

function Get-HaloSession {
    $r = Call-Cua 'get_session' ('{"session":"' + $Session + '"}')
    $info = @{ ok = $false; visible = $false; idle = 0.0 }
    try {
        $j = $r.text | ConvertFrom-Json
        if ($j.session) {
            $info.ok = $true
            $info.visible = [bool]$j.cursor_visible
            $info.idle = [double]$j.idle_seconds
        }
    } catch { }
    return $info
}

function Get-HaloCenter {
    # The agent's last point when the driver reports it, else the resting spot.
    $r = Call-Cua 'get_agent_cursor_state' ('{"session":"' + $Session + '"}')
    try {
        $j = $r.text | ConvertFrom-Json
        if ($null -ne $j.position -and $null -ne $j.position.x -and $null -ne $j.position.y) {
            return @{ x = [int]$j.position.x; y = [int]$j.position.y }
        }
    } catch { }
    return @{ x = $X; y = $Y }
}

function Write-CursorPoint {
    param([int]$Px, [int]$Py, [string]$Source)
    try {
        if (-not (Test-Path -LiteralPath $streamDir)) { New-Item -ItemType Directory -Force -Path $streamDir | Out-Null }
        $rec = [ordered]@{
            schema = 'openlock.cursor-point/1'
            stream = 'family-screen'
            session = $Session
            x = $Px
            y = $Py
            source = $Source
            at = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
        }
        [System.IO.File]::AppendAllText($cursorFile, (($rec | ConvertTo-Json -Compress) + "`n"), (New-Object System.Text.UTF8Encoding($false)))
    } catch { }
}

function Move-Halo {
    param([int]$ToX, [int]$ToY, [string]$Source = 'loop')
    Call-Cua 'move_cursor' ('{"session":"' + $Session + '","x":' + $ToX + ',"y":' + $ToY + '}') | Out-Null
    Write-CursorPoint $ToX $ToY $Source
}

# Idle flow circuit: eight points on a circle of radius 70 pixels around the centre.
$offsets = @(
    @(0, -70), @(50, -50), @(70, 0), @(50, 50),
    @(0, 70), @(-50, 50), @(-70, 0), @(-50, -50)
)
$wp = 0
$smoothX = [double]$X
$smoothY = [double]$Y
$ownMoveEnd = $null

function Step-IdleFlow {
    $c = Get-HaloCenter
    $script:wp = ($script:wp + 1) % $offsets.Count
    $rawX = [math]::Min($screenW - $edge, [math]::Max($edge, $c.x + $offsets[$script:wp][0]))
    $rawY = [math]::Min($screenH - $edge, [math]::Max($edge, $c.y + $offsets[$script:wp][1]))
    # Exponential weighted average: newest point in charge, jitter dropped, no stored history.
    $script:smoothX = $SmoothAlpha * $script:smoothX + (1 - $SmoothAlpha) * $rawX
    $script:smoothY = $SmoothAlpha * $script:smoothY + (1 - $SmoothAlpha) * $rawY
    Move-Halo ([int][math]::Round($script:smoothX)) ([int][math]::Round($script:smoothY)) 'idle-flow'
    $script:ownMoveEnd = Get-Date
}

$screen = Call-Cua 'get_screen_size' '{}'
$screenW = 1920
$screenH = 1080
try {
    $sj = $screen.text | ConvertFrom-Json
    if ($sj.width) { $screenW = [int]$sj.width; $screenH = [int]$sj.height }
} catch { }
$edge = 40

Set-Halo
Move-Halo $X $Y 'resting'
$ownMoveEnd = Get-Date
$nextRevive = (Get-Date).AddSeconds($KeepAliveSeconds)

while ($true) {
    Start-Sleep -Milliseconds 1200
    $now = Get-Date
    if ($now -ge $nextRevive) {
        Set-Halo
        $nextRevive = (Get-Date).AddSeconds($KeepAliveSeconds)
    }
    $s = Get-HaloSession
    if (-not $s.ok) {
        Set-Halo
        $nextRevive = (Get-Date).AddSeconds($KeepAliveSeconds)
        continue
    }
    if (-not $s.visible) {
        Move-Halo $X $Y 'wake'
        $smoothX = [double]$X
        $smoothY = [double]$Y
        $wp = 0
        $ownMoveEnd = Get-Date
        continue
    }
    if ($null -ne $ownMoveEnd) {
        $sinceOwn = ($now - $ownMoveEnd).TotalSeconds
        if ($sinceOwn -gt 2.0 -and ($s.idle + 1.5) -lt $sinceOwn) {
            # Another caller moved the cursor after the loop's last move: the agent is active.
            $ownMoveEnd = $null
            continue
        }
        if ($sinceOwn -ge $IdleStepSeconds) {
            Step-IdleFlow
        }
    } else {
        if ($s.idle -ge $IdleAfterSeconds) {
            $smoothX = [double]$X
            $smoothY = [double]$Y
            Step-IdleFlow
        }
    }
}
