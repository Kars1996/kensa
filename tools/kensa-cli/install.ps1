# Build the kensa command and put it on the PATH, for this Windows user only.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $here
try { cargo build --release } finally { Pop-Location }
$bin = Join-Path $env:USERPROFILE '.kensa\bin'
New-Item -ItemType Directory -Force $bin | Out-Null
Copy-Item (Join-Path $here 'target\release\kensa.exe') (Join-Path $bin 'kensa.exe') -Force
$path = [Environment]::GetEnvironmentVariable('Path', 'User')
if (($path -split ';') -notcontains $bin) {
  [Environment]::SetEnvironmentVariable('Path', "$path;$bin", 'User')
  Write-Host "Added $bin to your PATH. Open a new terminal to use it."
}
Write-Host "Installed: $bin\kensa.exe"
