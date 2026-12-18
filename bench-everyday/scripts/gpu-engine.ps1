# usage: powershell -File gpu-engine.ps1 <pid> <samples> <outFile>   per-second GPU engine utilization (3D, all engines) and dedicated GPU memory of one process, from Windows performance counters
param([int]$ProcId, [int]$N, [string]$OutFile)
$ctr = @("\GPU Engine(pid_$ProcId*)\Utilization Percentage", "\GPU Process Memory(pid_$ProcId*)\Dedicated Usage")
Get-Counter -Counter $ctr -SampleInterval 1 -MaxSamples $N -ErrorAction SilentlyContinue | ForEach-Object {
  $eng = $_.CounterSamples | Where-Object { $_.Path -like '*gpu engine*' }
  $t3 = ($eng | Where-Object { $_.InstanceName -like '*engtype_3D*' } | Measure-Object CookedValue -Sum).Sum
  $all = ($eng | Measure-Object CookedValue -Sum).Sum
  $mem = ($_.CounterSamples | Where-Object { $_.Path -like '*gpu process memory*' } | Measure-Object CookedValue -Sum).Sum
  "{0},{1},{2}" -f [math]::Round([double]$t3, 2), [math]::Round([double]$all, 2), [math]::Round([double]$mem / 1MB, 1) | Add-Content -Path $OutFile
}
