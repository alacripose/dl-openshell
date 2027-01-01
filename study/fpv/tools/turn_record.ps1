param(
    [string]$Session = 'Lark',
    [string]$Turn = '',
    [string]$DoorResult = '',
    [Nullable[int]]$X = $null,
    [Nullable[int]]$Y = $null,
    [string]$StreamDir = '',
    [string]$Read = '',
    [string]$CheckName = ''
)

# Turn record: one desktop capture plus the agent's cursor point and name, as one record on the
# shared stream.
#
# Publish mode (default):
#   powershell -NoProfile -ExecutionPolicy Bypass -File study/fpv/tools/turn_record.ps1 -Session Lark
#   The turn id comes from the door turn: door- plus the first twelve characters of the commit the
#   door carried (from -DoorResult <json>, or from the current git HEAD when -DoorResult is
#   omitted). -Turn overrides the id.
#   1. takes one desktop capture with cua-driver get_desktop_state,
#   2. finds the cursor point:
#        - -X and -Y when given (the agent moved its own cursor there),
#        - the driver's reported position when it reports one,
#        - the last point for this session in logs/stream/cursor.jsonl (append-only cursor list),
#        - the resting spot (1700, 260) as the last fallback,
#   3. writes logs/stream/captures/<turn>.png, logs/stream/turns/<turn>.json and appends one line
#      to logs/stream/stream.jsonl,
#   4. writes the reader page logs/stream/latest-turn.html through stream_reader.ps1 and fails
#      loudly with a stderr line and exit 3 when the capture hash check does not pass.
# A door commit triggers this script by itself through the tracked git hook
# .githooks/post-commit (the repository sets core.hooksPath to .githooks), with the commit
# author's name as -Session. The script records only when -Session is a known civilian name in
# the family roster (OPENLOCK_FAMILY_ROSTER overrides the default office roster). When the roster
# fails to load, it falls back to study/fpv/tools/civilian-names.txt; the roster wins when both
# exist.
# The ticket comes from the DEVKIT_TICKET env var when the door sets one, else from -DoorResult,
# and the commit head carries it when there is none; the record never invents a ticket.
# Exit codes: 0 record and page written, 3 hash check refused, 4 screen capture skipped (the
# commit stands), 5 unknown civilian name.
#
# Check mode:
#   powershell -NoProfile -ExecutionPolicy Bypass -File study/fpv/tools/turn_record.ps1 -CheckName Lark
#   answers whether the name is a known civilian without opening the driver or touching the
#   stream. It prints civilian=true and exits 0 on a match; it prints civilian=false and exits 1
#   otherwise. The post-commit hook calls this first, so a skip never opens the driver.
#
# Read mode:
#   powershell -NoProfile -ExecutionPolicy Bypass -File study/fpv/tools/turn_record.ps1 -Read latest
#   reads the last record back from the stream, checks the capture file and its SHA-256 hash, and
#   prints the record with verified true or false.
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
if (-not $StreamDir) { $StreamDir = Join-Path $repoRoot 'logs\stream' }
$driver = Join-Path $env:LOCALAPPDATA 'Programs\Cua\cua-driver\bin\cua-driver.exe'
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Get-Sha256 {
    param([string]$Path)
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Get-DriverJson {
    param([string]$Tool, [string]$Json)
    try {
        $out = ($Json | & $driver call $Tool 2>&1 | Out-String)
        return ($out | ConvertFrom-Json)
    } catch {
        return $null
    }
}

function Get-TurnRecordPath {
    param([string]$TurnId)
    return (Join-Path $StreamDir ('turns\' + ($TurnId -replace '[^A-Za-z0-9._-]', '-') + '.json'))
}

function Get-CivilianNameInfo {
    $rosterFile = $env:OPENLOCK_FAMILY_ROSTER
    if (-not $rosterFile) { $rosterFile = 'F:/Documents/systems_orchestration_manager/orchestration-devkit/roster.json' }
    $names = @()
    if (Test-Path -LiteralPath $rosterFile) {
        try {
            $rj = Get-Content -LiteralPath $rosterFile -Raw -ErrorAction Stop | ConvertFrom-Json
            if ($rj -and $rj.members) {
                foreach ($m in $rj.members) {
                    $n = ([string]$m.name).Trim()
                    if ($n) { $names += $n }
                }
            }
        } catch { $names = @() }
    }
    if ($names.Count -gt 0) {
        return @{ Names = $names; Source = ('the family roster at ' + $rosterFile) }
    }
    $namesFile = Join-Path $PSScriptRoot 'civilian-names.txt'
    $fallback = @()
    if (Test-Path -LiteralPath $namesFile) {
        foreach ($line in (Get-Content -LiteralPath $namesFile)) {
            $name = ($line -replace '#.*', '').Trim()
            if ($name) { $fallback += $name }
        }
    }
    return @{ Names = $fallback; Source = 'study/fpv/tools/civilian-names.txt' }
}

if ($CheckName) {
    $info = Get-CivilianNameInfo
    $found = $false
    foreach ($n in $info.Names) {
        if ($n -ieq $CheckName.Trim()) { $found = $true; break }
    }
    if ($found) { 'civilian=true'; exit 0 } else { 'civilian=false'; exit 1 }
}

if ($Read) {
    $streamFile = Join-Path $StreamDir 'stream.jsonl'
    $record = $null
    $source = ''
    try {
        if ($Read -eq 'latest') {
            $line = Get-Content -LiteralPath $streamFile -Tail 1 -ErrorAction Stop
            $record = $line | ConvertFrom-Json
            $source = 'logs/stream/stream.jsonl'
        } else {
            $recPath = Get-TurnRecordPath $Read
            $record = Get-Content -LiteralPath $recPath -Raw -ErrorAction Stop | ConvertFrom-Json
            $source = 'logs/stream/turns/' + ($Read -replace '[^A-Za-z0-9._-]', '-') + '.json'
        }
    } catch {
        [ordered]@{ read_back = $true; verified = $false; error = $_.Exception.Message } | ConvertTo-Json -Depth 6
        exit 2
    }
    $capPath = Join-Path $repoRoot ([string]$record.capture.file -replace '/', '\')
    $exists = Test-Path -LiteralPath $capPath
    $actual = ''
    if ($exists) { $actual = Get-Sha256 $capPath }
    $match = ($exists -and $actual -eq [string]$record.capture.sha256)
    $out = [ordered]@{
        read_back = $true
        record_file = $source
        verified = $match
        verify = [ordered]@{
            capture_exists = $exists
            capture_sha256 = $actual
            sha256_match = $match
        }
        record = $record
    }
    $out | ConvertTo-Json -Depth 8
    if ($match) { exit 0 } else { exit 2 }
}

$info = Get-CivilianNameInfo
$knownCivilian = $false
foreach ($name in $info.Names) {
    if ($name -ieq $Session) { $knownCivilian = $true; break }
}
if (-not $knownCivilian) {
    [Console]::Error.WriteLine("TURN RECORD REFUSED: '$Session' is not a known civilian name in " + $info.Source)
    exit 5
}

if (-not (Test-Path -LiteralPath $driver)) {
    [Console]::Error.WriteLine('TURN RECORD SKIPPED: cua-driver not found at ' + $driver + '; the commit stands')
    exit 4
}

New-Item -ItemType Directory -Force -Path (Join-Path $StreamDir 'turns') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $StreamDir 'captures') | Out-Null

$doorHead = ''
$doorTicket = ''
if ($DoorResult) {
    try {
        $dj = Get-Content -LiteralPath $DoorResult -Raw | ConvertFrom-Json
        if ($dj.head) { $doorHead = [string]$dj.head }
        if ($dj.ticket) { $doorTicket = [string]$dj.ticket }
    } catch { }
}
if (-not $doorHead) {
    try {
        $h = (& git -C $repoRoot log -1 --format=%H 2>$null | Out-String).Trim()
        if ($h) { $doorHead = $h }
    } catch { }
}
if (-not $doorTicket) {
    $envTicket = [Environment]::GetEnvironmentVariable('DEVKIT_TICKET')
    if ($envTicket) { $doorTicket = $envTicket.Trim() }
}
if (-not $doorTicket) { $doorTicket = $doorHead }
if ($Turn) {
    $turnId = ($Turn -replace '[^A-Za-z0-9._-]', '-')
} elseif ($doorHead) {
    $cleanHead = ($doorHead -replace '[^A-Za-z0-9]', '').ToLowerInvariant()
    $turnId = 'door-' + $cleanHead.Substring(0, [math]::Min(12, $cleanHead.Length))
} else {
    $turnId = 'turn-' + (Get-Date).ToString('yyyyMMdd-HHmmss')
}

$scr = Get-DriverJson 'get_screen_size' '{}'
$sw = 1920
$sh = 1080
if ($scr -and $scr.width) { $sw = [int]$scr.width; $sh = [int]$scr.height }

$px = $null
$py = $null
$src = ''
if ($null -ne $X -and $null -ne $Y) {
    $px = [int]$X
    $py = [int]$Y
    $src = 'arg'
}
if ($null -eq $px) {
    $cs = Get-DriverJson 'get_agent_cursor_state' ('{"session":"' + $Session + '"}')
    if ($cs -and $null -ne $cs.position -and $null -ne $cs.position.x -and $null -ne $cs.position.y) {
        $px = [int]$cs.position.x
        $py = [int]$cs.position.y
        $src = 'driver'
    }
}
if ($null -eq $px) {
    $cf = Join-Path $StreamDir 'cursor.jsonl'
    if (Test-Path -LiteralPath $cf) {
        try {
            $lines = Get-Content -LiteralPath $cf
            for ($i = $lines.Count - 1; $i -ge 0; $i--) {
                $cj = $lines[$i] | ConvertFrom-Json
                if ([string]$cj.session -eq $Session -and $null -ne $cj.x -and $null -ne $cj.y) {
                    $px = [int]$cj.x
                    $py = [int]$cj.y
                    $src = 'loop'
                    break
                }
            }
        } catch { }
    }
}
if ($null -eq $px) {
    $px = 1700
    $py = 260
    $src = 'resting'
}

$capName = $turnId + '.png'
$capPath = Join-Path $StreamDir ('captures\' + $capName)
& $driver call get_desktop_state '{}' --screenshot-out-file $capPath 2>&1 | Out-Null
if (-not (Test-Path -LiteralPath $capPath)) {
    [Console]::Error.WriteLine('TURN RECORD SKIPPED: screen capture failed for turn ' + $turnId + '; the commit stands')
    exit 4
}

Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile($capPath)
$cw = [int]$img.Width
$ch = [int]$img.Height
$img.Dispose()

$rec = [ordered]@{
    schema = 'openlock.turn-record/1'
    stream = 'family-screen'
    turn = $turnId
    at = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
    session = $Session
    agent = $Session
    cursor = [ordered]@{ x = $px; y = $py; source = $src }
    screen = [ordered]@{ width = $sw; height = $sh; capture_width = $cw; capture_height = $ch }
    capture = [ordered]@{
        file = ($capPath.Substring($repoRoot.Length).TrimStart('\', '/') -replace '\\', '/')
        sha256 = (Get-Sha256 $capPath)
        bytes = (Get-Item -LiteralPath $capPath).Length
    }
    door = [ordered]@{ head = $doorHead; ticket = $doorTicket }
    producer = 'study/fpv/tools/turn_record.ps1'
}
$json = $rec | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText((Get-TurnRecordPath $turnId), $json, $utf8)
[System.IO.File]::AppendAllText((Join-Path $StreamDir 'stream.jsonl'), (($rec | ConvertTo-Json -Depth 8 -Compress) + "`n"), $utf8)

# Write the reader page in the same call and refuse loudly when the capture hash does not check.
$reader = Join-Path $PSScriptRoot 'stream_reader.ps1'
$pageOut = (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $reader -Turn $turnId -StreamDir $StreamDir 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0) {
    [Console]::Error.WriteLine('TURN RECORD REFUSED: the capture hash check failed for turn ' + $turnId)
    [Console]::Error.WriteLine($pageOut.Trim())
    exit 3
}
$json
exit 0
