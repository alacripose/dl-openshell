param(
    [string]$StreamDir = '',
    [string]$Turn = '',
    [string]$Out = ''
)

# Stream reader: the smallest reader for the shared stream in logs/stream.
#
# It reads the latest turn record (or -Turn <id> for an older one), checks the capture against the
# record's SHA-256 hash, and writes one self-contained HTML page that shows:
#   - who worked (the agent/session name),
#   - the cursor point (x, y and where the point came from),
#   - the capture itself (embedded in the page as a data URI).
# It is a local file: the reader opens no port and starts no server.
#
# Run:
#   powershell -NoProfile -ExecutionPolicy Bypass -File study/fpv/tools/stream_reader.ps1
#   -Turn <turn> reads a chosen turn record.
#   -Out <file> writes the page elsewhere (default logs/stream/latest-turn.html).
# Exit codes: 0 verified, 2 no record or capture hash missing or mismatch.
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
if (-not $StreamDir) { $StreamDir = Join-Path $repoRoot 'logs\stream' }
if (-not $Out) { $Out = Join-Path $StreamDir 'latest-turn.html' }
$utf8 = New-Object System.Text.UTF8Encoding($false)

function HtmlEncode {
    param([string]$Text)
    if ($null -eq $Text) { return '' }
    return $Text.Replace('&', '&amp;').Replace('<', '&lt;').Replace('>', '&gt;').Replace('"', '&quot;')
}

try {
    if ($Turn) {
        $recPath = Join-Path $StreamDir ('turns\' + ($Turn -replace '[^A-Za-z0-9._-]', '-') + '.json')
        $record = Get-Content -LiteralPath $recPath -Raw | ConvertFrom-Json
    } else {
        $record = Get-Content -LiteralPath (Join-Path $StreamDir 'stream.jsonl') -Tail 1 | ConvertFrom-Json
    }
} catch {
    Write-Output ("stream reader: no turn record found: " + $_.Exception.Message)
    exit 2
}

$rawFile = [string]$record.capture.file
$annFile = ''
if ($record.capture_annotated) { $annFile = [string]$record.capture_annotated.file }
$annPath = ''
$annExists = $false
if ($annFile) {
    $annPath = Join-Path $repoRoot ($annFile -replace '/', '\')
    $annExists = Test-Path -LiteralPath $annPath
}
$usingAnnotated = ($annExists -eq $true)
$capRel = $rawFile
$capPath = Join-Path $repoRoot ($rawFile -replace '/', '\')
$expectedHash = [string]$record.capture.sha256
if ($usingAnnotated) {
    $capRel = $annFile
    $capPath = $annPath
    $expectedHash = [string]$record.capture_annotated.sha256
}
$capExists = Test-Path -LiteralPath $capPath
$actual = ''
$match = $false
$b64 = ''
if ($capExists) {
    $actual = (Get-FileHash -LiteralPath $capPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $match = ($actual -eq $expectedHash)
    if ($match) { $b64 = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($capPath)) }
}

$who = [string]$record.agent
if (-not $who) { $who = [string]$record.session }
$turnId = [string]$record.turn
$at = [string]$record.at
$cursorX = [string]$record.cursor.x
$cursorY = [string]$record.cursor.y
$cursorSource = [string]$record.cursor.source
$doorHead = ''
if ($record.door) { $doorHead = [string]$record.door.head }
$shortHash = $expectedHash
if ($shortHash.Length -gt 16) { $shortHash = $shortHash.Substring(0, 16) }
$untouchedRow = ''
if ($usingAnnotated) {
    $untouchedRow = '  <tr><th>Untouched kept beside</th><td><code>' + (HtmlEncode $rawFile) + '</code></td></tr>' + "`n"
}

$imgHtml = '<p class="bad">Capture is missing or its hash does not match the record.</p>'
if ($match) {
    $imgHtml = '<img alt="Turn capture" src="data:image/png;base64,' + $b64 + '">'
}

$html = @"
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Family stream: $turnId</title>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  :root { color-scheme: dark; }
  body { margin: 0; padding: 24px; background: #14161b; color: #e6e8ee; font: 15px/1.45 system-ui, sans-serif; }
  main { max-width: 980px; margin: 0 auto; min-width: 0; }
  h1 { margin: 0 0 12px; font-size: 20px; font-weight: 600; }
  table { border-collapse: collapse; margin: 0 0 18px; width: 100%; max-width: 100%; table-layout: fixed; }
  th, td { padding: 4px 12px 4px 0; text-align: left; vertical-align: top; overflow-wrap: anywhere; word-break: break-word; }
  th { width: 11rem; color: #9aa3b2; font-weight: 500; white-space: normal; }
  .state { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 13px; }
  .ok { background: #1d3b2a; color: #9be9b8; }
  .bad { background: #4a1f1f; color: #f2a3a3; padding: 8px 12px; border-radius: 6px; }
  img { display: block; width: 100%; max-width: 100%; height: auto; border-radius: 8px; border: 1px solid #2a2f3a; }
  .cap { margin-top: 6px; color: #9aa3b2; font-size: 13px; overflow-wrap: anywhere; }
  code { color: #cfd6e4; overflow-wrap: anywhere; word-break: break-word; }
  @media (max-width: 600px) {
    body { padding: 14px; }
    h1 { font-size: 18px; }
    table, tbody, tr, th, td { display: block; width: 100%; }
    tr { margin: 0 0 10px; }
    th { padding: 0 0 2px; }
    td { padding: 0 0 8px; }
  }
</style>
</head>
<body>
<main>
<h1>Family stream: latest turn</h1>
<table>
  <tr><th>Who worked</th><td><strong>$(HtmlEncode $who)</strong></td></tr>
  <tr><th>Turn</th><td><code>$(HtmlEncode $turnId)</code></td></tr>
  <tr><th>Time (UTC)</th><td><code>$(HtmlEncode $at)</code></td></tr>
  <tr><th>Cursor point</th><td><code>$(HtmlEncode $cursorX), $(HtmlEncode $cursorY)</code> (source: $(HtmlEncode $cursorSource))</td></tr>
  <tr><th>Door commit</th><td><code>$(HtmlEncode $doorHead)</code></td></tr>
  <tr><th>Capture</th><td><code>$(HtmlEncode $capRel)</code></td></tr>
  <tr><th>Capture hash</th><td><span class="state $(if ($match) { 'ok' } else { 'bad' })">$(if ($match) { 'SHA-256 verified' } else { 'hash not verified' })</span> <code>$(HtmlEncode $shortHash)&hellip;</code></td></tr>
${untouchedRow}</table>
$imgHtml
<p class="cap">$(if ($usingAnnotated) { 'Reader image: the annotated capture.' } else { 'Reader image: the untouched capture; no annotated file exists for this turn.' }) Screen $(HtmlEncode ([string]$record.screen.capture_width)) x $(HtmlEncode ([string]$record.screen.capture_height)).</p>
</main>
</body>
</html>
"@

$outDir = Split-Path -Parent $Out
if ($outDir -and -not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }
[System.IO.File]::WriteAllText($Out, $html, $utf8)
$defaultOut = Join-Path $StreamDir 'latest-turn.html'
if ([System.IO.Path]::GetFullPath($Out) -eq [System.IO.Path]::GetFullPath($defaultOut)) {
    $pagesDir = Join-Path $StreamDir 'turn-pages'
    if (-not (Test-Path -LiteralPath $pagesDir)) { New-Item -ItemType Directory -Force -Path $pagesDir | Out-Null }
    $safeTurn = ($turnId -replace '[^A-Za-z0-9._-]', '-')
    [System.IO.File]::WriteAllText((Join-Path $pagesDir ($safeTurn + '.html')), $html, $utf8)
    $pages = @(Get-ChildItem -LiteralPath $pagesDir -Filter '*.html' | Sort-Object LastWriteTimeUtc -Descending)
    $pages | Select-Object -Skip 10 | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }
}

Write-Output ("reader=" + $Out)
Write-Output ("turn=" + $turnId)
Write-Output ("who=" + $who)
Write-Output ("at=" + $at)
Write-Output ("cursor=" + $cursorX + "," + $cursorY + " (" + $cursorSource + ")")
Write-Output ("capture=" + $capRel)
Write-Output ("annotated=" + $usingAnnotated)
Write-Output ("capture_sha256=" + $actual)
Write-Output ("verified=" + $match)
if ($match) { exit 0 } else { exit 2 }
