$projectRoot = Split-Path -Parent $PSCommandPath
$port = 3081
$bindHost = '0.0.0.0'
$url = "http://127.0.0.1:$port"
$logDirectory = Join-Path $env:TEMP 'deepseek-harness'
$outLog = Join-Path $logDirectory 'dsh-web-3081.out.log'
$errLog = Join-Path $logDirectory 'dsh-web-3081.err.log'
$relayHost = '124.221.145.182'
$relayUser = 'root'
$relayApi = 'https://ds.huiliyill.cn/_relay/register'
$relayKeyPath = Join-Path $env:USERPROFILE '.ssh\tencent_yeu.pem'
$relayConfigPath = Join-Path $env:USERPROFILE '.dsh\dsh-public-relay.json'
$settingsPath = Join-Path $env:USERPROFILE '.dsh\settings.yaml'
$profileMarketDir = Join-Path $env:USERPROFILE '.dsh\profiles\web\.dsh-market'

# 启动器与守护进程共用中继/探活/隧道工具，避免两处逻辑漂移
. (Join-Path $projectRoot 'dsh-common.ps1')

try { $host.UI.RawUI.WindowTitle = 'DeepSeek Harness Launcher' } catch { }

function Write-Step([string]$msg) {
  Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $msg)
}

# 从注册表回填模型网关密钥：桌面快捷方式启动时，explorer 等父进程的环境变量
# 可能尚未刷新，导致新开的 PowerShell 看不到注册表里新加的 API key。
# 这里在启动子进程前显式注入，确保 aijws 等 provider 每次都能带上密钥。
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

Import-RegistryEnv 'AIJWS_API_KEY'

function Wait-Key {
  Write-Host "按任意键关闭窗口 ..."
  try { $null = $host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown') } catch { }
}

function New-RelaySecret {
  $bytes = New-Object byte[] 32
  $generator = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
  try { $generator.GetBytes($bytes) } finally { $generator.Dispose() }
  return ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}

function Get-RelayConfig {
  if (Test-Path -LiteralPath $relayConfigPath) {
    return Get-Content -LiteralPath $relayConfigPath -Raw | ConvertFrom-Json
  }
  if ([string]::IsNullOrWhiteSpace($env:DSH_RELAY_JOIN_TOKEN)) {
    throw '本机尚未注册多机中继。请先用注册 token 运行 scripts\setup-dsh-public-relay.ps1。'
  }
  $config = [ordered]@{
    hostId = (New-RelaySecret).Substring(0, 32)
    deviceSecret = New-RelaySecret
    joinToken = $env:DSH_RELAY_JOIN_TOKEN
  }
  New-Item -ItemType Directory -Path (Split-Path -Parent $relayConfigPath) -Force | Out-Null
  $config | ConvertTo-Json | Set-Content -LiteralPath $relayConfigPath -Encoding utf8
  return [pscustomobject]$config
}

function Register-RelayHost($config) {
  $body = @{ hostId = $config.hostId; deviceSecret = $config.deviceSecret } | ConvertTo-Json -Compress
  $response = Invoke-RestMethod -Uri $relayApi -Method Post -Headers @{ Authorization = "Bearer $($config.joinToken)" } `
    -ContentType 'application/json' -Body $body -TimeoutSec 15
  if ($response.ok -ne $true -or $response.port -lt 1) {
    throw '多机中继未返回有效的分配端口。'
  }
  return $response
}

function Set-RelayPublicBase([string]$publicBaseUrl) {
  # 用 .NET 显式按 UTF-8 读写，避免 PowerShell 5.1 无 BOM 时按 GBK 误解码导致中文名损坏
  $enc = New-Object System.Text.UTF8Encoding($true)   # UTF-8 带 BOM
  if (-not (Test-Path -LiteralPath $settingsPath)) {
    [System.IO.File]::WriteAllText($settingsPath, "remote-web-ui:`r`n  publicBaseUrl: $publicBaseUrl`r`n  autoTunnel: false`r`n", $enc)
    return $true
  }
  $oldContent = [System.IO.File]::ReadAllText($settingsPath, [System.Text.Encoding]::UTF8)
  $lines = [System.IO.File]::ReadAllLines($settingsPath, [System.Text.Encoding]::UTF8)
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
      # 只处理该块后续的缩进行，绝不触碰其它顶层的键（如 pet.name）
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
    [System.IO.File]::WriteAllText($settingsPath, $newContent, $enc)
    return $true
  }
  return $false
}

function Test-DshServer {
  try {
    $page = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
    if ($page.StatusCode -ne 200) { return $false }
    $probe = '{"type":"client-request","rpcId":"startup-check","method":"llm.providers","payload":{}}'
    $response = Invoke-RestMethod -Uri "$url/api/llm.providers" -Method Post `
      -ContentType 'application/json' -Body $probe -TimeoutSec 3
    return $response.result.ok -eq $true
  } catch { return $false }
}

function Test-DshRelay([int]$relayPort) {
  $expected = "127.0.0.1:$relayPort`:127.0.0.1:$port"
  return @(Get-CimInstance Win32_Process -Filter "Name = 'ssh.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*$expected*" }).Count -gt 0
}

function Stop-ObsoleteDshRelays([int]$relayPort) {
  Get-CimInstance Win32_Process -Filter "Name = 'ssh.exe'" -ErrorAction SilentlyContinue |
    Where-Object {
      $_.CommandLine -match '-R\s+127\.0\.0\.1:\d+:127\.0\.0\.1:3081' -and
      $_.CommandLine -notlike "*127.0.0.1:$relayPort`:127.0.0.1:$port*"
    } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
}

function Clear-StaleMarketHotMounts {
  # dshmarket 启动时本应清掉 hot-*.yml（临时热装载输入），但若上次启动在
  # market host 就绪前崩溃，残留文件会导致下一次启动插件树冲突而反复失败。
  # 这里在拉起服务前做同样的清理，让这类故障自愈。bundle 层的真实安装状态
  # 保存在 profile 的 package.json 中，不受影响。
  if (-not (Test-Path -LiteralPath $profileMarketDir)) { return }
  Get-ChildItem -LiteralPath $profileMarketDir -Filter 'hot-*.yml' -ErrorAction SilentlyContinue |
    ForEach-Object {
      Write-Step ("清理市场热装载残留: " + $_.Name)
      Remove-Item -LiteralPath $_.FullName -Force
    }
}

try {
  Clear-StaleMarketHotMounts

  Write-Step "正在注册中继节点 ..."
  $relayConfig = Get-RelayConfig
  $registration = Register-RelayHost $relayConfig
  $relayPort = [int]$registration.port
  $publicBaseUrl = $registration.publicBaseUrl
  Write-Step ("中继注册成功：分配端口 {0}，公网地址 {1}" -f $relayPort, $publicBaseUrl)

  $settingsChanged = Set-RelayPublicBase $publicBaseUrl

  if ($settingsChanged -and (Test-DshServer)) {
    Stop-DshPortOwner -Port $port
  }

  if (-not (Test-DshServer)) {
    # 如果 3081 被某个不响应的僵尸进程占着，先清掉，避免新进程 EADDRINUSE 起不来
    Stop-DshPortOwner -Port $port
    Write-Step "3081 端口服务未运行，正在启动（首次启动需安装依赖，可能需 1-2 分钟）..."
    $corepack = (Get-Command corepack.cmd -ErrorAction Stop).Source
    New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
    $env:DSH_ALLOW_LAN = '1'
    # 必须在启动前注入 sharp 的 CJS 预加载，否则 web 端加载 vision-toolkit /
    # attachment-local 时会因 ERR_DLOPEN_FAILED 起不来（Node 24 + sharp 0.35 的兼容问题）
    $env:NODE_OPTIONS = '--require E:/deepseek-harness/preload-sharp.cjs'
    Start-Process -FilePath $corepack `
      -ArgumentList @('pnpm', 'dsh', 'web', '--host', $bindHost, '--port', $port, '--trusted-host', 'ds.huiliyill.cn') `
      -WorkingDirectory $projectRoot `
      -RedirectStandardOutput $outLog `
      -RedirectStandardError $errLog `
      -WindowStyle Hidden

    $deadline = (Get-Date).AddSeconds(90)
    while ((Get-Date) -lt $deadline) {
      if (Test-DshServer) { break }
      Start-Sleep -Seconds 5
      Write-Step "  等待服务就绪 ..."
    }
  }

  if (Test-DshServer) {
    Write-Step "服务已就绪：$url"
    New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
    if (Ensure-DshRelayTunnel -RelayPort $relayPort -LocalPort $port) {
      Write-Step "SSH 反向隧道已确认（远端端口 $relayPort）"
    } else {
      Write-Step "警告：SSH 反向隧道暂时未建立，守护进程会继续重试"
    }
    try { Start-DshSupervisor } catch { Write-Step ("守护进程启动失败：" + $_.Exception.Message) }

    Write-Host ""
    Write-Step "启动完成！"
    Write-Host "  本机访问 : $url"
    Write-Host "  公网访问 : $publicBaseUrl"
    Write-Host ""
    Start-Process $url
    Write-Host "浏览器已打开，按任意键关闭本窗口 ..."
    try { $null = $host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown') } catch { }
  } else {
    Write-Host ""
    Write-Step "服务启动超时或失败，请查看日志："
    try { Start-DshSupervisor } catch { Write-Step ("守护进程启动失败：" + $_.Exception.Message) }
    Write-Host "  输出日志 : $outLog"
    Write-Host "  错误日志 : $errLog"
    Write-Host ""
    Write-Host "---- 输出日志末尾 20 行 ----"
    if (Test-Path -LiteralPath $outLog) { Get-Content -LiteralPath $outLog -Tail 20 }
    Write-Host "---- 错误日志末尾 20 行 ----"
    if (Test-Path -LiteralPath $errLog) { Get-Content -LiteralPath $errLog -Tail 20 }
    Write-Host ""
    Wait-Key
  }
} catch {
  Write-Host ""
  Write-Step ("启动失败：" + $_.Exception.Message)
  try { Start-DshSupervisor } catch { Write-Step ("守护进程启动失败：" + $_.Exception.Message) }
  Write-Host "日志目录：$logDirectory"
  Write-Host ""
  Wait-Key
}
