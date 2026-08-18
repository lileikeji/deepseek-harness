$ErrorActionPreference = 'Continue'

Write-Output '---- recent powershell command lines ----'
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CreationDate -gt (Get-Date).AddMinutes(-20) } |
  ForEach-Object { Write-Output ('PID ' + $_.ProcessId + ': ' + $_.CommandLine) }

Write-Output '---- listeners on 3081 ----'
Get-NetTCPConnection -LocalPort 3081 -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Write-Output ('PID ' + $_.OwningProcess + ' addr ' + $_.LocalAddress + ':' + $_.LocalPort) }

Write-Output '---- listeners on relay ports (41xxx) ----'
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalPort -ge 41000 -and $_.LocalPort -le 41999 } |
  ForEach-Object { Write-Output ('PID ' + $_.OwningProcess + ' addr ' + $_.LocalAddress + ':' + $_.LocalPort) }

Write-Output '---- out log tail ----'
$outLog = Join-Path $env:TEMP 'deepseek-harness\dsh-web-3081.out.log'
if (Test-Path -LiteralPath $outLog) { Get-Content -LiteralPath $outLog -Tail 25 }

Write-Output '---- relay err log ----'
$relayErr = Join-Path $env:TEMP 'deepseek-harness\dsh-relay.err.log'
if (Test-Path -LiteralPath $relayErr) { Get-Content -LiteralPath $relayErr -Tail 15 }
