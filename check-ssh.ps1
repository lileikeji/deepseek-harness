$ErrorActionPreference = 'Continue'

$sshProcs = @(Get-CimInstance Win32_Process -Filter "Name = 'ssh.exe'" -ErrorAction SilentlyContinue)
if ($sshProcs.Count -gt 0) {
  Write-Output ('SSH_PROCESSES: ' + $sshProcs.Count)
  foreach ($p in $sshProcs) {
    Write-Output ('  PID ' + $p.ProcessId + ': ' + $p.CommandLine)
  }
} else {
  Write-Output 'SSH_PROCESSES: none'
}

$recent = @(Get-Process powershell -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -gt (Get-Date).AddMinutes(-15) })
Write-Output ('RECENT_POWERSHELL: ' + $recent.Count)
foreach ($p in $recent) {
  Write-Output ('  PID ' + $p.Id + ' started ' + $p.StartTime)
}

$relayLog = Join-Path $env:TEMP 'deepseek-harness\dsh-relay.err.log'
if (Test-Path -LiteralPath $relayLog) {
  Write-Output '---- relay err tail ----'
  Get-Content -LiteralPath $relayLog -Tail 15
}

$relayConfig = Join-Path $env:USERPROFILE '.dsh\dsh-public-relay.json'
if (Test-Path -LiteralPath $relayConfig) {
  Write-Output '---- relay config ----'
  Get-Content -LiteralPath $relayConfig -Raw
}
