# Installs (or updates) the Photocard mod into the Herdr app.
# Your photos live in <app home>\photocard\photos and are never touched.
#   powershell -ExecutionPolicy Bypass -File scripts\install.ps1 [-CopyLayout | -NoLayoutCopy] [-GoalHook | -NoGoalHook]
param(
    # When Herdr is showing a built-in layout: switch to a personal copy without asking.
    [switch]$CopyLayout,
    # When Herdr is showing a built-in layout: don't copy it (the panel then can't dock by itself).
    [switch]$NoLayoutCopy,
    # Show Claude Code's task list on the Session goal card: adds a hook to Claude Code's settings without asking.
    [switch]$GoalHook,
    # Don't add that hook, and don't ask.
    [switch]$NoGoalHook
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
$panelSize = (Get-Content -Raw (Join-Path $source 'mod.json') | ConvertFrom-Json).size
$app = Get-Command herdr-app -ErrorAction SilentlyContinue
$claudeDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME '.claude' }
$claudeSettings = Join-Path $claudeDir 'settings.json'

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

function Confirm-GoalHook {
    if ($GoalHook) { return $true }
    if ($NoGoalHook) { return $false }
    if (-not [Environment]::UserInteractive -or [Console]::IsInputRedirected) { return $false }
    Write-Host "The Session goal card can show Claude Code's task list. That needs a small hook in Claude Code's"
    Write-Host "settings ($claudeSettings): it runs only when Claude changes its tasks and only writes $(Join-Path $appHome 'photocard\goals')."
    $answer = Read-Host "Add it? You can remove it any time with the uninstaller [y/N]"
    return $answer -match '^\s*y'
}

# Node 18 or newer runs the hook. Without it the card still shows each agent's live status.
function Test-Node {
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) { return $false }
    & $node.Source -e "process.exit(+process.versions.node.split('.')[0] >= 18 ? 0 : 1)" 2>$null
    return $LASTEXITCODE -eq 0
}

# A link (a developer's live copy) is removed itself; its target is left alone.
function Remove-Folder([string]$Path) {
    if (-not (Test-Path $Path)) { return }
    $item = Get-Item -Force $Path
    if ($item.LinkType) { $item.Delete() } else { Remove-Item -Recurse -Force $Path }
}

function Test-DockedInPersonalLayout([string]$AppHome) {
    $layoutDir = Join-Path $AppHome 'layouts'
    foreach ($file in @(Get-ChildItem -Path $layoutDir -Filter '*.json' -File -ErrorAction SilentlyContinue)) {
        if ($file.BaseName -in $builtInLayouts) { continue }
        try {
            if ([System.IO.File]::ReadAllText($file.FullName) -match '"mod"\s*:\s*"photocard"') { return $true }
        } catch {
            continue
        }
    }
    return $false
}

function Confirm-LayoutCopy([string]$Layout) {
    if ($CopyLayout) { return $true }
    if ($NoLayoutCopy) { return $false }
    if (-not [Environment]::UserInteractive -or [Console]::IsInputRedirected) { return $false }
    $answer = Read-Host "Herdr is showing its built-in '$Layout' layout, where new panels can't dock. Switch to your own copy of it? Ctrl+Shift+L switches back [Y/n]"
    return $answer -notmatch '^\s*n'
}

# The layout Herdr is showing, or $null when it isn't running.
function Get-ShownLayout {
    $status = Invoke-HerdrApp @('status')
    if ($status.ExitCode -ne 0 -or -not $status.Output) { return $null }
    try { return ($status.Output | ConvertFrom-Json).layout } catch { return $null }
}

# Herdr docks a mod by itself only the first time it sees its folder, and keeps the names it has
# seen in seen.json. Called while Herdr runs, so a folder already on disk has been seen.
function Test-SeenByHerdr {
    if (Test-Path $target) { return $true }
    $seenFile = Join-Path $appHome 'seen.json'
    return (Test-Path $seenFile) -and ([System.IO.File]::ReadAllText($seenFile) -match '"photocard"')
}

# Windows PowerShell rewrites "\/Date(...)\/" strings, and PowerShell 7 before -DateKind rewrites
# ISO dates: refuse such files rather than change a value silently.
$keepsDates = (Get-Command ConvertFrom-Json).Parameters.ContainsKey('DateKind')
function Test-DatesAtRisk([string]$Text) {
    if ($Text -match '\\/Date\(') { return $true }
    return (-not $keepsDates) -and ($Text -match '"\d{4}-\d\d-\d\dT\d\d:\d\d')
}

# Every node of a layout tree, outermost first.
function Get-LayoutNodes($Root) {
    $level = @($Root)
    while ($level.Count -gt 0) {
        $level
        $level = @($level | ForEach-Object { if ($_.children -is [System.Array]) { $_.children } } |
            Where-Object { $_ -is [System.Management.Automation.PSCustomObject] })
    }
}

# Adds the panel at the end of the layout's outermost row, where Herdr docks a new mod placed on
# the right. Returns why it couldn't, or $null.
function Add-PanelBlock([string]$Layout) {
    $file = Join-Path $appHome "layouts\$Layout.json"
    if (-not (Test-Path $file)) { return "$file wasn't found" }
    $text = [System.IO.File]::ReadAllText($file)
    if ($text -match '"mod"\s*:\s*"photocard"') { return $null }
    if (Test-DatesAtRisk $text) { return "it holds dates this PowerShell would rewrite" }
    try {
        $tree = if ($keepsDates) { ConvertFrom-Json $text -DateKind String } else { ConvertFrom-Json $text }
    } catch {
        return "it couldn't be read as JSON"
    }
    $nodes = @(Get-LayoutNodes $tree)
    if ($nodes | Where-Object { $_.id -eq 'photocard' }) { return "another part of it already has the id 'photocard'" }
    $row = $nodes | Where-Object { $_.type -eq 'row' -and $_.children -is [System.Array] } | Select-Object -First 1
    if (-not $row) { return "it has no row to put the panel in" }
    $block = [pscustomobject]@{
        id = 'photocard'; type = 'block'; content = [pscustomobject]@{ mod = 'photocard' }; size = [pscustomobject]@{ px = $panelSize }
    }
    $row.children = [object[]]@($row.children) + $block
    $temp = "$file.photocard-tmp"
    [System.IO.File]::WriteAllText($temp, (ConvertTo-Json -InputObject $tree -Depth 100), (New-Object System.Text.UTF8Encoding $false))
    # [NullString]: PowerShell passes a plain $null to .NET as "", which Replace rejects as a path.
    [System.IO.File]::Replace($temp, $file, [NullString]::Value)
    return $null
}

# A new mod docks itself into the shown layout, but Herdr's own layouts are read-only.
# Check whenever Photocard isn't in any personal layout yet, not only on the first copy: a
# non-interactive first run or a closed app leaves the mod on disk without docking it. Once it
# is docked somewhere, -CopyLayout changes nothing: another copy wouldn't have the panel.
$addPanelToCopy = $false
if ($app -and -not (Test-DockedInPersonalLayout $appHome)) {
    $layout = Get-ShownLayout
    if (-not $layout) {
        Write-Warning "Herdr isn't running. Start it before installing so the panel can dock on the right."
    } elseif ($layout -in $builtInLayouts) {
        if (Confirm-LayoutCopy $layout) {
            $seen = Test-SeenByHerdr
            $clone = Invoke-HerdrApp @('do', 'layout.clone', "`"{\`"name\`":\`"$layout\`"}`"")
            if ($clone.ExitCode -eq 0) {
                Write-Host "Switched to your own copy of the '$layout' layout (Ctrl+Shift+L switches layouts)."
                Start-Sleep -Seconds 1
                $addPanelToCopy = $seen
            } else {
                Write-Warning "Couldn't copy the '$layout' layout: $($clone.Output)"
            }
        } else {
            Write-Warning ("The panel can't dock into the built-in '$layout' layout, so it won't appear (and its " +
                "palette commands won't work) until you switch to a personal layout. Run again with -CopyLayout, " +
                "or run 'Duplicate layout' from the palette.")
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

# Herdr has seen Photocard already, so it won't dock it into the new copy: add the block here,
# now that the mod is in place (a layout naming a missing mod can make Herdr fall back).
if ($addPanelToCopy) {
    $copy = Get-ShownLayout
    $problem = if (-not $copy -or $copy -in $builtInLayouts) { "Herdr isn't showing it" } else { Add-PanelBlock $copy }
    if ($problem) {
        $copyName = if ($copy -and $copy -notin $builtInLayouts) { $copy } else { "$layout-copy" }
        Write-Warning ("Couldn't add the panel to your '$copyName' layout: $problem. Herdr docks a mod by itself only " +
            "the first time it sees it, so add {`"id`": `"photocard`", `"type`": `"block`", `"content`": {`"mod`": `"photocard`"}} " +
            "to the `"children`" of a row in $(Join-Path $appHome "layouts\$copyName.json"), or switch to the built-in " +
            "Herdr layout with Ctrl+Shift+L and run this again with -CopyLayout.")
    } else {
        Write-Host "Added the panel to your '$copy' layout."
    }
}

if ($app) {
    $check = Invoke-HerdrApp @('check', "`"$target`"")
    Write-Host $check.Output
    if ($check.ExitCode -ne 0) { throw "herdr-app check failed (exit $($check.ExitCode))" }
}
# Claude Code's task list on the Session goal card: opt-in, because it edits Claude Code's settings.
$setup = Join-Path $target 'hook\setup.mjs'
if (-not (Test-Node)) {
    if ($GoalHook) { Write-Warning "Node.js 18 or newer wasn't found, so Claude Code's task list can't be connected." }
    Write-Host "Session goal card: shows each agent's live status. Install Node.js 18+ and run again with -GoalHook to add Claude Code's task list."
} elseif ((& node $setup status --app-home $appHome) -eq 'connected') {
    $result = & node $setup install --app-home $appHome   # keeps the hook's path current; a no-op when it is
    if ($LASTEXITCODE -eq 0) { Write-Host "Session goal card: $result" }
    else { Write-Warning "Couldn't refresh Claude Code's hook (see above). It still points at the previous copy." }
} elseif (Confirm-GoalHook) {
    & node $setup install --app-home $appHome
    if ($LASTEXITCODE -ne 0) { Write-Warning "Couldn't add the hook (see above). The card still shows live status." }
} else {
    Write-Host "Session goal card: shows each agent's live status. Run again with -GoalHook to add Claude Code's task list."
}

Write-Host "Add photos: drop them on the panel, use the gear > Add photos, or copy them to $(Join-Path $appHome 'photocard\photos')"
