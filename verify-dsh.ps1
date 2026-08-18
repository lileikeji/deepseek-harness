$ErrorActionPreference = 'Continue'

# 1) RPC probe
$probe = '{"type":"client-request","rpcId":"startup-check","method":"llm.providers","payload":{}}'
try {
  $r = Invoke-RestMethod -Uri 'http://127.0.0.1:3081/api/llm.providers' -Method Post -ContentType 'application/json' -Body $probe -TimeoutSec 8
  if ($r.result.ok -eq $true) {
    Write-Output 'RPC_OK'
  } else {
    Write-Output 'RPC_RESPONSE'
    $r | ConvertTo-Json -Depth 5
  }
} catch {
  Write-Output ('RPC_FAIL: ' + $_.Exception.Message)
}

# 2) relay / ssh tunnel status
$sshProcs = @(Get-CimInstance Win32_Process -Filter "Name = 'ssh.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*127.0.0.1*3081*' })
if ($sshProcs.Count -gt 0) {
  Write-Output ('SSH_TUNNELS: ' + $sshProcs.Count)
  $sshProcs | ForEach-Object { Write-Output $_.CommandLine }
} else {
  Write-Output 'SSH_TUNNELS: none'
}

# 3) launcher output tail
$logDir = Join-Path $env:TEMP 'deepseek-harness'
$outLog = Join-Path $logDir 'dsh-web-3081.out.log'
if (Test-Path -LiteralPath $outLog) {
  Write-Output '---- out log tail ----'
  Get-Content -LiteralPath $outLog -Tail 20
}
