$ErrorActionPreference = 'Continue'

Write-Output '==== recent Application event log entries mentioning node/dsh (last 6h) ===='
Get-WinEvent -FilterHashtable @{ LogName = 'Application'; StartTime = (Get-Date).AddHours(-6) } -ErrorAction SilentlyContinue |
  Where-Object { $_.Message -match 'node|dsh|3081|deepseek' -or $_.ProviderName -match 'Node|v8|Application Error' } |
  Select-Object -First 25 |
  ForEach-Object { Write-Output ('[' + $_.TimeCreated + '] ' + $_.ProviderName + ': ' + $_.Message.Substring(0, [Math]::Min(300, $_.Message.Length))) }

Write-Output '==== scheduled tasks matching dsh/harness/yeu/start ===='
Get-ScheduledTask -ErrorAction SilentlyContinue |
  Where-Object { $_.TaskName -match 'dsh|harness|deepseek|yeu|relay|start' } |
  ForEach-Object { Write-Output ($_.TaskPath + $_.TaskName + ' state=' + $_.State) }

Write-Output '==== script files under E:\deepseek-harness that mention Stop-Process or 3081 ===='
rg -n -S "Stop-Process|taskkill|3081" "E:\deepseek-harness" -g "*.ps1" -g "*.cmd" -g "*.bat" -g "*.vbs" -g "*.js" 2>$null | Select-Object -First 60
