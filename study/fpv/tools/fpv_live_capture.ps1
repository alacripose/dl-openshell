# Live first-person capture for openlock in one command.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File study/fpv/tools/fpv_live_capture.ps1
#
# What it does, in order:
# 1. Checks free disk, free commit memory and free physical memory first. If anything is short,
#    it prints one plain refusal line and exits before it starts a server or a match.
# 2. Builds and copies the FPV plugin DLL when dotnet is present.
# 3. Mounts the Deadworks client bootstrap VPK when it is missing, and adds the SearchPaths lines
#    for the bootstrap and the FPV addon. The bootstrap source is the game's own copy.
# 4. Uses the installed FPV addon when it is current; otherwise compiles and packs it with the
#    resource compiler and tools/pack_vpk.py, installs the VPK under
#    game/citadel/addons/mods/openlock_fpv, and adds its SearchPaths line. This is the manual
#    fallback until the full install.ps1 can run.
# 5. Starts deadworks.exe with -nomaster, switches the hero on the server with openlock_fpv_hero,
#    launches deadlock.exe and connects it to 127.0.0.1:27067, waits for UI.Panel.LoadXml on
#    openlock-fpv to report Ready, sends one steam://connect retry after 30 seconds when needed,
#    sets dw_fpv_reticle centre then lowered for archer and abrams, captures the native game
#    client area at each state, and stops the client and server.
# 6. Restores gameinfo.gi from its backup, writes marked log tails, records the restore and the
#    retry outcome in the receipt, and commits the receipt and captures through the door. This
#    script never calls install.ps1; Ala runs install.ps1 only with her word.
#
# Logs and captures stay in study/fpv/mod/proof. No temp path is used.
[CmdletBinding()]
param(
    [string]$GameRoot = '',
    [string]$SdkRoot = '',
    [int]$Port = 27067,
    [int]$MinFreeDiskMB = 1024,
    [int]$MinFreeGameDiskMB = 512,
    [int]$MinFreeCommitMB = 6144,
    [int]$MinFreePhysicalMB = 2048,
    [int]$SteamRetrySeconds = 30,
    [int]$ClientWaitSeconds = 240,
    [int]$SettleSeconds = 2,
    [string]$ReceiptTicket = 'T-LARK-0005 agents=blake3:c750f88552edf000c9b36633b2f7cf636b1937c7b3e0defde1a4b7284cd0d680@openlock',
    [string]$ReceiptDoor = 'F:\Documents\systems_orchestration_manager\orchestration-devkit\target\release\devkit-example.exe',
    [string]$ReceiptDoorRoot = 'F:\Documents\systems_orchestration_manager'
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path

if (-not $GameRoot) {
    if ($env:OPENLOCK_GAME) { $GameRoot = $env:OPENLOCK_GAME }
    elseif (Test-Path -LiteralPath 'D:\SteamLibrary\steamapps\common\Deadlock\game\bin\win64\deadlock.exe') { $GameRoot = 'D:\SteamLibrary\steamapps\common\Deadlock' }
    elseif (Test-Path -LiteralPath 'C:\Program Files (x86)\Steam\steamapps\common\Deadlock\game\bin\win64\deadlock.exe') { $GameRoot = 'C:\Program Files (x86)\Steam\steamapps\common\Deadlock' }
    else { $GameRoot = 'D:\SteamLibrary\steamapps\common\Deadlock' }
}
$gameRoot = $GameRoot.TrimEnd('\')
$gameBin = Join-Path $gameRoot 'game\bin\win64'
$deadworksExe = Join-Path $gameBin 'deadworks.exe'
$deadlockExe = Join-Path $gameBin 'deadlock.exe'
$gameinfo = Join-Path $gameRoot 'game\citadel\gameinfo.gi'
$installedVpk = Join-Path $gameRoot 'game\citadel\addons\mods\openlock_fpv\pak01_dir.vpk'
$proofDir = Join-Path $repoRoot 'study\fpv\mod\proof'
$serverLog = Join-Path $proofDir 'live-capture-server.log'
$receiptPath = Join-Path $proofDir 'live-capture.json'
$clientLog = Join-Path $gameRoot 'game\citadel\console.log'
$captureEventsLog = Join-Path $proofDir 'live-capture-events.log'
$bootstrapDir = Join-Path $gameRoot 'game\citadel\deadworks_mods'
$bootstrapVpk = Join-Path $bootstrapDir 'pak01_dir.vpk'
$bootstrapOffVpk = Join-Path $gameRoot 'game\citadel\deadworks_mods_off\pak01_dir.vpk'

function Get-FreeDiskMB {
    param([string]$DriveLetter)
    try {
        $drive = New-Object System.IO.DriveInfo($DriveLetter)
        return [math]::Round($drive.AvailableFreeSpace / 1MB)
    } catch {
        return -1
    }
}

function Get-Preflight {
    $reasons = New-Object System.Collections.Generic.List[string]
    $data = [ordered]@{
        driveCFreeMB = Get-FreeDiskMB 'C'
        gameDrive = ''
        gameDriveFreeMB = -1
        freeCommitMB = -1
        freePhysicalMB = -1
        thresholds = [ordered]@{
            minFreeDiskMB = $MinFreeDiskMB
            minFreeGameDiskMB = $MinFreeGameDiskMB
            minFreeCommitMB = $MinFreeCommitMB
            minFreePhysicalMB = $MinFreePhysicalMB
        }
    }

    try {
        $gameQualifier = (Split-Path -Qualifier $gameRoot).TrimEnd(':')
        $data.gameDrive = $gameQualifier
        $data.gameDriveFreeMB = Get-FreeDiskMB $gameQualifier
    } catch {
        $data.gameDrive = 'C'
        $data.gameDriveFreeMB = $data.driveCFreeMB
    }

    try {
        $os = Get-CimInstance Win32_OperatingSystem -ErrorAction Stop
        $data.freeCommitMB = [math]::Round($os.FreeVirtualMemory / 1KB)
        $data.freePhysicalMB = [math]::Round($os.FreePhysicalMemory / 1KB)
    } catch {
        $reasons.Add('free memory could not be read')
    }

    if ($data.driveCFreeMB -lt $MinFreeDiskMB) {
        $shown = if ($data.driveCFreeMB -lt 0) { 'unreadable' } else { "$($data.driveCFreeMB) MB" }
        $reasons.Add("drive C: free space is $shown (needs $MinFreeDiskMB MB)")
    }
    if ($data.gameDrive -and $data.gameDrive -ne 'C' -and $data.gameDriveFreeMB -lt $MinFreeGameDiskMB) {
        $shown = if ($data.gameDriveFreeMB -lt 0) { 'unreadable' } else { "$($data.gameDriveFreeMB) MB" }
        $reasons.Add("drive $($data.gameDrive): free space is $shown (needs $MinFreeGameDiskMB MB)")
    }
    if ($data.freeCommitMB -ge 0 -and $data.freeCommitMB -lt $MinFreeCommitMB) {
        $reasons.Add("free commit memory is $($data.freeCommitMB) MB (needs $MinFreeCommitMB MB)")
    }
    if ($data.freePhysicalMB -ge 0 -and $data.freePhysicalMB -lt $MinFreePhysicalMB) {
        $reasons.Add("free physical memory is $($data.freePhysicalMB) MB (needs $MinFreePhysicalMB MB)")
    }

    $running = @(Get-Process -Name deadlock,deadworks -ErrorAction SilentlyContinue)
    if ($running.Count -gt 0) {
        $reasons.Add('Deadlock or Deadworks is still running')
    }
    if (-not (Get-Process -Name steam -ErrorAction SilentlyContinue)) {
        $reasons.Add('Steam is not running')
    }
    if (-not (Test-Path -LiteralPath $deadworksExe)) {
        $reasons.Add("deadworks.exe is missing at $deadworksExe")
    }
    if (-not (Test-Path -LiteralPath $deadlockExe)) {
        $reasons.Add("deadlock.exe is missing at $deadlockExe")
    }
    if (-not (Test-Path -LiteralPath $gameinfo)) {
        $reasons.Add("gameinfo.gi is missing at $gameinfo")
    }
    if (-not (Test-Path -LiteralPath $bootstrapVpk) -and -not (Test-Path -LiteralPath $bootstrapOffVpk)) {
        $reasons.Add("the Deadworks client bootstrap VPK is missing at $bootstrapVpk")
    }

    return @{ data = $data; line = ($reasons -join '; ') }
}

$pre = Get-Preflight
if ($pre.line) {
    Write-Output ("REFUSED: " + $pre.line + ". Free drive C: and memory, close Deadlock and Deadworks, keep Steam open, then run the command again.")
    exit 3
}

New-Item -ItemType Directory -Force -Path $proofDir | Out-Null

$receipt = [ordered]@{
    schema = 'openlock.fpv.live-capture/1'
    ticket = 'T-LARK-0005'
    receiptTicket = $ReceiptTicket
    startedAt = (Get-Date).ToString('o')
    finishedAt = $null
    ok = $false
    preflight = $pre.data
    heroSwitch = 'openlock_fpv_hero archer|abrams -> CCitadelPlayerController.SelectHero(Heroes.Orion|Heroes.Atlas)'
    reticle = 'dw_fpv_reticle client convar; host attribute dwv_fpv_reticle remains the overlay attribute'
    mount = 'manual FPV addon VPK under game/citadel/addons/mods/openlock_fpv plus SearchPaths entry; UI.Panel.LoadXml on panel openlock-fpv with file://{resources}/layout/openlock_fpv.xml'
    clientBootstrap = 'game/citadel/deadworks_mods/pak01_dir.vpk'
    clientBootstrapSource = ''
    clientBootstrapCopied = $false
    gameinfoBackup = 'game/citadel/gameinfo.gi.pre-openlock-fpv'
    gameinfoRestored = $false
    gameinfoRestoreSource = ''
    gameinfoRestoreAt = ''
    gameinfoRestoreError = ''
    steamRetryUsed = $false
    steamRetryWaitSeconds = $SteamRetrySeconds
    steamRetryElapsedSeconds = 0
    steamRetrySentAt = ''
    steamRetryOutcome = 'pending'
    logTails = [ordered]@{ server = @(); client = @(); capture = @() }
    logTailFiles = [ordered]@{
        server = 'study/fpv/mod/proof/live-capture-server-tail.log'
        client = 'study/fpv/mod/proof/live-capture-client-tail.log'
        capture = 'study/fpv/mod/proof/live-capture-events.log'
    }
    logTailRedaction = 'home path replaced with <home>'
    captureEvents = @()
    receiptCommit = [ordered]@{ attempted = $false; committed = $false; ticket = $ReceiptTicket; result = ''; error = '' }
    serverCommand = ''
    commands = @()
    addonMountLine = ''
    addonStateLine = ''
    states = @()
    captures = @()
    errors = @()
    serverLog = 'study/fpv/mod/proof/live-capture-server.log'
    receipt = 'study/fpv/mod/proof/live-capture.json'
    python = ''
    pluginDll = ''
    addonVpk = ''
    addonVpkSha256 = ''
    clientCommand = ''
}

function Read-TextShared {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return '' }
    try {
        $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
        try {
            $length = [int]$stream.Length
            if ($length -le 0) { return '' }
            $buffer = New-Object byte[] $length
            $read = 0
            while ($read -lt $length) {
                $n = $stream.Read($buffer, $read, $length - $read)
                if ($n -le 0) { break }
                $read += $n
            }
            return [System.Text.Encoding]::UTF8.GetString($buffer, 0, $read)
        } finally {
            $stream.Dispose()
        }
    } catch {
        return ''
    }
}

function Get-LastNonEmptyLines {
    param([string]$Text, [int]$Count = 4)
    $lines = @($Text -split "`r?`n" | Where-Object { $_.Trim().Length -gt 0 })
    if ($lines.Count -le $Count) { return ($lines -join ' | ') }
    return (($lines[($lines.Count - $Count)..($lines.Count - 1)]) -join ' | ')
}

function Throw-IfServerDead {
    param($Server)
    if ($Server.HasExited) {
        $tail = Get-LastNonEmptyLines (Read-TextShared $serverLog) 5
        throw "the local server exited early: $tail"
    }
    $text = Read-TextShared $serverLog
    if ($text -match 'FATAL ERROR|OUT OF MEMORY') {
        $lines = @($text -split "`r?`n" | Where-Object { $_ -match 'FATAL ERROR|OUT OF MEMORY|Encountered error' })
        throw "the local server refused with: $($lines -join ' | ')"
    }
}

function Wait-LogPattern {
    param([string]$Pattern, [int]$TimeoutSeconds, $Server, [string]$Failure)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        Throw-IfServerDead $Server
        $text = Read-TextShared $serverLog
        $match = [regex]::Match($text, $Pattern)
        if ($match.Success) { return $match.Value }
        Start-Sleep -Milliseconds 300
    }
    throw "$Failure; last server lines: $(Get-LastNonEmptyLines (Read-TextShared $serverLog) 5)"
}

function Get-LastMatch {
    param([string]$Text, [string]$Pattern)
    $matches = [regex]::Matches($Text, $Pattern)
    if ($matches.Count -eq 0) { return $null }
    return $matches[$matches.Count - 1]
}

function Protect-LogText {
    param([string]$Line)
    $clean = $Line
    if ($env:USERPROFILE) {
        $profilePath = [regex]::Escape($env:USERPROFILE)
        $clean = [regex]::Replace($clean, $profilePath, '<home>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    }
    $clean = [regex]::Replace($clean, '[A-Za-z]:[\\/]Users[\\/][^\\/\s]+', '<home>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    return $clean
}

function Get-MarkedLogTail {
    param([string]$Path, [int]$MaxLines = 200)
    $marked = New-Object System.Collections.Generic.List[string]
    if (-not (Test-Path -LiteralPath $Path)) { return @() }
    try {
        $text = Read-TextShared $Path
        $all = @($text -split "`r?`n")
        if ($all.Count -gt $MaxLines) { $all = $all[($all.Count - $MaxLines)..($all.Count - 1)] }
        foreach ($line in $all) {
            $safe = Protect-LogText $line
            $marks = New-Object System.Collections.Generic.List[string]
            if ($safe -match '(?i)\bready\b') { $marks.Add('ready') }
            if ($safe -match '(?i)connect') { $marks.Add('connect') }
            if ($safe -match '(?i)capture') { $marks.Add('capture') }
            if ($marks.Count -gt 0) {
                $marked.Add(('[' + ($marks -join ',') + '] ' + $safe))
            } else {
                $marked.Add($safe)
            }
        }
    } catch { }
    return $marked.ToArray()
}

function Write-LogTail {
    param([string]$Path, [string[]]$Lines)
    try {
        [System.IO.File]::WriteAllText($Path, (($Lines -join "`r`n") + "`r`n"), (New-Object System.Text.UTF8Encoding($false)))
    } catch { }
}

function Restore-Gameinfo {
    $backup = "$gameinfo.pre-openlock-fpv"
    $at = (Get-Date).ToString('o')
    if (-not (Test-Path -LiteralPath $backup)) {
        return @{ restored = $false; source = ''; at = $at; error = '' }
    }
    try {
        $before = (Get-FileHash -LiteralPath $backup -Algorithm SHA256).Hash.ToLowerInvariant()
        Copy-Item -LiteralPath $backup -Destination $gameinfo -Force
        $after = (Get-FileHash -LiteralPath $gameinfo -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($before -ne $after) {
            return @{ restored = $false; source = 'game/citadel/gameinfo.gi.pre-openlock-fpv'; at = $at; error = 'hash mismatch after restore' }
        }
        return @{ restored = $true; source = 'game/citadel/gameinfo.gi.pre-openlock-fpv'; at = $at; error = '' }
    } catch {
        return @{ restored = $false; source = 'game/citadel/gameinfo.gi.pre-openlock-fpv'; at = $at; error = $_.Exception.Message }
    }
}

function Commit-LiveReceipt {
    param([bool]$Ok)
    $result = @{ attempted = $true; committed = $false; ticket = $ReceiptTicket; result = ''; error = '' }
    if (-not (Test-Path -LiteralPath $ReceiptDoor)) {
        $result.error = "door missing at $ReceiptDoor"
        return $result
    }
    $keyA = Join-Path $ReceiptDoorRoot 'keys\release-a.key'
    $keyB = Join-Path $ReceiptDoorRoot 'keys\release-b.key'
    if (-not (Test-Path -LiteralPath $keyA) -or -not (Test-Path -LiteralPath $keyB)) {
        $result.error = 'door keys are missing'
        return $result
    }
    $stages = @(
        'study/fpv/mod/proof/live-capture.json',
        'study/fpv/mod/proof/live-capture-server.log',
        'study/fpv/mod/proof/live-capture-server-tail.log',
        'study/fpv/mod/proof/live-capture-client-tail.log',
        'study/fpv/mod/proof/live-capture-events.log',
        'study/fpv/mod/proof/live-archer-centre.png',
        'study/fpv/mod/proof/live-archer-lowered.png',
        'study/fpv/mod/proof/live-abrams-centre.png',
        'study/fpv/mod/proof/live-abrams-lowered.png'
    ) | Where-Object { Test-Path -LiteralPath (Join-Path $repoRoot $_) } | Select-Object -Unique
    $message = if ($Ok) { 'Record live FPV capture receipt with four captures' } else { 'Record failed live FPV capture receipt with refusal evidence' }
    $baseArgs = @('commit', '--path', $repoRoot, '--ticket', $ReceiptTicket, '--message', $message, '--name', 'Lark', '--email', 'lark@family')
    foreach ($stage in $stages) { $baseArgs += @('--stage', $stage) }
    $claimOut = (& $ReceiptDoor @baseArgs 2>&1 | Out-String)
    $claimJson = $null
    try { $claimJson = $claimOut | ConvertFrom-Json } catch { }
    if (-not $claimJson -or -not $claimJson.claim) {
        $result.error = 'the door returned no commit claim'
        return $result
    }
    $claimPath = Join-Path $proofDir 'live-capture-claim.txt'
    $envelopePath = Join-Path $proofDir 'live-capture-envelope.json'
    [System.IO.File]::WriteAllText($claimPath, [string]$claimJson.claim, (New-Object System.Text.UTF8Encoding($false)))
    $signOut = (& $ReceiptDoor 'envelope' 'sign' $claimPath $keyA $keyB 2>&1 | Out-String)
    if ($LASTEXITCODE -ne 0) {
        $result.error = 'the door refused to sign the claim'
        return $result
    }
    [System.IO.File]::WriteAllText($envelopePath, $signOut, (New-Object System.Text.UTF8Encoding($false)))
    $commitOut = (& $ReceiptDoor @baseArgs '--proof' $envelopePath 2>&1 | Out-String)
    $commitCode = $LASTEXITCODE
    $resultPath = Join-Path $proofDir 'live-capture-commit.json'
    [System.IO.File]::WriteAllText($resultPath, $commitOut, (New-Object System.Text.UTF8Encoding($false)))
    $result.committed = ($commitCode -eq 0)
    $result.result = if ($commitCode -eq 0) { 'study/fpv/mod/proof/live-capture-commit.json' } else { "door exit $commitCode; see study/fpv/mod/proof/live-capture-commit.json" }
    if ($commitCode -ne 0) { $result.error = 'the door commit was refused' }
    return $result
}

function Wait-FpvHero {
    param([string]$Hero, [int]$TimeoutSeconds, $Server)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        Throw-IfServerDead $Server
        $text = Read-TextShared $serverLog
        $match = Get-LastMatch $text '\[openlock-fpv\] state slot=(\d+) hero=([a-z0-9_]+) reticle=([a-z]+) pawn=ready'
        if ($match -and $match.Groups[2].Value -eq $Hero) {
            return $match.Value
        }
        Start-Sleep -Milliseconds 300
    }
    $last = Get-LastMatch (Read-TextShared $serverLog) '\[openlock-fpv\] state slot=\d+ hero=[a-z0-9_]+ reticle=[a-z]+ pawn=ready'
    $lastLine = if ($last) { $last.Value } else { 'none' }
    throw "the plugin did not spawn hero=$Hero within $TimeoutSeconds seconds (last state: $lastLine)"
}

function Wait-FpvState {
    param([string]$Hero, [string]$Reticle, [int]$TimeoutSeconds, $Server)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        Throw-IfServerDead $Server
        $text = Read-TextShared $serverLog
        $match = Get-LastMatch $text '\[openlock-fpv\] state slot=(\d+) hero=([a-z0-9_]+) reticle=([a-z]+) pawn=ready'
        if ($match -and $match.Groups[2].Value -eq $Hero -and $match.Groups[3].Value -eq $Reticle) {
            return $match.Value
        }
        Start-Sleep -Milliseconds 300
    }
    $last = Get-LastMatch (Read-TextShared $serverLog) '\[openlock-fpv\] state slot=\d+ hero=[a-z0-9_]+ reticle=[a-z]+ pawn=ready'
    $lastLine = if ($last) { $last.Value } else { 'none' }
    throw "the plugin did not reach hero=$Hero reticle=$Reticle within $TimeoutSeconds seconds (last state: $lastLine)"
}

function Resolve-Python {
    $candidates = New-Object System.Collections.Generic.List[string]
    if ($env:OPENLOCK_PYTHON) { $candidates.Add($env:OPENLOCK_PYTHON) }
    foreach ($name in @('python', 'python3')) {
        $cmd = Get-Command $name -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($cmd) { $candidates.Add($cmd.Source) }
    }
    if ($env:USERPROFILE) { $candidates.Add((Join-Path $env:USERPROFILE 'AppData\Local\Programs\GIMP 3\bin\python.exe')) }
    $candidates.Add('C:\Python313\python.exe')
    $candidates.Add('C:\Python312\python.exe')
    foreach ($candidate in $candidates) {
        if (-not $candidate -or -not (Test-Path -LiteralPath $candidate)) { continue }
        $out = & $candidate -c "print('ok')" 2>$null
        if ($LASTEXITCODE -eq 0 -and ($out -join '') -match 'ok') { return $candidate }
    }
    throw 'Python was not found; set OPENLOCK_PYTHON to a working python.exe.'
}

function Ensure-PluginDll {
    $proj = Join-Path $repoRoot 'study\fpv\mod\plugin\OpenlockFpv.csproj'
    $outDll = Join-Path $repoRoot 'study\fpv\mod\plugin\bin\Release\net10.0\OpenlockFpv.dll'
    $targetDir = Join-Path $gameBin 'managed\plugins'
    $targetDll = Join-Path $targetDir 'OpenlockFpv.dll'
    $dotnet = $env:OPENLOCK_DOTNET
    if (-not $dotnet) {
        $cmd = Get-Command dotnet -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($cmd) { $dotnet = $cmd.Source }
    }
    if ($dotnet) {
        $buildLog = Join-Path $proofDir 'live-capture-build.log'
        $buildOut = & $dotnet build -c Release $proj "-p:DeadworksDir=$gameBin" --nologo -v minimal 2>&1
        $buildCode = $LASTEXITCODE
        [System.IO.File]::WriteAllLines($buildLog, [string[]]@($buildOut), (New-Object System.Text.UTF8Encoding($false)))
        if ($buildCode -ne 0) {
            throw "the FPV plugin build failed with exit code $buildCode; see study/fpv/mod/proof/live-capture-build.log"
        }
        if (-not (Test-Path -LiteralPath $outDll)) { throw "the FPV plugin build wrote no DLL at $outDll" }
        New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
        Copy-Item -LiteralPath $outDll -Destination $targetDll -Force
    }
    if (-not (Test-Path -LiteralPath $targetDll)) {
        throw "OpenlockFpv.dll is not installed at $targetDll and dotnet is not available"
    }
    return $targetDll
}

function Compile-And-PackFpvAddon {
    param([string]$Python)
    $fpvMod = Join-Path $repoRoot 'study\fpv\mod'
    $fpvBuild = Join-Path $repoRoot 'dist\openlock_fpv'
    $fpvVpk = Join-Path $fpvBuild 'pak01_dir.vpk'
    $compileLog = Join-Path $proofDir 'live-capture-compile.log'
    $compileErr = Join-Path $proofDir 'live-capture-compile.err.log'
    $prepareLog = Join-Path $proofDir 'live-capture-prepare.log'
    $sdkCandidates = New-Object System.Collections.Generic.List[string]
    if ($SdkRoot) { $sdkCandidates.Add($SdkRoot) }
    if ($env:OPENLOCK_SDK) { $sdkCandidates.Add($env:OPENLOCK_SDK) }
    $profileCandidates = @()
    if ($env:USERPROFILE) {
        $profileCandidates += (Join-Path $env:USERPROFILE 'Downloads\Reduced_CSDK_13')
        $profileCandidates += (Join-Path $env:USERPROFILE 'Downloads\Reduced_CSDK_12')
        $profileCandidates += (Join-Path $env:USERPROFILE 'Documents\Documents\Reduced_CSDK_12')
    }
    foreach ($candidate in ($profileCandidates + @(
        'C:\Program Files (x86)\Steam\steamapps\content\app_1422450\depot_1422456',
        'F:\Downloaded Files\CSwin64',
        'F:\Downloaded Files\CSwin64_build_10924',
        $gameRoot
    ))) {
        if ($candidate) { $sdkCandidates.Add($candidate) }
    }

    $notes = New-Object System.Collections.Generic.List[string]
    $built = $false
    foreach ($sdk in $sdkCandidates) {
        $compiler = Join-Path $sdk 'game\bin\win64\resourcecompiler.exe'
        if (-not (Test-Path -LiteralPath $compiler)) { continue }
        $notes.Add("trying SDK $sdk")
        $content = Join-Path $sdk 'content\citadel_addons\openlock_fpv'
        $sdkBuilt = Join-Path $sdk 'game\citadel_addons\openlock_fpv'
        if (Test-Path -LiteralPath $content) { Remove-Item -LiteralPath $content -Recurse -Force }
        if (Test-Path -LiteralPath $sdkBuilt) { Remove-Item -LiteralPath $sdkBuilt -Recurse -Force }
        foreach ($sub in @('panorama\layout', 'panorama\scripts', 'panorama\styles')) {
            New-Item -ItemType Directory -Force -Path (Join-Path $content $sub) | Out-Null
        }
        Copy-Item (Join-Path $fpvMod 'panorama\layout\openlock_fpv.xml') (Join-Path $content 'panorama\layout') -Force
        Copy-Item (Join-Path $fpvMod 'panorama\scripts\openlock_fpv_viewmodel.js') (Join-Path $content 'panorama\scripts') -Force
        Copy-Item (Join-Path $fpvMod 'panorama\scripts\openlock_fpv_hud.js') (Join-Path $content 'panorama\scripts') -Force
        Copy-Item (Join-Path $fpvMod 'panorama\styles\openlock_fpv.css') (Join-Path $content 'panorama\styles') -Force
        Copy-Item (Join-Path $fpvMod 'data\hero-heights.js') (Join-Path $content 'panorama\scripts\openlock_fpv_heights.js') -Force

        $inputs = @(
            'panorama\layout\openlock_fpv.xml',
            'panorama\scripts\openlock_fpv_viewmodel.js',
            'panorama\scripts\openlock_fpv_hud.js',
            'panorama\scripts\openlock_fpv_heights.js',
            'panorama\styles\openlock_fpv.css'
        ) | ForEach-Object { (Join-Path $content $_).Replace('\', '/') }
        $compileArgs = '-f -nop4 -DANGER_MODE_ignore_schema_mismatches -game "' +
            (Join-Path $sdk 'game\citadel') + '" -i ' + ($inputs -join ' ')
        $compileProcess = Start-Process -FilePath $compiler -ArgumentList $compileArgs -WorkingDirectory $sdk -Wait -PassThru -NoNewWindow -RedirectStandardOutput $compileLog -RedirectStandardError $compileErr
        $notes.Add("SDK $sdk exit $($compileProcess.ExitCode)")
        if ($compileProcess.ExitCode -ne 0) { continue }

        $required = @(
            'panorama\layout\openlock_fpv.vxml_c',
            'panorama\scripts\openlock_fpv_viewmodel.vjs_c',
            'panorama\scripts\openlock_fpv_hud.vjs_c',
            'panorama\scripts\openlock_fpv_heights.vjs_c',
            'panorama\styles\openlock_fpv.vcss_c'
        )
        $missing = @($required | Where-Object { -not (Test-Path -LiteralPath (Join-Path $sdkBuilt $_)) })
        if ($missing.Count -gt 0) {
            $notes.Add("SDK $sdk wrote no $($missing -join ', ')")
            continue
        }

        if (Test-Path -LiteralPath $fpvBuild) { Remove-Item -LiteralPath $fpvBuild -Recurse -Force }
        New-Item -ItemType Directory -Force -Path $fpvBuild | Out-Null
        Copy-Item (Join-Path $sdkBuilt 'panorama') (Join-Path $fpvBuild 'panorama') -Recurse -Force
        Copy-Item (Join-Path $fpvMod 'panorama\layout\openlock_fpv.xml') (Join-Path $fpvBuild 'panorama\layout\openlock_fpv.xml') -Force
        if (Test-Path -LiteralPath $fpvVpk) { Remove-Item -LiteralPath $fpvVpk -Force }
        $packOut = & $Python (Join-Path $repoRoot 'tools\pack_vpk.py') $fpvBuild $fpvVpk 2>&1
        $packCode = $LASTEXITCODE
        $notes.Add("pack exit ${packCode}: $($packOut -join ' ')")
        if ($packCode -eq 0 -and (Test-Path -LiteralPath $fpvVpk)) {
            $built = $true
            break
        }
    }
    [System.IO.File]::WriteAllLines($prepareLog, [string[]]@($notes), (New-Object System.Text.UTF8Encoding($false)))
    if (-not $built) {
        throw 'the FPV addon did not compile or pack; see study/fpv/mod/proof/live-capture-prepare.log and live-capture-compile.log'
    }

    $head = [System.IO.File]::ReadAllBytes($fpvVpk)
    if ($head.Length -lt 12 -or $head[0] -ne 0x34 -or $head[1] -ne 0x12 -or $head[2] -ne 0xAA -or $head[3] -ne 0x55) {
        throw 'the packed FPV addon VPK has a bad header'
    }
    return $fpvVpk
}

function Ensure-FpvAddon {
    param([string]$Python)
    $fpvMod = Join-Path $repoRoot 'study\fpv\mod'
    $sourceFiles = @(
        'panorama\layout\openlock_fpv.xml',
        'panorama\scripts\openlock_fpv_viewmodel.js',
        'panorama\scripts\openlock_fpv_hud.js',
        'panorama\styles\openlock_fpv.css',
        'data\hero-heights.js'
    )
    $newest = [datetime]::MinValue
    foreach ($rel in $sourceFiles) {
        $item = Get-Item -LiteralPath (Join-Path $fpvMod $rel)
        if ($item.LastWriteTimeUtc -gt $newest) { $newest = $item.LastWriteTimeUtc }
    }

    $needBuild = $true
    if (Test-Path -LiteralPath $installedVpk) {
        $installedTime = (Get-Item -LiteralPath $installedVpk).LastWriteTimeUtc
        if ($installedTime -ge $newest) { $needBuild = $false }
    }

    if ($needBuild) {
        $vpk = Compile-And-PackFpvAddon -Python $Python
        $targetDir = Split-Path -Parent $installedVpk
        New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
        Copy-Item -LiteralPath $vpk -Destination $installedVpk -Force
    }
    if (-not (Test-Path -LiteralPath $installedVpk)) { throw "the FPV addon VPK is missing at $installedVpk" }
    $builtHash = (Get-FileHash -LiteralPath $installedVpk -Algorithm SHA256).Hash
    return $builtHash
}

function Ensure-ClientBootstrap {
    if (Test-Path -LiteralPath $bootstrapVpk) {
        return @{ path = $bootstrapVpk; source = 'game/citadel/deadworks_mods/pak01_dir.vpk'; copied = $false }
    }
    if (-not (Test-Path -LiteralPath $bootstrapOffVpk)) {
        throw "the Deadworks client bootstrap VPK is missing at $bootstrapVpk and $bootstrapOffVpk"
    }
    New-Item -ItemType Directory -Force -Path $bootstrapDir | Out-Null
    Copy-Item -LiteralPath $bootstrapOffVpk -Destination $bootstrapVpk -Force
    return @{ path = $bootstrapVpk; source = 'game/citadel/deadworks_mods_off/pak01_dir.vpk'; copied = $true }
}

function Ensure-AddonSearchPath {
    if (-not (Test-Path -LiteralPath $gameinfo)) { throw "gameinfo.gi is missing at $gameinfo" }
    $bytes = [System.IO.File]::ReadAllBytes($gameinfo)
    $hadBom = ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)
    $text = [System.Text.Encoding]::UTF8.GetString($bytes)
    if ($hadBom) { $text = $text.TrimStart([char]0xFEFF) }
    $lines = New-Object System.Collections.Generic.List[string]
    foreach ($line in ($text -split "`r?`n")) { $lines.Add($line) }

    $searchAt = -1
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match '^\s*SearchPaths\s*$') { $searchAt = $i; break }
    }
    if ($searchAt -lt 0) { throw "Could not find a SearchPaths block in '$gameinfo'." }
    $braceAt = -1
    for ($i = $searchAt + 1; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match '^\s*\{\s*$') { $braceAt = $i; break }
        if ($lines[$i] -match '^\s*\}\s*$') { break }
    }
    if ($braceAt -lt 0) { throw "Could not find the opening brace of SearchPaths in '$gameinfo'." }

    $changed = $false
    $deadworksEntries = @(
        @{ Pattern = '^\s*Game\s+citadel/deadworks_mods\s*$'; Line = "`t`t`tGame`t`tcitadel/deadworks_mods" },
        @{ Pattern = '^\s*addonroot\s+citadel/deadworks_addons\s*$'; Line = "`t`t`taddonroot`t`tcitadel/deadworks_addons" }
    )
    $insertAt = $braceAt + 1
    foreach ($entry in $deadworksEntries) {
        $exists = $false
        foreach ($line in $lines) { if ($line -match $entry.Pattern) { $exists = $true; break } }
        if (-not $exists) {
            $lines.Insert($insertAt, $entry.Line)
            $insertAt++
            $changed = $true
        }
    }

    $hasFpv = $false
    foreach ($line in $lines) {
        if ($line -match '^\s*Game\s+citadel/addons/mods/openlock_fpv\s*$') { $hasFpv = $true; break }
    }
    if (-not $hasFpv) {
        $fpvAt = -1
        for ($i = 0; $i -lt $lines.Count; $i++) {
            if ($lines[$i] -match '^\s*Game\s+citadel/addons\s*$') { $fpvAt = $i + 1; break }
        }
        if ($fpvAt -lt 0) { $fpvAt = $braceAt + 1 }
        $lines.Insert($fpvAt, "`t`t`tGame`t`tcitadel/addons/mods/openlock_fpv")
        $changed = $true
    }

    $configEntries = @(
        @{ Key = 'Mod'; Path = 'citadel' },
        @{ Key = 'Write'; Path = 'citadel' },
        @{ Key = 'Mod'; Path = 'core' },
        @{ Key = 'Write'; Path = 'core' }
    )
    $configAt = -1
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match '^\s*Game\s+citadel/addons/mods/openlock_fpv\s*$') { $configAt = $i + 1; break }
    }
    if ($configAt -lt 0) { $configAt = $braceAt + 1 }
    foreach ($config in $configEntries) {
        $pattern = '^\s*' + [regex]::Escape($config.Key) + '\s+' + [regex]::Escape($config.Path) + '\s*$'
        $exists = $false
        foreach ($line in $lines) { if ($line -match $pattern) { $exists = $true; break } }
        if (-not $exists) {
            $lines.Insert($configAt, "`t`t`t$($config.Key)`t`t$($config.Path)")
            $configAt++
            $changed = $true
        }
    }

    if ($changed) {
        $backup = "$gameinfo.pre-openlock-fpv"
        if (-not (Test-Path -LiteralPath $backup)) { Copy-Item -LiteralPath $gameinfo -Destination $backup -Force }
        [System.IO.File]::WriteAllText($gameinfo, (($lines -join "`r`n").TrimEnd() + "`r`n"), (New-Object System.Text.UTF8Encoding($false)))
    }

    $check = [System.IO.File]::ReadAllBytes($gameinfo)
    if ($check.Length -ge 3 -and $check[0] -eq 0xEF -and $check[1] -eq 0xBB -and $check[2] -eq 0xBF) {
        throw 'gameinfo.gi has a UTF-8 BOM; Deadlock cannot parse that.'
    }
    return $gameinfo
}

function Install-ServerProcessType {
    Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;

public sealed class OpenlockServerProcess : IDisposable {
    private Process _process;
    private StreamWriter _log;
    private readonly object _gate = new object();

    public bool HasExited {
        get { try { return _process.HasExited; } catch { return true; } }
    }

    public OpenlockServerProcess(string exe, string args, string workDir, string logPath) {
        _log = new StreamWriter(new FileStream(logPath, FileMode.Create, FileAccess.Write, FileShare.ReadWrite), new UTF8Encoding(false));
        _log.AutoFlush = true;
        ProcessStartInfo psi = new ProcessStartInfo(exe, args);
        psi.WorkingDirectory = workDir;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardInput = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        _process = new Process();
        _process.StartInfo = psi;
        _process.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) {
            if (e.Data != null) Write(e.Data);
        };
        _process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) {
            if (e.Data != null) Write("[stderr] " + e.Data);
        };
        _process.Start();
        _process.BeginOutputReadLine();
        _process.BeginErrorReadLine();
    }

    private void Write(string line) {
        lock (_gate) {
            try { _log.WriteLine(line); } catch { }
        }
    }

    public void Send(string line) {
        lock (_gate) {
            _process.StandardInput.WriteLine(line);
            _process.StandardInput.Flush();
        }
    }

    public void Stop() {
        try {
            if (!_process.HasExited) {
                try { Send("quit"); } catch { }
                if (!_process.WaitForExit(10000)) {
                    try { _process.Kill(); } catch { }
                    try { _process.WaitForExit(5000); } catch { }
                }
            }
        } catch { }
    }

    public void Dispose() {
        try { lock (_gate) { _log.Dispose(); } } catch { }
    }
}
'@
}

function Install-CaptureType {
    Add-Type -AssemblyName System.Drawing
    Add-Type -ReferencedAssemblies 'System.Drawing' -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading;

public static class OpenlockCapture {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern bool GetClientRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] private static extern bool ClientToScreen(IntPtr hWnd, ref POINT point);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hWnd, int command);
    [DllImport("user32.dll")] private static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] private static extern bool PrintWindow(IntPtr hWnd, IntPtr hdc, uint flags);

    public static void MakeDpiAware() { try { SetProcessDPIAware(); } catch { } }

    public static IntPtr FindWindow(int pid) {
        IntPtr best = IntPtr.Zero;
        int bestArea = 0;
        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
            uint owner;
            GetWindowThreadProcessId(hWnd, out owner);
            if (owner != (uint)pid || !IsWindowVisible(hWnd)) return true;
            RECT rect;
            if (!GetClientRect(hWnd, out rect)) return true;
            int area = (rect.Right - rect.Left) * (rect.Bottom - rect.Top);
            if (area > bestArea) { bestArea = area; best = hWnd; }
            return true;
        }, IntPtr.Zero);
        return best;
    }

    private static bool IsMostlyBlack(Bitmap bitmap) {
        long sum = 0;
        int count = 0;
        for (int y = 0; y < bitmap.Height; y += 24) {
            for (int x = 0; x < bitmap.Width; x += 24) {
                Color c = bitmap.GetPixel(x, y);
                sum += c.R + c.G + c.B;
                count++;
            }
        }
        if (count == 0) return true;
        return sum / (count * 3) < 3;
    }

    public static string CaptureClient(IntPtr hWnd, string path) {
        if (hWnd == IntPtr.Zero) throw new Exception("game client window was not found");
        ShowWindow(hWnd, 9);
        SetForegroundWindow(hWnd);
        Thread.Sleep(500);
        RECT rect;
        if (!GetClientRect(hWnd, out rect)) throw new Exception("could not read the game client rectangle");
        POINT origin = new POINT();
        origin.X = 0;
        origin.Y = 0;
        ClientToScreen(hWnd, ref origin);
        int width = rect.Right - rect.Left;
        int height = rect.Bottom - rect.Top;
        if (width < 64 || height < 64) throw new Exception("game client window is too small: " + width + "x" + height);

        Bitmap shot = new Bitmap(width, height, PixelFormat.Format32bppArgb);
        using (Graphics graphics = Graphics.FromImage(shot)) {
            graphics.CopyFromScreen(origin.X, origin.Y, 0, 0, new Size(width, height), CopyPixelOperation.SourceCopy);
        }
        if (IsMostlyBlack(shot)) {
            Bitmap fallback = new Bitmap(width, height, PixelFormat.Format32bppArgb);
            try {
                using (Graphics graphics = Graphics.FromImage(fallback)) {
                    IntPtr hdc = graphics.GetHdc();
                    try { PrintWindow(hWnd, hdc, 2); } finally { graphics.ReleaseHdc(hdc); }
                }
                if (!IsMostlyBlack(fallback)) {
                    shot.Dispose();
                    shot = fallback;
                    fallback = null;
                }
            } catch {
            } finally {
                if (fallback != null) fallback.Dispose();
            }
        }
        shot.Save(path, ImageFormat.Png);
        shot.Dispose();
        return width + "x" + height;
    }
}
'@
}

$server = $null
$clientProc = $null
$startedClient = $false
$steamAttempted = $false
$errorText = ''
$addonHash = ''

New-Item -ItemType Directory -Force -Path $proofDir | Out-Null
try {
    [System.IO.File]::WriteAllText($captureEventsLog, '', (New-Object System.Text.UTF8Encoding($false)))
} catch { }

try {
    $python = Resolve-Python
    $receipt.python = $python
    $pluginDll = Ensure-PluginDll
    $receipt.pluginDll = 'game/bin/win64/managed/plugins/OpenlockFpv.dll'
    $addonHash = Ensure-FpvAddon -Python $python
    $receipt.addonVpk = 'game/citadel/addons/mods/openlock_fpv/pak01_dir.vpk'
    $receipt.addonVpkSha256 = $addonHash.ToLowerInvariant()
    $bootstrap = Ensure-ClientBootstrap
    $receipt.clientBootstrapSource = $bootstrap.source
    $receipt.clientBootstrapCopied = [bool]$bootstrap.copied
    Ensure-AddonSearchPath | Out-Null

    Install-ServerProcessType
    Install-CaptureType

    $serverArgs = "-dedicated -console -dev -insecure -allow_no_lobby_connect -nomaster " +
        "+tv_citadel_auto_record 0 +spec_replay_enable 0 +tv_enable 0 " +
        "+citadel_upload_replay_enabled 0 +hostport $Port +map dl_midtown"
    $receipt.serverCommand = "deadworks.exe $serverArgs"
    $server = New-Object OpenlockServerProcess($deadworksExe, $serverArgs, $gameBin, $serverLog)
    Wait-LogPattern '\[PluginLoader\] Loaded plugin: openlock-fpv' 90 $server 'the local server did not load openlock-fpv' | Out-Null
    Wait-LogPattern 'Spawn Server: dl_midtown' 180 $server 'the local server did not reach dl_midtown' | Out-Null

    $server.Send('openlock_fpv status')
    $receipt.commands += 'openlock_fpv status'
    Wait-LogPattern '\[openlock-fpv\] enabled=' 180 $server 'the openlock-fpv status command did not answer' | Out-Null

    $clientStart = Get-Date
    $clientArgs = "-steam -console -condebug +connect 127.0.0.1:$Port"
    $clientProc = Start-Process -FilePath $deadlockExe -ArgumentList $clientArgs -WorkingDirectory $gameBin -PassThru
    $startedClient = $true
    $receipt.clientCommand = "deadlock.exe $clientArgs"

    $deadline = (Get-Date).AddSeconds($ClientWaitSeconds)
    $mounted = $false
    while ((Get-Date) -lt $deadline) {
        Throw-IfServerDead $server
        if ($clientProc.HasExited) { throw 'the game client exited before the overlay mounted' }
        $text = Read-TextShared $serverLog
        $mountMatch = Get-LastMatch $text '\[openlock-fpv\] overlay mount requested panel=openlock-fpv layout=file://\{resources\}/layout/openlock_fpv\.xml mount=UI\.Panel\.LoadXml slot=(\d+)'
        $stateMatch = Get-LastMatch $text '\[openlock-fpv\] overlay addon state=(\w+) panel=openlock-fpv slot=(\d+)'
        if ($stateMatch) {
            $stateValue = $stateMatch.Groups[1].Value
            if ($stateValue -eq 'Failed') { throw 'the client reported Failed while mounting the openlock-fpv addon' }
            if ($stateValue -eq 'Ready') {
                $mounted = $true
                if ($mountMatch) { $receipt.addonMountLine = $mountMatch.Value }
                $receipt.addonStateLine = $stateMatch.Value
                $receipt.steamRetryOutcome = if ($steamAttempted) { 'mounted-after-retry' } else { 'not-needed' }
                break
            }
        }
        if (-not $steamAttempted -and ((Get-Date) - $clientStart).TotalSeconds -ge $SteamRetrySeconds) {
            $receipt.steamRetryElapsedSeconds = [math]::Round(((Get-Date) - $clientStart).TotalSeconds, 1)
            try { Start-Process "steam://connect/127.0.0.1:$Port" -ErrorAction Stop | Out-Null } catch { }
            $receipt.commands += "steam://connect/127.0.0.1:$Port"
            $steamAttempted = $true
            $receipt.steamRetryUsed = $true
            $receipt.steamRetrySentAt = (Get-Date).ToString('o')
        }
        Start-Sleep -Milliseconds 500
    }
    if (-not $mounted) {
        $receipt.steamRetryOutcome = if ($steamAttempted) { 'failed-after-retry' } else { 'failed-before-retry' }
        throw "the client did not connect and mount openlock-fpv within $ClientWaitSeconds seconds"
    }

    $shots = @(
        @{ hero = 'archer'; reticle = 'centre'; file = 'live-archer-centre.png' },
        @{ hero = 'archer'; reticle = 'lowered'; file = 'live-archer-lowered.png' },
        @{ hero = 'abrams'; reticle = 'centre'; file = 'live-abrams-centre.png' },
        @{ hero = 'abrams'; reticle = 'lowered'; file = 'live-abrams-lowered.png' }
    )
    $currentHero = ''
    foreach ($shot in $shots) {
        if ($currentHero -ne $shot.hero) {
            $server.Send("openlock_fpv_hero $($shot.hero)")
            $receipt.commands += "openlock_fpv_hero $($shot.hero)"
            $currentHero = $shot.hero
            Wait-FpvHero -Hero $shot.hero -TimeoutSeconds 90 -Server $server | Out-Null
        }
        $server.Send("dw_fpv_reticle $($shot.reticle)")
        $receipt.commands += "dw_fpv_reticle $($shot.reticle)"
        $stateLine = Wait-FpvState -Hero $shot.hero -Reticle $shot.reticle -TimeoutSeconds 30 -Server $server
        Start-Sleep -Seconds $SettleSeconds
        $window = [OpenlockCapture]::FindWindow($clientProc.Id)
        if ($window -eq [IntPtr]::Zero) { throw 'the game client window was not found for capture' }
        $target = Join-Path $proofDir $shot.file
        if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Force }
        $dims = [OpenlockCapture]::CaptureClient($window, $target)
        if (-not (Test-Path -LiteralPath $target)) { throw "the capture was not written at $target" }
        $bytes = [System.IO.File]::ReadAllBytes($target)
        $hash = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant()
        $parts = $dims -split 'x'
        $receipt.captures += [ordered]@{
            hero = $shot.hero
            reticle = $shot.reticle
            file = "study/fpv/mod/proof/$($shot.file)"
            bytes = $bytes.Length
            sha256 = $hash
            width = [int]$parts[0]
            height = [int]$parts[1]
            state = $stateLine
            capturedAt = (Get-Date).ToString('o')
        }
        $receipt.states += $stateLine
        $eventLine = "[capture] hero=$($shot.hero) reticle=$($shot.reticle) file=study/fpv/mod/proof/$($shot.file) size=$($parts[0])x$($parts[1]) bytes=$($bytes.Length) sha256=$hash"
        $receipt.captureEvents += $eventLine
        try { [System.IO.File]::AppendAllText($captureEventsLog, $eventLine + "`r`n", (New-Object System.Text.UTF8Encoding($false))) } catch { }
    }

    if ($receipt.captures.Count -ne $shots.Count) {
        $receipt.steamRetryOutcome = if ($steamAttempted -and $receipt.steamRetryOutcome -eq 'pending') { 'failed-after-retry' } else { $receipt.steamRetryOutcome }
        throw "only $($receipt.captures.Count) of $($shots.Count) live captures completed"
    }
    $receipt.ok = $true
} catch {
    $errorText = $_.Exception.Message
    if (-not $errorText) { $errorText = 'unknown capture error' }
    $receipt.errors += $errorText
    if ($receipt.steamRetryOutcome -eq 'pending') {
        $receipt.steamRetryOutcome = if ($steamAttempted) { 'failed-after-retry' } else { 'failed-before-retry' }
    }
} finally {
    if ($startedClient -and $clientProc) {
        try { if (-not $clientProc.HasExited) { Stop-Process -Id $clientProc.Id -Force -ErrorAction SilentlyContinue } } catch { }
    }
    if ($server) {
        try { $server.Stop() } catch { }
        try { $server.Dispose() } catch { }
    }
    $restore = Restore-Gameinfo
    $receipt.gameinfoRestored = [bool]$restore.restored
    $receipt.gameinfoRestoreSource = $restore.source
    $receipt.gameinfoRestoreAt = $restore.at
    $receipt.gameinfoRestoreError = $restore.error
    $serverTail = @(Get-MarkedLogTail $serverLog 200)
    $clientTail = @(Get-MarkedLogTail $clientLog 200)
    $captureTail = @(Get-MarkedLogTail $captureEventsLog 200)
    $receipt.logTails = [ordered]@{ server = $serverTail; client = $clientTail; capture = $captureTail }
    Write-LogTail (Join-Path $proofDir 'live-capture-server-tail.log') $serverTail
    Write-LogTail (Join-Path $proofDir 'live-capture-client-tail.log') $clientTail
    Write-LogTail (Join-Path $proofDir 'live-capture-events.log') $captureTail
    $receipt.receiptCommit.attempted = $true
    $receipt.finishedAt = (Get-Date).ToString('o')
    try {
        [System.IO.File]::WriteAllText($receiptPath, ($receipt | ConvertTo-Json -Depth 12) + "`n", (New-Object System.Text.UTF8Encoding($false)))
    } catch { }
}

$commit = Commit-LiveReceipt -Ok ([bool]$receipt.ok)
if ($commit.committed) {
    Write-Output "RECEIPT COMMIT OK: study/fpv/mod/proof/live-capture-commit.json"
} else {
    Write-Output "RECEIPT COMMIT FAILED: $($commit.error)"
}

if ($receipt.ok) {
    Write-Output "CAPTURE OK: $($receipt.captures.Count) live captures written to study/fpv/mod/proof; receipt study/fpv/mod/proof/live-capture.json"
    foreach ($capture in $receipt.captures) {
        Write-Output "  $($capture.hero) $($capture.reticle): $($capture.width)x$($capture.height), $($capture.bytes) bytes, sha256 $($capture.sha256)"
    }
    if (-not $commit.committed) { exit 2 }
    exit 0
}
Write-Output "CAPTURE FAILED: $errorText"
Write-Output "receipt: study/fpv/mod/proof/live-capture.json; server log: study/fpv/mod/proof/live-capture-server.log"
exit 2
