$ErrorActionPreference = 'Continue'

node -e "import('file:///D:/DevCaches/dsh-token-usage/lib/typert.host.js').then(m=>{if(m.TYPERT.package!=='dsh-token-usage')throw new Error('bad package '+m.TYPERT.package);console.log('HOST_OK')}).catch(e=>{console.error(e);process.exit(1)})"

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
  } catch { }
  Start-Sleep -Seconds 4
}
if (-not $ok) {
  Write-Output 'NOT_READY'
  $logDir = Join-Path $env:TEMP 'deepseek-harness'
  foreach ($name in @('dsh-web-3081.err.log','dsh-web-3081.out.log')) {
    $p = Join-Path $logDir $name
    if (Test-Path -LiteralPath $p) {
      Write-Output ("---- {0} tail ----" -f $name)
      Get-Content -LiteralPath $p -Tail 30
    }
  }
}
