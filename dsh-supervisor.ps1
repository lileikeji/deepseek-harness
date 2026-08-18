param(
  [int]$IntervalSeconds = 12,
  [int]$WebStartupTimeoutSeconds = 120,
  [int]$RelayCheckIntervalSeconds = 30,
  [int]$RestartAfterUnhealthyChecks = 2,
  [switch]$Once
)

$ErrorActionPreference = 'Continue'
$projectRoot = Split-Path -Parent $PSCommandPath
. (Join-Path $projectRoot 'dsh-common.ps1')

function Write-SupervisorLog([string]$Message) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  try {
    New-Item -ItemType Directory -Path $script:DshLogDirectory -Force | Out-Null
    Add-Content -LiteralPath $script:DshSupervisorLog -Value $line -Encoding UTF8
  } catch { }
  Write-Output $line
}

Import-RegistryEnv 'AIJWS_API_KEY'

$mutex = New-Object System.Threading.Mutex($false, 'DshSupervisor-3081')
$ownsMutex = $false
try {
  if (-not $mutex.WaitOne(0)) {
    Write-SupervisorLog '已有 dsh-supervisor 在运行，本次退出'
    exit 0
  }
  $ownsMutex = $true
  Write-SupervisorLog 'dsh-supervisor 启动'

  $relayPort = 0
  $webStarting = $false
  $lastWebStartAt = [DateTime]::MinValue
  $lastWebHealthy = $false
  $unhealthyCount = 0
  $lastRelayCheckAt = [DateTime]::MinValue

  while ($true) {
    try {
      if ($relayPort -le 0) {
        try {
          $relayConfig = Get-RelayConfig
          $registration = Register-RelayHost $relayConfig
          $relayPort = [int]$registration.port
          $publicBaseUrl = [string]$registration.publicBaseUrl
          Write-SupervisorLog ("中继注册成功：端口 {0}，公网 {1}" -f $relayPort, $publicBaseUrl)
        } catch {
          Write-SupervisorLog ("中继注册失败：{0}" -f $_.Exception.Message)
        }
      }

      $webOk = Test-DshServer -Port $script:DshPort
      if ($webOk) {
        if (-not $lastWebHealthy) { Write-SupervisorLog 'web 服务已恢复/就绪' }
        $lastWebHealthy = $true
        $unhealthyCount = 0
        $webStarting = $false
      } else {
        if ($lastWebHealthy) { Write-SupervisorLog 'web 服务健康检查未通过' }
        $lastWebHealthy = $false
        $elapsed = if ($webStarting) { (Get-Date) - $lastWebStartAt } else { [TimeSpan]::FromSeconds([int]::MaxValue) }
        if ($webStarting -and $elapsed.TotalSeconds -lt $WebStartupTimeoutSeconds) {
          Write-SupervisorLog ("web 启动中，已等待 {0} 秒" -f [int]$elapsed.TotalSeconds)
        } elseif ($unhealthyCount -lt $RestartAfterUnhealthyChecks) {
          $unhealthyCount++
          Write-SupervisorLog ("web 健康检查未通过 {0}/{1}，暂不重启" -f $unhealthyCount, $RestartAfterUnhealthyChecks)
        } else {
          $unhealthyCount = 0
          $webStarting = $true
          $lastWebStartAt = Get-Date
          Write-SupervisorLog '开始重启 web 服务'
          Stop-DshPortOwner -Port $script:DshPort
          Clear-StaleMarketHotMounts
          try {
            $webProc = Start-DshWebProcess -Port $script:DshPort
            Write-SupervisorLog ("web 进程已启动 PID {0}" -f $webProc.Id)
          } catch {
            Write-SupervisorLog ("web 进程启动失败：{0}" -f $_.Exception.Message)
          }
        }
      }

      if ($webOk -and $relayPort -gt 0 -and ((Get-Date) - $lastRelayCheckAt).TotalSeconds -ge $RelayCheckIntervalSeconds) {
        $lastRelayCheckAt = Get-Date
        try {
          $relayOk = Ensure-DshRelayTunnel -RelayPort $relayPort -LocalPort $script:DshPort
          Write-SupervisorLog ("中继隧道检查：{0}" -f $(if ($relayOk) { '正常' } else { '异常，下轮重试' }))
        } catch {
          Write-SupervisorLog ("中继隧道检查失败：{0} | STACK: {1}" -f $_.Exception.Message, $_.ScriptStackTrace)
        }
      }
    } catch {
      Write-SupervisorLog ("守护循环异常：{0}" -f $_.Exception.ToString())
    }
    if ($Once) { break }
    Start-Sleep -Seconds $IntervalSeconds
  }
} finally {
  if ($ownsMutex) {
    try { $mutex.ReleaseMutex() } catch { }
  }
  $mutex.Dispose()
}
