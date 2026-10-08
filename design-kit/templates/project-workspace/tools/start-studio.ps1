param([switch]$RestartMcp, [string]$NodeExe, [string]$RecoverySnapshot)
$ErrorActionPreference = 'Stop'
if (-not $env:PATHEXT) { $env:PATHEXT = '.COM;.EXE;.BAT;.CMD' }
$projectsRoot = Split-Path -Parent $PSScriptRoot
if (-not $NodeExe) { $NodeExe = (Get-Command node -ErrorAction Stop).Source }
$infoText = & $NodeExe (Join-Path $PSScriptRoot 'ograf.mjs') info 2>&1
if ($LASTEXITCODE -ne 0) { throw "Source binding failed (exit $LASTEXITCODE; Node $NodeExe): $($infoText -join ' ')" }
$binding = ($infoText -join "`n") | ConvertFrom-Json
$sourceRoot = $binding.studioSource
& $NodeExe (Join-Path $PSScriptRoot 'ograf.mjs') doctor
if ($LASTEXITCODE -ne 0) { throw 'Source readiness failed; services were not changed.' }
$endpoint = [Uri]$binding.endpoint
if ($endpoint.Port -ne 4318 -or $endpoint.Host -notin @('localhost','127.0.0.1','::1')) { throw 'This Windows launcher requires loopback port 4318.' }
if ($RecoverySnapshot -and -not (Test-Path -LiteralPath $RecoverySnapshot -PathType Leaf)) { throw 'Recovery snapshot does not exist.' }
$env:OGRAF_PROJECTS_ROOT = $projectsRoot
$env:OGRAF_WORKSPACE_ROOT = $projectsRoot
$env:OGRAF_STUDIO_SOURCE = $sourceRoot
$logs = Join-Path $projectsRoot '.logs'
New-Item -ItemType Directory -Path $logs -Force | Out-Null
function Read-Json([string]$Url) { try { return Invoke-RestMethod $Url -TimeoutSec 2 } catch { return $null } }
function Same-Path($Actual, $Expected) {
  return $Actual -and ([IO.Path]::GetFullPath($Actual).TrimEnd('\','/') -eq [IO.Path]::GetFullPath($Expected).TrimEnd('\','/'))
}
function Stop-Owned([int]$Port, [string]$Pattern) {
  $listeners = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  foreach ($servicePid in ($listeners.OwningProcess | Select-Object -Unique)) {
    $service = Get-CimInstance Win32_Process -Filter "ProcessId=$servicePid"
    if (-not $service -or $service.CommandLine -notmatch $Pattern) { throw "Port $Port is owned by another service; refusing to stop it." }
    Stop-Process -Id $servicePid -Force
  }
}
$health = Read-Json 'http://127.0.0.1:4318/health'
$editor = Read-Json 'http://127.0.0.1:5173/.ograf-health'
if ($RestartMcp) {
  Stop-Owned 4318 'mcpMain\.ts'
  Stop-Owned 5173 'vite[/\\]bin[/\\]vite\.js'
  $health = $null; $editor = $null
} else {
  if ($health -and (-not (Same-Path $health.workspaceRoot $projectsRoot) -or -not (Same-Path $health.sourceRoot $sourceRoot))) { throw 'Existing MCP identity differs. Use -RestartMcp to switch the identified Studio service.' }
  if (-not $health -and (Get-NetTCPConnection -LocalPort 4318 -State Listen -ErrorAction SilentlyContinue)) { throw 'MCP port is occupied without matching health; refusing to launch.' }
  if ($editor -and -not (Same-Path $editor.sourceRoot $sourceRoot)) { throw 'Existing editor source differs. Use -RestartMcp to switch the identified Studio editor.' }
  if (-not $editor -and (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)) { throw 'Editor port is occupied without matching source health. Use -RestartMcp after reviewing the service.' }
}
if (-not $health -or -not $editor) {
  $npmCli = Join-Path (Split-Path -Parent $NodeExe) 'node_modules/npm/bin/npm-cli.js'
  if (-not (Test-Path -LiteralPath $npmCli)) { $npmCli = Join-Path $env:APPDATA 'npm/node_modules/npm/bin/npm-cli.js' }
  if (-not (Test-Path -LiteralPath $npmCli)) { throw 'npm CLI is unavailable for the selected Node runtime.' }
  Push-Location $sourceRoot
  try { & $NodeExe $npmCli run build --workspace @ograf-editor/ograf-runtime; if ($LASTEXITCODE -ne 0) { throw 'Studio runtime build failed.' } }
  finally { Pop-Location }
}
if (-not $health) {
  $previousRecovery = $env:OGRAF_RECOVERY_SNAPSHOT
  try {
    $env:OGRAF_RECOVERY_SNAPSHOT = $RecoverySnapshot
    $entry = Join-Path $sourceRoot 'apps/mcp-server/src/mcpMain.ts'
    Start-Process -FilePath $NodeExe -ArgumentList @('--import','tsx',('"' + $entry + '"')) -WorkingDirectory $sourceRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'mcp.out.log') -RedirectStandardError (Join-Path $logs 'mcp.err.log') | Out-Null
  } finally { $env:OGRAF_RECOVERY_SNAPSHOT = $previousRecovery }
}
if (-not $editor) {
  $vite = Join-Path $sourceRoot 'node_modules/vite/bin/vite.js'
  Start-Process -FilePath $NodeExe -ArgumentList @(('"' + $vite + '"'),'apps/editor','--host','127.0.0.1','--port','5173','--strictPort') -WorkingDirectory $sourceRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'editor.out.log') -RedirectStandardError (Join-Path $logs 'editor.err.log') | Out-Null
}
$deadline = (Get-Date).AddSeconds(40)
do {
  $health = Read-Json 'http://127.0.0.1:4318/health'
  $editor = Read-Json 'http://127.0.0.1:5173/.ograf-health'
  if (-not $health -or -not $editor) { Start-Sleep -Milliseconds 500 }
} while ((-not $health -or -not $editor) -and (Get-Date) -lt $deadline)
if (-not (Same-Path $health.workspaceRoot $projectsRoot) -or -not (Same-Path $health.sourceRoot $sourceRoot) -or -not (Same-Path $editor.sourceRoot $sourceRoot)) { throw 'Studio failed identity/readiness verification. Inspect .logs.' }
$health | ConvertTo-Json
