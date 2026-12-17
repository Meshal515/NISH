# Installs NISH for Windows as a person would, opens it, and proves its window and its own engine came up.
param([Parameter(Mandatory)][string]$Installer, [Parameter(Mandatory)][string]$Out)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
Start-Process -FilePath $Installer -ArgumentList '/S' -Wait
$exe = Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Filter 'NISH.exe' | Select-Object -First 1
if (-not $exe) { throw 'NISH.exe was not installed' }
"installed: $($exe.FullName)" | Tee-Object "$Out\check.txt"
if ($exe.FullName -match 't3') { throw 'NISH installed into a folder of T3 Code' }
$info = (Get-Item $exe.FullName).VersionInfo
"product: $($info.ProductName) $($info.ProductVersion)" | Tee-Object -Append "$Out\check.txt"
Start-Process $exe.FullName
$engine = $null
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep 3
  $window = Get-Process NISH -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
  $ids = @(Get-Process NISH -ErrorAction SilentlyContinue).Id
  $engine = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ids -contains $_.OwningProcess } | Select-Object -First 1
  if ($window -and $engine) { break }
}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
function Shot([string]$Name) {
  $area = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $image = New-Object System.Drawing.Bitmap $area.Width, $area.Height
  $graphics = [System.Drawing.Graphics]::FromImage($image)
  $graphics.CopyFromScreen($area.Left, $area.Top, 0, 0, $image.Size)
  $image.Save("$Out\$Name.png")
}
Start-Sleep 15
Shot 'first-open'
Start-Sleep 20
Shot 'settled'
"window: $($window.MainWindowTitle)" | Tee-Object -Append "$Out\check.txt"
"engine port: $($engine.LocalPort)" | Tee-Object -Append "$Out\check.txt"
"data folder: $(Test-Path "$env:USERPROFILE\.nish"), T3 folder untouched: $(-not (Test-Path "$env:USERPROFILE\.t3"))" | Tee-Object -Append "$Out\check.txt"
Copy-Item "$env:USERPROFILE\.nish\userdata\logs" "$Out\logs" -Recurse -ErrorAction SilentlyContinue
if ($window.MainWindowTitle -ne 'NISH') { throw "The window is titled '$($window.MainWindowTitle)'" }
if (-not $window) { throw 'NISH opened no window' }
if (-not $engine) { throw 'NISH did not start its engine' }
if (-not (Test-Path "$env:USERPROFILE\.nish")) { throw 'NISH did not use its own data folder' }
