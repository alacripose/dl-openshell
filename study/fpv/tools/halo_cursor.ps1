param(
    [string]$Session = 'family-halo',
    [int]$X = 1700,
    [int]$Y = 260,
    [int]$QuietStopSeconds = 120,
    [int]$CheckSeconds = 5,
    [int]$GlideMs = 900
)

# Cua Driver agent cursor: one cua-driver agent cursor per working agent.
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
#   2. places the cursor at the resting spot (X, Y) in screen pixels and appends that point to
#      logs/stream/cursor.jsonl, so a turn record can name the agent's cursor point,
#   3. then leaves the cursor entirely to the agent. It makes no cursor moves of its own while
#      the agent is quiet, so the cursor stays still with the theme's resting look. It runs no
#      idle circuit: any move_cursor call plays the theme's action animation (the little icon
#      and the action mime), and the loop must not play that after an agent has stopped acting,
#   4. reads get_session every CheckSeconds. idle_seconds counts the time since the last cursor
#      move. A fresh agent move resets it. When no agent move has come for QuietStopSeconds
#      (two minutes by default), the loop stops on its own, turns the cursor off, ends the
#      session so the cursor goes, and exits. Nothing restarts it.
# The driver hides an idle cursor after one minute and caps idle_hide_ms at one minute. After a
# quiet minute the cursor is hidden by the driver. The loop does not wake it with a move,
# because a move would play the action animation. At two quiet minutes the loop releases it.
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

Set-Halo
Move-Halo $X $Y 'resting'
$lastAgentAt = Get-Date

while ($true) {
    Start-Sleep -Seconds $CheckSeconds
    $now = Get-Date
    $s = Get-HaloSession
    if (-not $s.ok) {
        Write-Output ("halo cursor " + $Session + ": session is gone; loop stops")
        break
    }
    # idle_seconds is the time since the last cursor move. The loop makes no moves here, so the
    # activity time it points at is an agent move.
    $actAt = $now.AddSeconds(-[double]$s.idle)
    if ($actAt -gt $lastAgentAt.AddSeconds(1)) { $lastAgentAt = $actAt }
    if (($now - $lastAgentAt).TotalSeconds -ge $QuietStopSeconds) {
        Call-Cua 'set_agent_cursor_enabled' ('{"session":"' + $Session + '","enabled":false}') | Out-Null
        Call-Cua 'end_session' ('{"session":"' + $Session + '"}') | Out-Null
        Write-Output ("halo cursor " + $Session + ": no agent move for " + $QuietStopSeconds + "s; cursor released; loop stops")
        break
    }
}
