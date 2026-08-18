$ErrorActionPreference = 'Continue'

Write-Output '==== all powershell.exe / cmd.exe processes ===='
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -in @('powershell.exe', 'cmd.exe', 'pwsh.exe') } |
  ForEach-Object { Write-Output ('PID ' + $_.ProcessId + ' PPID ' + $_.ParentProcessId + ' start ' + $_.CreationDate + ': ' + $_.CommandLine) }

Write-Output '==== dsh-wechat package location ===='
$wechat = 'C:\Users\15294\.dsh\profiles\web\node_modules\dsh-wechat'
if (Test-Path -LiteralPath $wechat) {
  Get-ChildItem -LiteralPath $wechat -Recurse -File -Include '*.js','*.ts','*.mjs','*.cjs' -ErrorAction SilentlyContinue |
    Select-Object -First 40 FullName
} else {
  Write-Output 'dsh-wechat not found in profile node_modules'
  Get-ChildItem 'C:\Users\15294\.dsh\profiles\web\node_modules' -Filter 'dsh-wechat*' -ErrorAction SilentlyContinue | Select-Object FullName
}

Write-Output '==== process.exit / kill patterns in dsh-wechat ===='
if (Test-Path -LiteralPath $wechat) {
  rg -n -S "process\.exit|process\.kill|exit\(|SIGTERM|watchdog|restart" $wechat -g "*.js" -g "*.mjs" -g "*.cjs" 2>$null | Select-Object -First 40
}
