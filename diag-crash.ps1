$ErrorActionPreference = 'Continue'

$logDir = Join-Path $env:TEMP 'deepseek-harness'
$errLog = Join-Path $logDir 'dsh-web-3081.err.log'
$outLog = Join-Path $logDir 'dsh-web-3081.out.log'

foreach ($p in @($errLog, $outLog)) {
  if (Test-Path -LiteralPath $p) {
    $item = Get-Item -LiteralPath $p
    Write-Output ('==== ' + $item.Name + ' size=' + $item.Length + ' modified=' + $item.LastWriteTime + ' ====')
    Get-Content -LiteralPath $p -Tail 60
  }
}

Write-Output '==== node processes (top-level command lines) ===='
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
  ForEach-Object {
    $cmd = $_.CommandLine
    if ($cmd -match 'deepseek-harness|dsh web|bin.ts|corepack|pnpm') {
      Write-Output ('PID ' + $_.ProcessId + ' PPID ' + $_.ParentProcessId + ': ' + $cmd)
    }
  }
