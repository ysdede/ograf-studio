param([switch]$RestartMcp, [string]$NodeExe)
$ErrorActionPreference = 'Stop'
$projectsRoot = Split-Path -Parent $PSScriptRoot
if (-not $NodeExe) { $NodeExe = (Get-Command node -ErrorAction Stop).Source }
$nodeExe = $NodeExe
$infoText = & $nodeExe (Join-Path $PSScriptRoot 'ograf.mjs') info
if ($LASTEXITCODE -ne 0) { throw 'Source binding failed. Run tools/ograf.mjs bootstrap --studio-source <path>.' }
$binding = ($infoText -join "`n") | ConvertFrom-Json
$sourceRoot = $binding.studioSource
$env:OGRAF_PROJECTS_ROOT = $projectsRoot
$env:OGRAF_WORKSPACE_ROOT = $projectsRoot
$logs = Join-Path $projectsRoot '.logs'
New-Item -ItemType Directory -Path $logs -Force | Out-Null
if ($RestartMcp) {
  $listeners = Get-NetTCPConnection -LocalPort 4318 -State Listen -ErrorAction SilentlyContinue
  foreach ($listener in $listeners) {
    $serverProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
    if ($serverProcess.CommandLine -notmatch 'apps/mcp-server/src/mcpMain.ts') { throw 'Port 4318 is owned by another service; refusing to stop it.' }
    Stop-Process -Id $listener.OwningProcess -Force
  }
}
function Read-Health {
  try { return Invoke-RestMethod 'http://127.0.0.1:4318/health' -TimeoutSec 2 } catch { return $null }
}
$health = Read-Health
if ($health -and [IO.Path]::GetFullPath($health.workspaceRoot) -ne [IO.Path]::GetFullPath($projectsRoot)) { throw 'Existing MCP uses a different workspace. Run with -RestartMcp to switch the identified Studio server.' }
try { $editor = Invoke-WebRequest 'http://127.0.0.1:5173/' -TimeoutSec 2 } catch { $editor = $null }
if (-not $health -or -not $editor) {
  $npmCommand = (Get-Command npm.cmd -ErrorAction Stop).Source
  Push-Location $sourceRoot
  try {
    & $npmCommand run build --workspace @ograf-editor/ograf-runtime
    if ($LASTEXITCODE -ne 0) { throw 'Studio runtime build failed; services were not launched.' }
  } finally { Pop-Location }
}
if (-not $health) {
  Start-Process -FilePath $nodeExe -ArgumentList @('--import','tsx','apps/mcp-server/src/mcpMain.ts') -WorkingDirectory $sourceRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'mcp.out.log') -RedirectStandardError (Join-Path $logs 'mcp.err.log') | Out-Null
}
try { $editor = Invoke-WebRequest 'http://127.0.0.1:5173/' -TimeoutSec 2 } catch { $editor = $null }
if (-not $editor) {
  Start-Process -FilePath $nodeExe -ArgumentList @('node_modules/vite/bin/vite.js','apps/editor','--host','127.0.0.1','--port','5173','--strictPort') -WorkingDirectory $sourceRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'editor.out.log') -RedirectStandardError (Join-Path $logs 'editor.err.log') | Out-Null
}
$deadline = (Get-Date).AddSeconds(40)
do {
  $health = Read-Health
  try { $editor = Invoke-WebRequest 'http://127.0.0.1:5173/' -TimeoutSec 2 } catch { $editor = $null }
  if (-not $health -or -not $editor) { Start-Sleep -Milliseconds 500 }
} while ((-not $health -or -not $editor) -and (Get-Date) -lt $deadline)
if (-not $health) { throw 'MCP did not become ready. Inspect .logs/mcp.err.log.' }
if (-not $editor) { throw 'Editor did not become ready. Inspect .logs/editor.err.log.' }
if ([IO.Path]::GetFullPath($health.workspaceRoot) -ne [IO.Path]::GetFullPath($projectsRoot)) { throw 'Ready MCP has the wrong workspace root.' }
$health | ConvertTo-Json
Write-Output ('Editor: http://127.0.0.1:5173/ | MCP: ' + $binding.endpoint)
