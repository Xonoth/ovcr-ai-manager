# npm run test:zip builds the current executable first (pretest:zip).
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName UIAutomationClient

$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$version = (Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json).version
$folder = '[OVCR] AI Manager-win32-x64'
$build = Join-Path $root "dist/$folder"
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$work = Join-Path $tempRoot ('ovcr-zip-' + [guid]::NewGuid().ToString('N'))
$profile = Join-Path $work 'profile'
$unpacked = Join-Path $work 'extracted'
$archive = Join-Path $work "OVCR-AI-Manager-$version.zip"
$process = $null
[void][IO.Directory]::CreateDirectory($profile)
try {
    [IO.Compression.ZipFile]::CreateFromDirectory($build, $archive, 'Optimal', $true)
    [IO.Compression.ZipFile]::ExtractToDirectory($archive, $unpacked)
    $appDir = Join-Path $unpacked $folder
    $exe = Join-Path $appDir '[OVCR] AI Manager.exe'
    # Keep Chromium's accessibility tree active even if another window covers the test.
    $process = Start-Process -FilePath $exe -WorkingDirectory $unpacked -PassThru -ArgumentList @(
        ('--user-data-dir="{0}"' -f $profile), '--force-renderer-accessibility', '--disable-backgrounding-occluded-windows'
    )
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    $loaded = $false
    $button = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'tabAccounts')
    do {
        Start-Sleep -Milliseconds 300
        $process.Refresh()
        if ($process.HasExited) { throw "Application exited early ($($process.ExitCode))." }
        if ($process.MainWindowHandle -eq 0 -or $process.MainWindowTitle -ne '[OVCR] AI Manager') { continue }
        try {
            $window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
            $tab = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $button)
            $loaded = $null -ne $tab -and -not $tab.Current.IsOffscreen
        } catch [System.Windows.Automation.ElementNotAvailableException] {
            # Chromium can replace the accessibility tree during startup.
        }
    } until ($loaded -or [DateTime]::UtcNow -ge $deadline)
    if (-not $loaded) { throw 'The Accounts tab did not appear in the extracted application.' }
    if (-not (Test-Path -LiteralPath (Join-Path $profile 'logs'))) { throw 'Temporary profile was not initialized.' }
    $out = [IO.Directory]::CreateDirectory((Join-Path $root 'dist/verified'))
    Copy-Item -LiteralPath $archive -Destination $out.FullName -Force
    Write-Output "Window and Accounts tab verified: $($out.FullName)/$(Split-Path -Leaf $archive)"
} finally {
    if ($process -and -not $process.HasExited) {
        [void]$process.CloseMainWindow()
        if (-not $process.WaitForExit(5000)) { $process.Kill(); $process.WaitForExit() }
    }
    $resolved = (Resolve-Path -LiteralPath $work).Path
    if ([IO.Path]::GetDirectoryName($resolved) -eq $tempRoot.TrimEnd('\') -and
        [IO.Path]::GetFileName($resolved) -match '^ovcr-zip-[0-9a-f]{32}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
