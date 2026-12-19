# Sizes NISH's real window: "max", "min" (as small as the app allows) or "1280x800". Test-only.
param([Parameter(Mandatory)][string]$Size)
Add-Type -Namespace Nish -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool r);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
'@
$h = (Get-Process NISH | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1).MainWindowHandle
[void][Nish.Win]::SetForegroundWindow($h)
if ($Size -eq 'max') { [void][Nish.Win]::ShowWindow($h, 3); 'maximised'; exit 0 }
[void][Nish.Win]::ShowWindow($h, 9)
$w, $t = if ($Size -eq 'min') { 100, 100 } else { $Size -split 'x' }
[void][Nish.Win]::MoveWindow($h, 0, 0, [int]$w, [int]$t, $true)
"moved to $w x $t"
