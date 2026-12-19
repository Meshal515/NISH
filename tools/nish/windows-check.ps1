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
# Windows in Arabic, as the owner runs it: NISH has to follow the system's language, not the browser's.
Set-WinUserLanguageList -LanguageList ar-SA, en-US -Force
# A stand-in agent, so there is a chat to look at. It costs nothing and is never in the app.
$data = "$env:USERPROFILE\.nish\userdata"
New-Item -ItemType Directory -Force $data | Out-Null
$demo = (Resolve-Path "$PSScriptRoot\demo-agent.mjs").Path
@{ providerInstances = @{ demo = @{ driver = 'acpRegistry'; displayName = 'Claude'; enabled = $true
  config = @{ source = 'local'; commandPath = (Get-Command node).Source; commandArgs = @($demo) } } } } |
  ConvertTo-Json -Depth 8 | Set-Content -Encoding utf8NoBOM "$data\settings.json"
# A full-size monitor, as on a desk; the runner's own is 1024 wide.
try { Set-DisplayResolution -Width 1920 -Height 1080 -Force } catch { "resolution: $_" | Tee-Object -Append "$Out\check.txt" }
Start-Process $exe.FullName -ArgumentList '--remote-debugging-port=9333', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'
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
# Every screen of the installed app, photographed. Pictures are for people: a failed one never fails the check.
node "$PSScriptRoot\windows-shots.mjs" "$Out" 2>&1 | Tee-Object "$Out\shots.txt"
Shot 'after-shots'
Add-Type -AssemblyName Microsoft.VisualBasic
try { [Microsoft.VisualBasic.Interaction]::AppActivate($window.Id); [System.Windows.Forms.SendKeys]::SendWait('{F11}'); Start-Sleep 4; Shot 'f11'; [System.Windows.Forms.SendKeys]::SendWait('{F11}'); Start-Sleep 3; Shot 'f11-back' } catch { "f11: $_" }
$global:LASTEXITCODE = 0
Copy-Item "$env:USERPROFILE\.nish\userdata\logs" "$Out\logs" -Recurse -ErrorAction SilentlyContinue
if ($window.MainWindowTitle -ne 'NISH') { throw "The window is titled '$($window.MainWindowTitle)'" }
if (-not $window) { throw 'NISH opened no window' }
if (-not $engine) { throw 'NISH did not start its engine' }
if (-not (Test-Path "$env:USERPROFILE\.nish")) { throw 'NISH did not use its own data folder' }
