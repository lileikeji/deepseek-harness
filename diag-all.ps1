$ErrorActionPreference = 'Continue'

Write-Output '==== all node.exe command lines ===='
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
  ForEach-Object { Write-Output ('PID ' + $_.ProcessId + ' PPID ' + $_.ParentProcessId + ': ' + $_.CommandLine) }

Write-Output '==== all cmd.exe command lines ===='
Get-CimInstance Win32_Process -Filter "Name = 'cmd.exe'" -ErrorAction SilentlyContinue |
  ForEach-Object { Write-Output ('PID ' + $_.ProcessId + ' PPID ' + $_.ParentProcessId + ': ' + $_.CommandLine) }

Write-Output '==== desktop shortcut / cmd files ===='
$desktop = [Environment]::GetFolderPath('Desktop')
Get-ChildItem -LiteralPath $desktop -Filter '*DeepSeek*' -ErrorAction SilentlyContinue |
  ForEach-Object { Write-Output ($_.FullName + ' (' + $_.Length + ' bytes)') }
$cmdPath = Join-Path $desktop 'Start DeepSeek Harness.cmd'
if (Test-Path -LiteralPath $cmdPath) {
  Write-Output '---- Start DeepSeek Harness.cmd ----'
  Get-Content -LiteralPath $cmdPath -Raw
}
