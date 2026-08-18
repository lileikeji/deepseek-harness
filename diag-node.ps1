$ErrorActionPreference = 'Continue'

$targets = @(52952, 57372)
foreach ($pidVal in $targets) {
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $pidVal" -ErrorAction SilentlyContinue
  if ($proc) {
    Write-Output ('==== PID ' + $pidVal + ' ====')
    Write-Output ('Name: ' + $proc.Name)
    Write-Output ('PPID: ' + $proc.ParentProcessId)
    Write-Output ('Created: ' + $proc.CreationDate)
    Write-Output ('CommandLine: ' + $proc.CommandLine)
    Write-Output ('ExecutablePath: ' + $proc.ExecutablePath)
    $cpu = Get-Process -Id $pidVal -ErrorAction SilentlyContinue
    if ($cpu) {
      Write-Output ('CPU s: ' + [Math]::Round($cpu.CPU, 1))
      Write-Output ('WorkingSet MB: ' + [Math]::Round($cpu.WorkingSet64 / 1MB, 1))
      Write-Output ('Responding: ' + $cpu.Responding)
      Write-Output ('Threads: ' + $cpu.Threads.Count)
    }
    $children = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ParentProcessId -eq $pidVal })
    Write-Output ('Children: ' + $children.Count)
    foreach ($c in $children) {
      Write-Output ('  PID ' + $c.ProcessId + ' ' + $c.Name + ': ' + $c.CommandLine)
    }
  } else {
    Write-Output ('PID ' + $pidVal + ' not found')
  }
}

Write-Output '==== all listeners ===='
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalPort -ge 3000 -and $_.LocalPort -le 4099 } |
  ForEach-Object { Write-Output ('{0}:{1} PID {2}' -f $_.LocalAddress, $_.LocalPort, $_.OwningProcess) }
