$projectRoot = Split-Path -Parent $PSCommandPath
$port = 3081
$bindHost = '0.0.0.0'
$url = "http://127.0.0.1:$port"
$logDirectory = Join-Path $env:TEMP 'deepseek-harness'
$relayHost = '124.221.145.182'
$relayUser = 'root'
$relayApi = 'https://ds.huiliyill.cn/_relay/register'
$relayKeyPath = Join-Path $env:USERPROFILE '.ssh\tencent_yeu.pem'
$relayConfigPath = Join-Path $env:USERPROFILE '.dsh\dsh-public-relay.json'
$settingsPath = Join-Path $env:USERPROFILE '.dsh\settings.yaml'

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
    throw 'This computer has not been registered for the multi-machine relay. Run scripts\setup-dsh-public-relay.ps1 with the registration token first.'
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
    throw 'The multi-machine relay did not return a valid assigned port.'
  }
  return $response
}

function Set-RelayPublicBase([string]$publicBaseUrl) {
  $content = if (Test-Path -LiteralPath $settingsPath) { Get-Content -LiteralPath $settingsPath -Raw } else { '' }
  $section = '(?ms)^remote-web-ui:\r?\n(?<body>(?:^  .*\r?\n)*)'
  $replacement = "remote-web-ui:`n"
  $changed = $false
  if ($content -match $section) {
    $body = $Matches.body
    if ($body -match '(?m)^  publicBaseUrl:.*$') {
      $body = [regex]::Replace($body, '(?m)^  publicBaseUrl:.*$', "  publicBaseUrl: $publicBaseUrl")
    } else {
      $body = "  publicBaseUrl: $publicBaseUrl`n$body"
    }
    $replacement += $body
    $next = [regex]::Replace($content, $section, $replacement, 1)
    $changed = $next -ne $content
    $content = $next
  } else {
    $content = "$content`nremote-web-ui:`n  publicBaseUrl: $publicBaseUrl`n  autoTunnel: false`n"
    $changed = $true
  }
  if ($changed) { Set-Content -LiteralPath $settingsPath -Value $content -Encoding utf8 }
  return $changed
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

$relayConfig = Get-RelayConfig
$registration = Register-RelayHost $relayConfig
$relayPort = [int]$registration.port
$settingsChanged = Set-RelayPublicBase $registration.publicBaseUrl

if ($settingsChanged -and (Test-DshServer)) {
  $listener = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($listener) { Stop-Process -Id $listener.OwningProcess -Force }
}

if (-not (Test-DshServer)) {
  $corepack = (Get-Command corepack.cmd -ErrorAction Stop).Source
  New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
  $env:DSH_ALLOW_LAN = '1'
  Start-Process -FilePath $corepack `
    -ArgumentList @('pnpm', 'dsh', 'web', '--host', $bindHost, '--port', $port, '--trusted-host', 'ds.huiliyill.cn') `
    -WorkingDirectory $projectRoot `
    -RedirectStandardOutput (Join-Path $logDirectory 'dsh-web-3081.out.log') `
    -RedirectStandardError (Join-Path $logDirectory 'dsh-web-3081.err.log') `
    -WindowStyle Hidden
  $deadline = (Get-Date).AddSeconds(30)
  while ((Get-Date) -lt $deadline) {
    if (Test-DshServer) { break }
    Start-Sleep -Seconds 1
  }
}

if (Test-DshServer) {
  New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
  Stop-ObsoleteDshRelays $relayPort
  if (-not (Test-DshRelay $relayPort)) {
    $ssh = (Get-Command ssh.exe -ErrorAction Stop).Source
    if (-not (Test-Path -LiteralPath $relayKeyPath)) { throw "SSH relay key was not found at $relayKeyPath" }
    Start-Process -FilePath $ssh `
      -ArgumentList @('-i', $relayKeyPath, '-N', '-T', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', '-o', 'StrictHostKeyChecking=accept-new', '-R', "127.0.0.1:$relayPort`:127.0.0.1:$port", "$relayUser@$relayHost") `
      -RedirectStandardOutput (Join-Path $logDirectory 'dsh-relay.out.log') `
      -RedirectStandardError (Join-Path $logDirectory 'dsh-relay.err.log') `
      -WindowStyle Hidden
  }
  Start-Process $url
} else {
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show('DeepSeek Harness failed to start. See the log files in your temporary folder.', 'DeepSeek Harness') | Out-Null
}
