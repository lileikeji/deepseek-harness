$ErrorActionPreference = 'Continue'

$settingsPath = Join-Path $env:USERPROFILE '.dsh\settings.yaml'
if (Test-Path -LiteralPath $settingsPath) {
  Write-Output '==== settings.yaml ===='
  Get-Content -LiteralPath $settingsPath -Raw
}

$relayConfig = Join-Path $env:USERPROFILE '.dsh\dsh-public-relay.json'
if (Test-Path -LiteralPath $relayConfig) {
  Write-Output '==== relay config ===='
  Get-Content -LiteralPath $relayConfig -Raw
}

Write-Output '==== relay scripts in harness ===='
Get-ChildItem -LiteralPath 'E:\deepseek-harness\scripts' -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -match 'relay|public' } |
  ForEach-Object { Write-Output $_.FullName }
