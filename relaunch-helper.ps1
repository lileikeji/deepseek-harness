$ErrorActionPreference = 'Continue'
$logDir = Join-Path $env:TEMP 'deepseek-harness'
$logs = @(
  (Join-Path $logDir 'dsh-web-3081.out.log'),
  (Join-Path $logDir 'dsh-web-3081.err.log')
)
foreach ($log in $logs) {
  if (Test-Path -LiteralPath $log) { Remove-Item -LiteralPath $log -Force }
}
Write-Output 'logs cleared'

$launcher = 'E:\deepseek-harness\launch-dsh.ps1'
Start-Process -FilePath 'powershell.exe' `
  -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $launcher) `
  -WorkingDirectory 'E:\deepseek-harness' `
  -WindowStyle Hidden
Write-Output 'launcher started'
