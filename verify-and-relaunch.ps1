$ErrorActionPreference = 'Stop'

# 1) no leftover scoped names
$leftover = @(rg -n --hidden -S "@deepseek-ai/dsh-token-usage" "D:\DevCaches\dsh-token-usage" -g "!.git/**" -g "!*.map" 2>$null)
if ($leftover.Count -gt 0) {
  Write-Output 'LEFTOVER:'
  $leftover | ForEach-Object { Write-Output $_ }
  exit 1
}
Write-Output 'NO_LEFTOVER'

# 2) manifest package field
$hostFile = 'D:\DevCaches\dsh-token-usage\lib\typert.host.js'
$hostContent = [System.IO.File]::ReadAllText($hostFile, [System.Text.Encoding]::UTF8)
if ($hostContent -match "package:\s*'dsh-token-usage'") {
  Write-Output 'MANIFEST_PACKAGE_OK'
} else {
  Write-Output 'MANIFEST_PACKAGE_MISMATCH'
  ($hostContent -split "`n" | Select-String -Pattern "package:").Line | ForEach-Object { Write-Output $_ }
  exit 1
}

# 3) module import smoke tests
node -e "import('file:///D:/DevCaches/dsh-token-usage/lib/typert.host.js').then(()=>{const m=await import('file:///D:/DevCaches/dsh-token-usage/lib/typert.host.js');if(m.TYPERT.package!=='dsh-token-usage')throw new Error('bad package '+m.TYPERT.package);console.log('HOST_OK')}).catch(e=>{console.error(e);process.exit(1)})"
node -e "import('file:///D:/DevCaches/dsh-token-usage/lib/typert.remote-client.js').then(()=>console.log('REMOTE_OK')).catch(e=>{console.error(e);process.exit(1)})"

# 4) clear logs and relaunch
$logDir = Join-Path $env:TEMP 'deepseek-harness'
foreach ($log in @('dsh-web-3081.out.log','dsh-web-3081.err.log')) {
  $p = Join-Path $logDir $log
  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force }
}
Start-Process -FilePath 'powershell.exe' `
  -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'E:\deepseek-harness\launch-dsh.ps1') `
  -WorkingDirectory 'E:\deepseek-harness' `
  -WindowStyle Hidden
Write-Output 'LAUNCHER_STARTED'
