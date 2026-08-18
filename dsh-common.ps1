$ErrorActionPreference = 'Continue'

$script:DshProjectRoot = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $PSCommandPath }
$script:DshPort = 3081
$script:DshBindHost = '0.0.0.0'
$script:DshLogDirectory = Join-Path $env:TEMP 'deepseek-harness'
$script:DshWebOutLog = Join-Path $script:DshLogDirectory 'dsh-web-3081.out.log'
$script:DshWebErrLog = Join-Path $script:DshLogDirectory 'dsh-web-3081.err.log'
$script:DshRelayOutLog = Join-Path $script:DshLogDirectory 'dsh-relay.out.log'
$script:DshRelayErrLog = Join-Path $script:DshLogDirectory 'dsh-relay.err.log'
$script:DshSupervisorLog = Join-Path $script:DshLogDirectory 'dsh-supervisor.log'
$script:DshRelayPidFile = Join-Path $script:DshLogDirectory 'dsh-relay-3081.pid'
$script:DshRelayHost = '124.221.145.182'
$script:DshRelayUser = 'root'
$script:DshRelayApi = 'https://ds.huiliyill.cn/_relay/register'
$script:DshRelayKeyPath = Join-Path $env:USERPROFILE '.ssh\tencent_yeu.pem'
$script:DshRelayConfigPath = Join-Path $env:USERPROFILE '.dsh\dsh-public-relay.json'
$script:DshSettingsPath = Join-Path $env:USERPROFILE '.dsh\settings.yaml'
$script:DshProfileMarketDir = Join-Path $env:USERPROFILE '.dsh\profiles\web\.dsh-market'

function Write-Step([string]$msg) {
  Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $msg)
}

function Import-RegistryEnv([string]$name) {
  if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) { return }
  foreach ($scope in 'User', 'Machine') {
    $value = [Environment]::GetEnvironmentVariable($name, $scope)
    if (-not [string]::IsNullOrWhiteSpace($value)) {
      [Environment]::SetEnvironmentVariable($name, $value)
      Write-Step "已注入环境变量 $name"
      return
    }
  }
}

function New-RelaySecret {
  $bytes = New-Object byte[] 32
  $generator = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
  try { $generator.GetBytes($bytes) } finally { $generator.Dispose() }
  return ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}

function Get-RelayConfig {
  if (Test-Path -LiteralPath $script:DshRelayConfigPath) {
    return Get-Content -LiteralPath $script:DshRelayConfigPath -Raw | ConvertFrom-Json
  }
  if ([string]::IsNullOrWhiteSpace($env:DSH_RELAY_JOIN_TOKEN)) {
    throw '本机尚未注册多机中继。请先用注册 token 运行 scripts\setup-dsh-public-relay.ps1。'
  }
  $config = [ordered]@{
    hostId = (New-RelaySecret).Substring(0, 32)
    deviceSecret = New-RelaySecret
    joinToken = $env:DSH_RELAY_JOIN_TOKEN
  }
  New-Item -ItemType Directory -Path (Split-Path -Parent $script:DshRelayConfigPath) -Force | Out-Null
  $config | ConvertTo-Json | Set-Content -LiteralPath $script:DshRelayConfigPath -Encoding utf8
  return [pscustomobject]$config
}

function Register-RelayHost($config) {
  $body = @{ hostId = $config.hostId; deviceSecret = $config.deviceSecret } | ConvertTo-Json -Compress
  $response = Invoke-RestMethod -Uri $script:DshRelayApi -Method Post -Headers @{ Authorization = "Bearer $($config.joinToken)" } `
    -ContentType 'application/json' -Body $body -TimeoutSec 15
  if ($response.ok -ne $true -or $response.port -lt 1) {
    throw '多机中继未返回有效的分配端口。'
  }
  return $response
}

function Set-RelayPublicBase([string]$publicBaseUrl) {
  # 用 .NET 显式按 UTF-8 读写，避免 PowerShell 5.1 无 BOM 时按 GBK 误解码导致中文名损坏
  $enc = New-Object System.Text.UTF8Encoding($true)
  if (-not (Test-Path -LiteralPath $script:DshSettingsPath)) {
    [System.IO.File]::WriteAllText($script:DshSettingsPath, "remote-web-ui:`r`n  publicBaseUrl: $publicBaseUrl`r`n  autoTunnel: false`r`n", $enc)
    return $true
  }
  $oldContent = [System.IO.File]::ReadAllText($script:DshSettingsPath, [System.Text.Encoding]::UTF8)
  $lines = [System.IO.File]::ReadAllLines($script:DshSettingsPath, [System.Text.Encoding]::UTF8)
  $out = New-Object System.Collections.Generic.List[string]
  $found = $false
  $i = 0
  while ($i -lt $lines.Count) {
    $line = $lines[$i]
    if ($line -match '^remote-web-ui:\s*$') {
      $found = $true
      $out.Add($line)
      $i++
      $inserted = $false
      while ($i -lt $lines.Count -and $lines[$i] -match '^  \S') {
        if ($lines[$i] -match '^  publicBaseUrl:') {
          $out.Add("  publicBaseUrl: $publicBaseUrl")
          $inserted = $true
        } else {
          $out.Add($lines[$i])
        }
        $i++
      }
      if (-not $inserted) { $out.Add("  publicBaseUrl: $publicBaseUrl") }
      continue
    }
    $out.Add($line)
    $i++
  }
  if (-not $found) {
    if ($out.Count -gt 0 -and $out[$out.Count - 1] -ne '') { $out.Add('') }
    $out.Add('remote-web-ui:')
    $out.Add("  publicBaseUrl: $publicBaseUrl")
    $out.Add('  autoTunnel: false')
  }
  $newContent = $out -join "`r`n"
  if ($newContent -ne $oldContent) {
    [System.IO.File]::WriteAllText($script:DshSettingsPath, $newContent, $enc)
    return $true
  }
  return $false
}

function Clear-StaleMarketHotMounts {
  # 清理上次启动崩溃后残留的 market 热装载文件，避免插件树冲突导致反复启动失败
  if (-not (Test-Path -LiteralPath $script:DshProfileMarketDir)) { return }
  Get-ChildItem -LiteralPath $script:DshProfileMarketDir -Filter 'hot-*.yml' -ErrorAction SilentlyContinue |
    ForEach-Object {
      Write-Step ("清理市场热装载残留: " + $_.Name)
      Remove-Item -LiteralPath $_.FullName -Force
    }
}

function Test-DshServer {
  param([int]$Port = $script:DshPort)
  $url = "http://127.0.0.1:$Port"
  try {
    $page = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
    if ($page.StatusCode -ne 200) { return $false }
    $probe = '{"type":"client-request","rpcId":"startup-check","method":"llm.providers","payload":{}}'
    $response = Invoke-RestMethod -Uri "$url/api/llm.providers" -Method Post `
      -ContentType 'application/json' -Body $probe -TimeoutSec 3
    return $response.result.ok -eq $true
  } catch { return $false }
}

function Get-DshPortOwners {
  param([Parameter(Mandatory = $true)][int]$Port)
  $owners = New-Object System.Collections.Generic.HashSet[int]
  $lines = @(& netstat.exe -ano -p tcp 2>$null)
  foreach ($line in $lines) {
    $parts = ($line -replace '\s+', ' ').Trim() -split ' '
    if ($parts.Count -ge 5 -and $parts[0] -eq 'TCP' -and $parts[3] -eq 'LISTENING') {
      $local = $parts[1]
      $colonIndex = $local.LastIndexOf(':')
      if ($colonIndex -lt 0) { continue }
      $portValue = 0
      if ([int]::TryParse($local.Substring($colonIndex + 1), [ref]$portValue) -and $portValue -eq $Port) {
        $ownerPid = 0
        if ([int]::TryParse($parts[4], [ref]$ownerPid) -and $ownerPid -gt 0) {
          [void]$owners.Add($ownerPid)
        }
      }
    }
  }
  return @($owners)
}

function Stop-DshPortOwner {
  param([int]$Port = $script:DshPort)
  $owners = @(Get-DshPortOwners -Port $Port)
  if ($owners.Count -eq 0) {
    Write-Step ("端口 {0} 没有监听进程，无需清理" -f $Port)
  } else {
    foreach ($owner in $owners) {
      Write-Step ("清理占用 {0} 端口的旧进程 PID {1} ..." -f $Port, $owner)
      Stop-Process -Id $owner -Force -ErrorAction SilentlyContinue
    }
    for ($i = 0; $i -lt 5; $i++) {
      if (@(Get-DshPortOwners -Port $Port).Count -eq 0) { break }
      Start-Sleep -Seconds 1
    }
  }
  Start-Sleep -Seconds 2
}

function Start-DshWebProcess {
  param(
    [int]$Port = $script:DshPort,
    [string]$BindHost = $script:DshBindHost,
    [string]$ProjectRoot = $script:DshProjectRoot
  )
  $corepack = (Get-Command corepack.cmd -ErrorAction Stop).Source
  New-Item -ItemType Directory -Path $script:DshLogDirectory -Force | Out-Null
  $env:DSH_ALLOW_LAN = '1'
  $preload = ($ProjectRoot -replace '\\', '/') + '/preload-sharp.cjs'
  $env:NODE_OPTIONS = "--require $preload"
  return Start-Process -FilePath $corepack `
    -ArgumentList @('pnpm', 'dsh', 'web', '--host', $BindHost, '--port', $Port, '--trusted-host', 'ds.huiliyill.cn') `
    -WorkingDirectory $ProjectRoot `
    -RedirectStandardOutput $script:DshWebOutLog `
    -RedirectStandardError $script:DshWebErrLog `
    -WindowStyle Hidden `
    -PassThru
}

function Wait-DshServerReady {
  param(
    [int]$Port = $script:DshPort,
    [int]$TimeoutSeconds = 90,
    [int]$PollSeconds = 5
  )
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-DshServer -Port $Port) { return $true }
    Write-Step "  等待服务就绪 ..."
    Start-Sleep -Seconds $PollSeconds
  }
  return Test-DshServer -Port $Port
}

function Invoke-DshRemoteCommand {
  param(
    [Parameter(Mandatory = $true)][string]$RemoteCommand,
    [int]$TimeoutSeconds = 15
  )
  $ssh = (Get-Command ssh.exe -ErrorAction Stop).Source
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $ssh
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.CreateNoWindow = $true
  $argList = @(
    '-i', $script:DshRelayKeyPath,
    '-o', 'BatchMode=yes',
    '-o', "ConnectTimeout=$TimeoutSeconds",
    '-o', 'ServerAliveInterval=15',
    '-o', 'ServerAliveCountMax=3',
    '-o', 'StrictHostKeyChecking=accept-new',
    "$($script:DshRelayUser)@$($script:DshRelayHost)",
    $RemoteCommand
  )
  # ProcessStartInfo.ArgumentList 仅在 .NET Core+ 提供；Windows PowerShell 5.1 下为 $null，
  # 因此改用 Arguments 字符串（每个参数加引号，参数内的引号翻倍）。
  $psi.Arguments = (($argList | ForEach-Object { '"' + $_.Replace('"', '""') + '"' }) -join ' ')

  $proc = New-Object System.Diagnostics.Process
  $proc.StartInfo = $psi
  try { $null = $proc.Start() } catch {
    throw "启动 ssh 失败：$($_.Exception.Message)"
  }
  $stdoutTask = $proc.StandardOutput.ReadToEndAsync()
  $stderrTask = $proc.StandardError.ReadToEndAsync()
  if (-not $proc.WaitForExit($TimeoutSeconds * 1000)) {
    try { $proc.Kill($true) } catch { try { $proc.Kill() } catch { } }
    $proc.WaitForExit(5000)
    return [pscustomobject]@{
      ExitCode = 124
      Output = 'ssh 命令超时已终止'
    }
  }
  $output = @()
  try { $output += $stdoutTask.Result } catch { }
  try { $output += $stderrTask.Result } catch { }
  return [pscustomobject]@{
    ExitCode = $proc.ExitCode
    Output = (($output -join "`n").Trim())
  }
}

function Clear-DshRelayPort {
  param([Parameter(Mandatory = $true)][int]$RelayPort)
  $remote = 'fuser -k {0}/tcp >/dev/null 2>&1 || true; sleep 1; if ss -ltn | grep -q "127.0.0.1:{0}"; then exit 1; else exit 0; fi' -f $RelayPort
  $result = Invoke-DshRemoteCommand $remote
  if ($result.ExitCode -ne 0) {
    Write-Step ("远端中继端口 {0} 清理失败：{1}" -f $RelayPort, $result.Output)
    return $false
  }
  return $true
}

function Test-DshRelayPort {
  param([Parameter(Mandatory = $true)][int]$RelayPort)
  $remote = 'ss -ltn | grep -q "127.0.0.1:{0}"' -f $RelayPort
  return (Invoke-DshRemoteCommand $remote).ExitCode -eq 0
}

function Test-DshProcessAlive {
  param([int]$ProcessId)
  try {
    $process = Get-Process -Id $ProcessId -ErrorAction Stop
    return $process.ProcessName -eq 'ssh'
  } catch { return $false }
}

function Start-DshRelayTunnel {
  param(
    [Parameter(Mandatory = $true)][int]$RelayPort,
    [int]$LocalPort = $script:DshPort
  )
  if (-not (Test-Path -LiteralPath $script:DshRelayKeyPath)) {
    throw "SSH relay key was not found at $($script:DshRelayKeyPath)"
  }
  $ssh = (Get-Command ssh.exe -ErrorAction Stop).Source
  New-Item -ItemType Directory -Path $script:DshLogDirectory -Force | Out-Null
  $forward = "127.0.0.1:$RelayPort`:127.0.0.1:$LocalPort"
  $arguments = @(
    '-i', $script:DshRelayKeyPath,
    '-N', '-T',
    '-o', 'BatchMode=yes',
    '-o', 'ExitOnForwardFailure=yes',
    '-o', 'ServerAliveInterval=30',
    '-o', 'ServerAliveCountMax=3',
    '-o', 'StrictHostKeyChecking=accept-new',
    '-R', $forward,
    "$($script:DshRelayUser)@$($script:DshRelayHost)"
  )
  return Start-Process -FilePath $ssh `
    -ArgumentList $arguments `
    -RedirectStandardOutput $script:DshRelayOutLog `
    -RedirectStandardError $script:DshRelayErrLog `
    -WindowStyle Hidden `
    -PassThru
}

function Start-VerifiedDshRelay {
  param(
    [Parameter(Mandatory = $true)][int]$RelayPort,
    [int]$LocalPort = $script:DshPort,
    [int]$MaxAttempts = 2
  )
  for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
    if (-not (Clear-DshRelayPort $RelayPort)) {
      Write-Step ("远端中继端口 {0} 仍被占用，继续尝试" -f $RelayPort)
    }
    $proc = $null
    try {
      $proc = Start-DshRelayTunnel -RelayPort $RelayPort -LocalPort $LocalPort
    } catch {
      Write-Step ("SSH 隧道启动失败：{0}" -f $_.Exception.Message)
    }
    Start-Sleep -Seconds 4
    $alive = $false
    if ($null -ne $proc) { $alive = Test-DshProcessAlive $proc.Id }
    $bound = Test-DshRelayPort $RelayPort
    if ($alive -and $bound) {
      Write-Step ("SSH 隧道已建立（远端端口 {0} 已监听）" -f $RelayPort)
      return $proc
    }
    Write-Step ("SSH 隧道第 {0}/{1} 次尝试失败：进程存活={2}，远端端口已监听={3}" -f $attempt, $MaxAttempts, $alive, $bound)
    if ($null -ne $proc -and $alive) {
      Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Seconds 3
  }
  return $null
}

function Save-DshRelayPid {
  param([int]$ProcessId)
  New-Item -ItemType Directory -Path $script:DshLogDirectory -Force | Out-Null
  Set-Content -LiteralPath $script:DshRelayPidFile -Value ([string]$ProcessId) -Encoding ascii
}

function Get-DshRelayStatePid {
  if (-not (Test-Path -LiteralPath $script:DshRelayPidFile)) { return 0 }
  $value = (Get-Content -LiteralPath $script:DshRelayPidFile -Raw -ErrorAction SilentlyContinue).Trim()
  if ($value -match '^\d+$') { return [int]$value }
  return 0
}

function Ensure-DshRelayTunnel {
  param(
    [Parameter(Mandatory = $true)][int]$RelayPort,
    [int]$LocalPort = $script:DshPort
  )
  $savedPid = Get-DshRelayStatePid
  if ($savedPid -gt 0 -and (Test-DshProcessAlive $savedPid)) {
    if (Test-DshRelayPort $RelayPort) {
      Write-Step ("SSH 隧道正常（远端端口 {0}）" -f $RelayPort)
      return $true
    }
    Write-Step '本地隧道进程存活但远端端口未监听，正在重建隧道'
    Stop-Process -Id $savedPid -Force -ErrorAction SilentlyContinue
  } elseif ($savedPid -gt 0) {
    Write-Step '本地隧道进程已退出，正在重建隧道'
  }
  $proc = Start-VerifiedDshRelay -RelayPort $RelayPort -LocalPort $LocalPort
  if ($null -ne $proc) {
    Save-DshRelayPid $proc.Id
    return $true
  }
  return $false
}

function Start-DshSupervisor {
  param([string]$ProjectRoot = $script:DshProjectRoot)
  $supervisorPath = Join-Path $ProjectRoot 'dsh-supervisor.ps1'
  if (-not (Test-Path -LiteralPath $supervisorPath)) {
    throw "dsh-supervisor.ps1 not found at $supervisorPath"
  }
  Start-Process -FilePath 'powershell.exe' `
    -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $supervisorPath) `
    -WorkingDirectory $ProjectRoot `
    -WindowStyle Hidden
  Write-Step '守护进程已启动（dsh-supervisor.ps1）'
}
