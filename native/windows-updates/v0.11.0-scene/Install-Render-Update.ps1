param([string]$ProjectRoot)

$ErrorActionPreference = 'Stop'

if (-not $ProjectRoot) {
    Add-Type -AssemblyName System.Windows.Forms
    $Picker = New-Object Windows.Forms.FolderBrowserDialog
    $Picker.Description = 'Select the Steel Front v0.11.0 folder containing SteelFront.uproject.'
    $Picker.ShowNewFolderButton = $false
    try {
        if ($Picker.ShowDialog() -ne [Windows.Forms.DialogResult]::OK) { return }
        $ProjectRoot = $Picker.SelectedPath
    }
    finally {
        $Picker.Dispose()
    }
}

$ProjectRoot = (Resolve-Path -LiteralPath $ProjectRoot).ProviderPath
if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot 'SteelFront.uproject') -PathType Leaf)) {
    throw 'Select the project folder that contains SteelFront.uproject.'
}

function Read-SourceHash([string]$Path) {
    $Source = [System.IO.File]::ReadAllText($Path).Replace("`r`n", "`n")
    $Digest = [System.Security.Cryptography.SHA256]::Create()
    try {
        return ([System.BitConverter]::ToString($Digest.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($Source)))).Replace('-', '').ToLowerInvariant()
    }
    finally {
        $Digest.Dispose()
    }
}

$Manifest = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'manifest.json') | ConvertFrom-Json
$PayloadRoot = Join-Path $PSScriptRoot 'Payload'
$Pending = @(foreach ($Entry in $Manifest.files) {
    $Relative = $Entry.path
    if ($Relative -notmatch '^(Config|Scripts|Source)/[A-Za-z0-9_/.-]+\.(ini|ps1|cpp|h)$' -or $Relative -match '(^|/)\.\.(/|$)') {
        throw "Invalid update path: $Relative"
    }
    $Destination = Join-Path $ProjectRoot $Relative
    $Payload = Join-Path $PayloadRoot $Relative
    if ((Read-SourceHash $Payload) -ne $Entry.updated) { throw "Corrupt update file: $Relative" }
    $Current = $null
    if (Test-Path -LiteralPath $Destination -PathType Leaf) { $Current = Read-SourceHash $Destination }
    if ($Current -eq $Entry.updated) { continue }
    if ($Current -ne $Entry.original) { throw "Source differs from the supported v0.11.0 package: $Relative" }
    [PSCustomObject]@{ Relative = $Relative; Destination = $Destination; Payload = $Payload; HasOriginal = ($null -ne $Current); Hash = $Entry.updated }
})

if ($Pending.Count -eq 0) {
    Write-Host 'The render update is already installed. Open Garage-Windows.cmd in the project folder.'
    return
}

$Backup = Join-Path $ProjectRoot ("Saved\SteelFrontRenderUpdate\" + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
foreach ($Entry in $Pending) {
    if (-not $Entry.HasOriginal) { continue }
    $BackupFile = Join-Path $Backup $Entry.Relative
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $BackupFile) | Out-Null
    Copy-Item -LiteralPath $Entry.Destination -Destination $BackupFile
}
$Written = @()
try {
    foreach ($Entry in $Pending) {
        $Written += $Entry
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Entry.Destination) | Out-Null
        Copy-Item -LiteralPath $Entry.Payload -Destination $Entry.Destination -Force
        if ((Read-SourceHash $Entry.Destination) -ne $Entry.Hash) { throw "Could not verify $($Entry.Relative)." }
    }
}
catch {
    foreach ($Entry in $Written) {
        if ($Entry.HasOriginal) {
            Copy-Item -LiteralPath (Join-Path $Backup $Entry.Relative) -Destination $Entry.Destination -Force
        }
        elseif (Test-Path -LiteralPath $Entry.Destination -PathType Leaf) {
            Remove-Item -LiteralPath $Entry.Destination
        }
    }
    throw
}

Write-Host "Installed the Steel Front render update. Original files were backed up to $Backup"
Write-Host 'Open Garage-Windows.cmd in the project folder and select Balanced, Quality, or Performance.'
