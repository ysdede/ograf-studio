param([string]$StudioUrl = 'http://127.0.0.1:5242/mcp')
$ErrorActionPreference = 'Stop'
$axisNode = (Get-Command node -ErrorAction Stop).Source
$axisSetId = 'set-1fe254a9-39f9-43be-8047-5dbea3c130d9'
$axisRelay = Join-Path $PSScriptRoot 'market-feed.mjs'
$axisBridge = Join-Path $PSScriptRoot 'studio-bridge.mjs'
$axisExisting = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' })
if (-not ($axisExisting | Where-Object { $_.CommandLine -like '*market-feed.mjs*' })) {
  Start-Process -FilePath $axisNode -ArgumentList ('"{0}"' -f $axisRelay) -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PSScriptRoot 'feed.log') -RedirectStandardError (Join-Path $PSScriptRoot 'feed-error.log') | Out-Null
}
if (-not ($axisExisting | Where-Object { $_.CommandLine -like '*studio-bridge.mjs*' -and $_.CommandLine -like "*$axisSetId*" })) {
  Start-Process -FilePath $axisNode -ArgumentList ('"{0}" --studio "{1}" --set "{2}" --target preview' -f $axisBridge,$StudioUrl,$axisSetId) -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PSScriptRoot 'bridge.log') -RedirectStandardError (Join-Path $PSScriptRoot 'bridge-error.log') | Out-Null
}
Write-Host 'AXIS live data is running. Open AXIS Markets.ogs and take the desired lanes in Preview & Export.'
