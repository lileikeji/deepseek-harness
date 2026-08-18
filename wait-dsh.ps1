$ErrorActionPreference = 'Continue'
$url = 'http://127.0.0.1:3081/'
$deadline = (Get-Date).AddSeconds(120)
$ok = $false
while ((Get-Date) -lt $deadline) {
  try {
    $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
    if ($resp.StatusCode -eq 200) {
      Write-Output ("READY status={0} at {1}" -f $resp.StatusCode, (Get-Date -Format 'HH:mm:ss'))
      $ok = $true
      break
    }
  } catch {
    # not ready yet
  }
  Start-Sleep -Seconds 4
}
if (-not $ok) {
  Write-Output 'NOT_READY'
  $logDir = Join-Path $env:TEMP 'deepseek-harness'
  $errLog = Join-Path $logDir 'dsh-web-3081.err.log'
  $outLog = Join-Path $logDir 'dsh-web-3081.out.log'
  if (Test-Path -LiteralPath $errLog) {
    Write-Output '---- err log tail ----'
    Get-Content -LiteralPath $errLog -Tail 25
  }
  if (Test-Path -LiteralPath $outLog) {
    Write-Output '---- out log tail ----'
    Get-Content -LiteralPath $outLog -Tail 25
  }
}
