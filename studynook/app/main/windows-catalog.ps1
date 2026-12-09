param([ValidateSet('StartMenu','Registry','Store','Running','Association')][string]$Provider)
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$ErrorActionPreference = 'Stop'
# StudyNook never opens a connection to another computer: a \\server\share path is not even checked for existence.
function IsRemote($p) { $p = [string]$p; return $p.StartsWith('\\') -or $p.StartsWith('//') }
function Emit($label, $exe, $publisher, $shortcut, $distinct, $aumid, $logo) {
    $exe = [Environment]::ExpandEnvironmentVariables([string]$exe)
    if ((IsRemote $exe) -or (IsRemote $shortcut)) { return }
    if (!$aumid -and (!$exe.EndsWith('.exe',[StringComparison]::OrdinalIgnoreCase) -or ![IO.File]::Exists($exe))) { return }
    [pscustomobject]@{label=$label;exe=$exe;publisher=$publisher;shortcut=$shortcut;distinctShortcut=[bool]$distinct;aumid=$aumid;logo=$logo;method=$Provider} | ConvertTo-Json -Compress
}
switch ($Provider) {
    'StartMenu' {
        $shell = New-Object -ComObject WScript.Shell
        foreach ($place in @('Programs','CommonPrograms')) {
            $folder = [Environment]::GetFolderPath($place)
            if (!$folder) { continue }
            foreach ($file in (Get-ChildItem -LiteralPath $folder -Filter '*.lnk' -File -Recurse -ErrorAction SilentlyContinue)) {
                try {
                    $link = $shell.CreateShortcut($file.FullName)
                    $target = [Environment]::ExpandEnvironmentVariables([string]$link.TargetPath)
                    $arguments = [string]$link.Arguments
                    if (IsRemote $target) { continue }
                    # Squirrel apps (Discord, Slack, the old Teams...) start through Update.exe --processStart X.exe;
                    # the program that runs (and gets blocked) is X.exe in the newest app-<version> folder.
                    if ([IO.Path]::GetFileName($target) -ieq 'Update.exe' -and $arguments -match '--processStart(?:AndWait)?\s+"?([^"]+?\.exe)"?(?:\s|$)') {
                        $inner = $Matches[1]
                        $root = Split-Path -LiteralPath $target
                        $real = Get-ChildItem -LiteralPath $root -Directory -Filter 'app-*' -ErrorAction SilentlyContinue |
                            Sort-Object { $v = $null; if ([version]::TryParse($_.Name.Substring(4), [ref]$v)) { $v } else { [version]'0.0' } } -Descending |
                            ForEach-Object { Join-Path $_.FullName $inner } | Where-Object { [IO.File]::Exists($_) } | Select-Object -First 1
                        if ($real) { Emit $file.BaseName $real '' $file.FullName '' '' ''; continue }
                    }
                    Emit $file.BaseName $target '' $file.FullName $arguments '' ''
                } catch { continue }
            }
        }
    }
    'Registry' {
        foreach ($hive in @('CurrentUser','LocalMachine')) {
            foreach ($view in @('Registry32','Registry64')) {
                try { $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive,$view) }
                catch { '{"partial":true}'; continue }
                foreach ($kind in @('App Paths','Uninstall')) {
                    try { $list = $base.OpenSubKey('SOFTWARE\Microsoft\Windows\CurrentVersion\' + $kind) }
                    catch { '{"partial":true}'; continue }
                    if (!$list) { continue }
                    foreach ($keyName in $list.GetSubKeyNames()) {
                        $key = $null
                        try {
                            $key = $list.OpenSubKey($keyName)
                            if ($kind -eq 'App Paths') {
                                $exe = ([string]$key.GetValue('')).Trim('"')
                                $name = [IO.Path]::GetFileNameWithoutExtension($exe)
                                if (!(IsRemote $exe) -and [IO.File]::Exists($exe)) {
                                    $info = [Diagnostics.FileVersionInfo]::GetVersionInfo($exe)
                                    if ($info.FileDescription) { $name = $info.FileDescription }
                                    Emit $name $exe $info.CompanyName '' $false '' ''
                                }
                            } elseif (!$key.GetValue('SystemComponent')) {
                                $name = [string]$key.GetValue('DisplayName')
                                $exe = ([string]$key.GetValue('DisplayIcon') -replace ',\s*-?\d+$','').Trim('"')
                                if ($name) { Emit $name $exe $key.GetValue('Publisher') '' $false '' '' }
                            }
                        } catch { continue } finally { if ($key) { $key.Dispose() } }
                    }
                    $list.Dispose()
                }
                $base.Dispose()
            }
        }
    }
    'Store' {
        $labels = @{}
        foreach ($item in (Get-StartApps)) { $labels[$item.AppID] = $item.Name }
        $emitted = @{}
        try { $packages = @(Get-AppxPackage) } catch { $packages = @(); '{"partial":true}' }
        foreach ($p in $packages) {
            if ($p.IsFramework -or $p.IsResourcePackage) { continue }
            try {
                $manifest = Get-AppxPackageManifest -Package $p.PackageFullName
                foreach ($app in $manifest.Package.Applications.Application) {
                    $id = $p.PackageFamilyName + '!' + [string]$app.Id
                    if (!$labels.ContainsKey($id)) { continue }
                    $exe = ''
                    if ($app.Executable -and $app.Executable -notmatch '\$') {
                        $candidate = Join-Path $p.InstallLocation ([string]$app.Executable)
                        if ($candidate -match '\.exe$') { $exe = $candidate }
                    }
                    $logo = ''
                    $logoRel = [string]$app.VisualElements.Square44x44Logo
                    if ($logoRel) {
                        $asset = Join-Path $p.InstallLocation $logoRel
                        if ([IO.File]::Exists($asset)) { $logo = $asset }
                        else {
                            $match = Get-ChildItem -LiteralPath ([IO.Path]::GetDirectoryName($asset)) -Filter (([IO.Path]::GetFileNameWithoutExtension($asset)) + '*.png') -File -ErrorAction SilentlyContinue | Select-Object -First 1
                            if ($match) { $logo = $match.FullName }
                        }
                    }
                    Emit $labels[$id] $exe $p.PublisherDisplayName '' $false $id $logo
                    $emitted[$id] = $true
                }
            } catch { continue }
        }
        foreach ($id in $labels.Keys) {
            if ($id -match '^[\w.-]+_[\w]+![\w.-]+$' -and !$emitted.ContainsKey($id)) { Emit $labels[$id] '' '' '' $false $id '' }
        }
    }
    'Running' {
        foreach ($p in (Get-Process | Where-Object MainWindowHandle -ne 0)) {
            try {
                $info = $p.MainModule.FileVersionInfo
                $name = if ($info.ProductName) { $info.ProductName } else { $p.ProcessName }
                Emit $name $p.Path $info.CompanyName '' $false '' ''
            } catch { continue }
        }
    }
    'Association' {
        Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class NookAssociation {
  [DllImport("Shlwapi.dll", CharSet=CharSet.Unicode)]
  public static extern uint AssocQueryString(uint flags, uint kind, string association, string verb, StringBuilder buffer, ref uint size);
}
'@
        $size = [uint32]32768
        $value = New-Object Text.StringBuilder ([int]$size)
        if ([NookAssociation]::AssocQueryString(0,2,$env:NOOK_ASSOCIATION,'open',$value,[ref]$size) -eq 0) { $value.ToString() }
    }
}
