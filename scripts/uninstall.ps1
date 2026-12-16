# Removes the Photocard mod from the Herdr app: its panel in your own layouts, its Claude Code hook,
# then the mod folder.
# Your photos stay in <app home>\photocard unless you pass -RemovePhotos.
#   powershell -ExecutionPolicy Bypass -File scripts\uninstall.ps1 [-RemovePhotos]
param(
    # Also delete <app home>\photocard (your gallery's copies of the photos; the originals stay where they were).
    [switch]$RemovePhotos
)
$ErrorActionPreference = 'Stop'
$builtInLayouts = @('main', 'terminals', 'win98')
$modName = 'photocard'

$appHome = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $HOME '.config\herdr-app' }
if (-not (Test-Path (Join-Path $appHome 'mods'))) {
    throw "Herdr app folder not found at $appHome."
}

# A link (a developer's live copy) is removed itself; its target is left alone.
function Remove-Folder([string]$Path) {
    if (-not (Test-Path $Path)) { return $false }
    $item = Get-Item -Force $Path
    if ($item.LinkType) { $item.Delete() } else { Remove-Item -Recurse -Force $Path }
    return $true
}

function Test-PhotocardBlock($Node) {
    return ($Node -is [System.Management.Automation.PSCustomObject]) -and
        ($Node.content -is [System.Management.Automation.PSCustomObject]) -and ($Node.content.mod -eq $modName)
}

# Drops Photocard blocks from every list of nodes (never a list's only node), noting their ids.
function Remove-PhotocardBlocks($Node) {
    if ($Node -isnot [System.Management.Automation.PSCustomObject]) { return }
    foreach ($property in @($Node.PSObject.Properties)) {
        $value = $property.Value
        if ($value -is [System.Array]) {
            $blocks = @($value | Where-Object { Test-PhotocardBlock $_ })
            $kept = @($value | Where-Object { -not (Test-PhotocardBlock $_) })
            if ($blocks.Count -gt 0 -and $kept.Count -gt 0) {
                foreach ($block in $blocks) { $script:removedIds += "$($block.id)" }
                $property.Value = [object[]]$kept
                $value = $kept
            }
            foreach ($child in $value) { Remove-PhotocardBlocks $child }
        } else {
            Remove-PhotocardBlocks $value
        }
    }
}

# A backup name that never replaces an older backup.
function Get-BackupPath([string]$Path) {
    $backup = "$Path.old-photocard"
    if (Test-Path $backup) { $backup = "$Path.old-photocard-$(Get-Date -Format 'yyyyMMddHHmmss')" }
    return $backup
}

# Windows PowerShell rewrites "\/Date(...)\/" strings, and PowerShell 7 before -DateKind rewrites
# ISO dates: refuse such files rather than change a value silently.
$keepsDates = (Get-Command ConvertFrom-Json).Parameters.ContainsKey('DateKind')
function Test-DatesAtRisk([string]$Text) {
    if ($Text -match '\\/Date\(') { return $true }
    return (-not $keepsDates) -and ($Text -match '"\d{4}-\d\d-\d\dT\d\d:\d\d')
}

# 1. Take the panel out of your own layouts first: a layout whose mod is missing can make Herdr
#    fall back to its default layout. The mod stays installed until every layout is clean.
$layoutDir = Join-Path $appHome 'layouts'
$utf8 = New-Object System.Text.UTF8Encoding $false
$unfinished = @()
foreach ($file in @(Get-ChildItem -Path $layoutDir -Filter '*.json' -File -ErrorAction SilentlyContinue)) {
    if ($file.BaseName -in $builtInLayouts) { continue }
    $text = [System.IO.File]::ReadAllText($file.FullName)
    if ($text -notmatch '"mod"\s*:\s*"photocard"') { continue }
    if (Test-DatesAtRisk $text) {
        Write-Warning "$($file.Name) holds dates this PowerShell would rewrite; left unchanged."
        $unfinished += $file.Name
        continue
    }
    try {
        $layout = if ($keepsDates) { ConvertFrom-Json $text -DateKind String } else { ConvertFrom-Json $text }
    } catch {
        Write-Warning "Couldn't read $($file.Name); left unchanged."
        $unfinished += $file.Name
        continue
    }
    $script:removedIds = @()
    Remove-PhotocardBlocks $layout
    $json = ConvertTo-Json -InputObject $layout -Depth 100
    # Clean means nothing mentions the mod or the removed blocks any more (an option patch or a
    # stack can name a block by id, and a block that is its list's only node stays).
    $leftovers = @($script:removedIds + 'photocard' | Where-Object { $_ -and $json.Contains("""$_""") })
    if ($script:removedIds.Count -eq 0 -or $leftovers.Count -gt 0) {
        Write-Warning "$($file.Name) still needs Photocard after removing its block; left unchanged."
        $unfinished += $file.Name
        continue
    }
    $backup = Get-BackupPath $file.FullName
    $temp = "$($file.FullName).photocard-tmp"
    Copy-Item -Force $file.FullName $backup
    [System.IO.File]::WriteAllText($temp, $json, $utf8)
    # [NullString]: PowerShell passes a plain $null to .NET as "", which Replace rejects as a path.
    [System.IO.File]::Replace($temp, $file.FullName, [NullString]::Value)
    Write-Host "Removed the panel from layout '$($file.BaseName)' (previous file kept as $(Split-Path -Leaf $backup))."
}

if ($unfinished.Count -gt 0) {
    Write-Warning ("Photocard is still installed, because these layouts use it: $($unfinished -join ', '). " +
        "Remove the block with `"mod`": `"photocard`" from each (and anything naming its id), then run this again.")
    exit 1
}

# 2. The Claude Code hook, before the script it runs is deleted. Only Photocard's own entries go.
$claudeDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME '.claude' }
$claudeSettings = Join-Path $claudeDir 'settings.json'
if ((Test-Path $claudeSettings) -and (Select-String -Quiet -SimpleMatch 'photocard-goal.mjs' -Path $claudeSettings)) {
    $setup = @((Join-Path $PSScriptRoot '..\mods\photocard\hook\setup.mjs'),
        (Join-Path $appHome "mods\$modName\hook\setup.mjs")) | Where-Object { Test-Path $_ } | Select-Object -First 1
    $node = Get-Command node -ErrorAction SilentlyContinue
    if ($node -and $setup) { & $node.Source $setup uninstall --app-home $appHome }
    if (-not $node -or -not $setup -or $LASTEXITCODE -ne 0) {
        Write-Warning ("Photocard is still installed, because its hook is still in $claudeSettings. Remove the " +
            "entries whose command runs photocard-goal.mjs (under PostToolUse and SessionEnd), then run this again.")
        exit 1
    }
}

# 3. The mod itself, and any half-finished install or update.
Remove-Folder (Join-Path $appHome '.photocard-staging') | Out-Null
Remove-Folder (Join-Path $appHome '.photocard-old') | Out-Null
if (Remove-Folder (Join-Path $appHome "mods\$modName")) {
    Write-Host "Removed $(Join-Path $appHome "mods\$modName")"
} else {
    Write-Host "Photocard isn't installed in $appHome\mods."
}

# 4. Your photos, only when asked. Session goal files are only working state, so they go now.
$photoHome = Join-Path $appHome 'photocard'
Remove-Folder (Join-Path $photoHome 'goals') | Out-Null
if ($RemovePhotos) {
    if (Remove-Folder $photoHome) { Write-Host "Removed your Photocard photos in $photoHome" }
} elseif (Test-Path $photoHome) {
    Write-Host "Your photos are still in $(Join-Path $photoHome 'photos'). Delete that folder, or run again with -RemovePhotos."
}
Write-Host "Layouts you copied for the panel stay yours: Ctrl+Shift+L switches layouts."
