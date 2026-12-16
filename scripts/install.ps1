# Installs (or updates) the Photocard mod into the Herdr app.
# Your photos live in <app home>\photocard\photos and are never touched.
#   powershell -ExecutionPolicy Bypass -File scripts\install.ps1 [-CopyLayout | -NoLayoutCopy]
param(
    # On first install from a built-in layout: switch to a personal copy without asking.
    [switch]$CopyLayout,
    # On first install from a built-in layout: don't copy it (the panel then can't dock by itself).
    [switch]$NoLayoutCopy
)
$ErrorActionPreference = 'Stop'
$builtInLayouts = @('main', 'terminals', 'win98')

$source = Join-Path $PSScriptRoot '..\mods\photocard' | Resolve-Path
$appHome = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $HOME '.config\herdr-app' }
if (-not (Test-Path (Join-Path $appHome 'mods'))) {
    throw "Herdr app folder not found at $appHome. Install and start the Herdr app first."
}

$target = Join-Path $appHome 'mods\photocard'
$staging = Join-Path $appHome '.photocard-staging'
$previous = Join-Path $appHome '.photocard-old'
$firstInstall = -not (Test-Path $target)
$app = Get-Command herdr-app -ErrorAction SilentlyContinue

# herdr-app is a windowed program: run it and wait explicitly to get its output and exit code.
function Invoke-HerdrApp([string[]]$Arguments) {
    $out = [System.IO.Path]::GetTempFileName()
    try {
        $p = Start-Process -FilePath $app.Source -ArgumentList $Arguments -NoNewWindow -Wait -PassThru -RedirectStandardOutput $out
        [pscustomobject]@{ ExitCode = $p.ExitCode; Output = "$(Get-Content -Raw $out)".Trim() }
    } finally {
        Remove-Item $out -ErrorAction SilentlyContinue
    }
}

# A link (a developer's live copy) is removed itself; its target is left alone.
function Remove-Folder([string]$Path) {
    if (-not (Test-Path $Path)) { return }
    $item = Get-Item -Force $Path
    if ($item.LinkType) { $item.Delete() } else { Remove-Item -Recurse -Force $Path }
}

function Confirm-LayoutCopy([string]$Layout) {
    if ($CopyLayout) { return $true }
    if ($NoLayoutCopy) { return $false }
    if (-not [Environment]::UserInteractive -or [Console]::IsInputRedirected) { return $false }
    $answer = Read-Host "Herdr is showing its built-in '$Layout' layout, where new panels can't dock. Switch to your own copy of it? Ctrl+Shift+L switches back [Y/n]"
    return $answer -notmatch '^\s*n'
}

# A new mod docks itself into the shown layout, but Herdr's own layouts are read-only.
if ($firstInstall -and $app) {
    $status = Invoke-HerdrApp @('status')
    $layout = if ($status.ExitCode -eq 0 -and $status.Output) { ($status.Output | ConvertFrom-Json).layout } else { $null }
    if (-not $layout) {
        Write-Warning "Herdr isn't running. Start it before installing so the panel can dock on the right."
    } elseif ($layout -in $builtInLayouts) {
        if (Confirm-LayoutCopy $layout) {
            $clone = Invoke-HerdrApp @('do', 'layout.clone', "`"{\`"name\`":\`"$layout\`"}`"")
            if ($clone.ExitCode -eq 0) {
                Write-Host "Switched to your own copy of the '$layout' layout (Ctrl+Shift+L switches layouts)."
                Start-Sleep -Seconds 1
            } else {
                Write-Warning "Couldn't copy the '$layout' layout: $($clone.Output)"
            }
        } else {
            Write-Warning ("The panel can't dock into the built-in '$layout' layout. To show it: run 'Duplicate layout' " +
                "from the palette, delete $target, then run this installer again.")
        }
    }
}

# Stage outside mods\ and swap folders with two renames, so the app never loads a half-copied
# mod and the mod is never missing from a layout that shows it.
Remove-Folder $staging
Remove-Folder $previous
Copy-Item -Recurse $source $staging
if (Test-Path $target) { Move-Item $target $previous }
Move-Item $staging $target
Remove-Folder $previous

New-Item -ItemType Directory -Force (Join-Path $appHome 'photocard\photos') | Out-Null
Write-Host "Installed Photocard to $target"

if ($app) {
    $check = Invoke-HerdrApp @('check', "`"$target`"")
    Write-Host $check.Output
    if ($check.ExitCode -ne 0) { throw "herdr-app check failed (exit $($check.ExitCode))" }
}
Write-Host "Add photos: drop them on the panel, use the gear > Add photos, or copy them to $(Join-Path $appHome 'photocard\photos')"
