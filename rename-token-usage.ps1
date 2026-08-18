$ErrorActionPreference = 'Stop'
$root = 'D:\DevCaches\dsh-token-usage'
$files = @(
  'src\index.ts',
  'src\invariant.ts',
  'src\types.ts',
  'src\client\index.ts',
  'lib\typert.host.js',
  'lib\client.js',
  'lib\typert.remote-client.d.ts',
  'lib\typert.remote-client.js',
  'lib\types\index.d.ts',
  'lib\types\client\index.d.ts',
  'lib\types\index.js',
  'lib\types\invariant.js',
  'lib\types\invariant.d.ts',
  'lib\types\types.d.ts',
  'lib\types\types.js'
)
$old = '@deepseek-ai/dsh-token-usage'
$new = 'dsh-token-usage'
$enc = New-Object System.Text.UTF8Encoding($false)
foreach ($rel in $files) {
  $path = Join-Path $root $rel
  $content = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
  if ($content.Contains($old)) {
    $content = $content.Replace($old, $new)
    [System.IO.File]::WriteAllText($path, $content, $enc)
    Write-Output ("updated: " + $rel)
  }
}
Write-Output 'DONE'
