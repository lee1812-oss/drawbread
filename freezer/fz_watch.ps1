# fz_watch.ps1 v002 (2026-12-15 jojo) - factory corridor PC: reopen freezer watch windows if closed
# Runs every 5 min (task JojoBiseo_FreezerWindows). Each cam.html window title ends with [fzN] (cam.html v042+).
$ErrorActionPreference = 'SilentlyContinue'
$log = 'C:\jojo\fz_watch.log'
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$wins = @(
  @{ tag = '[fz1]'; args = '--profile-directory="Profile 1" --app=https://lee1812-oss.github.io/drawbread/freezer/cam.html' },
  @{ tag = '[fz3]'; args = '--profile-directory="Profile 1" --app=https://lee1812-oss.github.io/drawbread/freezer/cam.html?cam=3' }
)
if (Test-Path 'C:\jojo\fz_watch_off.txt') { exit }
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Runtime.InteropServices;
public class FzW {
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  public static string All() { var sb = new StringBuilder(); EnumWindows((h, l) => { if (IsWindowVisible(h)) { var t = new StringBuilder(512); GetWindowText(h, t, 512); if (t.Length > 0) sb.AppendLine(t.ToString()); } return true; }, IntPtr.Zero); return sb.ToString(); }
}
"@
$titles = [FzW]::All()
$opened = 0
foreach ($w in $wins) {
  if ($titles.IndexOf($w.tag) -lt 0) {
    Start-Process -FilePath $chrome -ArgumentList $w.args
    Add-Content $log ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' reopen ' + $w.tag)
    $opened++
    Start-Sleep -Seconds 20
  }
}
if ($opened -eq 0) { Set-Content 'C:\jojo\fz_watch_last_ok.txt' (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') }
