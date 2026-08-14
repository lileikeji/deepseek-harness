param(
  [Parameter(Mandatory = $true)]
  [string]$JoinToken
)

$configPath = Join-Path $env:USERPROFILE '.dsh\dsh-public-relay.json'
$bytes = New-Object byte[] 32
$generator = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
try { $generator.GetBytes($bytes) } finally { $generator.Dispose() }
$secret = ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
$config = [ordered]@{
  hostId = $secret.Substring(0, 32)
  deviceSecret = $secret
  joinToken = $JoinToken
}
New-Item -ItemType Directory -Path (Split-Path -Parent $configPath) -Force | Out-Null
$config | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding utf8
Write-Output 'Multi-machine relay initialized. Run launch-dsh.ps1 to establish this computer relay.'
