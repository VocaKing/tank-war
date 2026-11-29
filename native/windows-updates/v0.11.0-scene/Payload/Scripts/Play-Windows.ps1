param(
    [string]$EngineRoot,
    [ValidateRange(640, 7680)][int]$Width = 2560,
    [ValidateRange(480, 4320)][int]$Height = 1440,
    [switch]$NativeResolution,
    [switch]$Cinematic,
    [ValidateSet('Performance', 'Balanced', 'Quality')][string]$RenderProfile = 'Balanced',
    [switch]$Editor,
    [switch]$Practice,
    [switch]$LegacyDrive,
    [ValidatePattern('^[a-z0-9_]+$')][string]$Tank = "sherman",
    [ValidateSet("normandy","village","forest","desert")][string]$Map = "normandy",
    [ValidateSet("clear","overcast","wet")][string]$Weather = "clear"
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Project = Join-Path $Root 'SteelFront.uproject'

function Test-Engine([string]$Path) {
    return ($Path -and (Test-Path -LiteralPath (Join-Path $Path 'Engine\Binaries\Win64\UnrealEditor.exe')))
}

if (-not $EngineRoot) {
    $EngineCandidates = @($env:UE_ROOT, $env:UE58_ROOT, $env:UE57_ROOT)
    foreach ($Version in @('5.8', '5.7')) {
        $Launcher = Get-ItemProperty -LiteralPath "HKLM:\SOFTWARE\EpicGames\Unreal Engine\$Version" -ErrorAction SilentlyContinue
        if ($Launcher) { $EngineCandidates += $Launcher.InstalledDirectory }
        $EngineCandidates += Join-Path $env:ProgramFiles "Epic Games\UE_$Version"
    }
    $EngineRoot = $EngineCandidates | Where-Object { Test-Engine $_ } | Select-Object -First 1
}
if (-not (Test-Engine $EngineRoot)) {
    throw 'Unreal Engine was not found. Set UE_ROOT to your UE5 folder or supply -EngineRoot.'
}

$Build = Join-Path $EngineRoot 'Engine\Build\BatchFiles\Build.bat'
$EditorCmd = Join-Path $EngineRoot 'Engine\Binaries\Win64\UnrealEditor-Cmd.exe'
$EditorExe = Join-Path $EngineRoot 'Engine\Binaries\Win64\UnrealEditor.exe'
$Prototype = Join-Path $Root 'Content\Prototype'
$Content = Join-Path $Prototype 'Quality'
$LogDir = Join-Path $Root 'Saved\Logs'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$FleetValidator = Join-Path $PSScriptRoot 'Validate-WebFleet.ps1'
if (Test-Path -LiteralPath $FleetValidator) {
    & $FleetValidator -RequireAll
}

function Invoke-Step([string]$Description, [string]$Executable, [string[]]$Arguments) {
    Write-Host $Description
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Description failed (exit $LASTEXITCODE). Check the console and $LogDir."
    }
}

if (-not (Test-Path -LiteralPath (Join-Path $Prototype 'Normandy.sfbin'))) {
    throw 'Missing Content\Prototype\Normandy.sfbin. Extract the complete prototype before running.'
}

Invoke-Step "Building Steel Front with $EngineRoot" $Build @(
    'SteelFrontEditor', 'Win64', 'Development', "-Project=$Project", '-WaitMutex', '-NoHotReload'
)

$Common = @($Project, '-unattended', '-nop4', '-nosplash', '-nullrhi', '-stdout', '-FullStdOutLogOutput')
$MeshNames = 'Terrain','Buildings','Water','Hull','Turret','Gun','Foliage','Grass','Pebbles','Horizon','RoadWheel','Sprocket','TrackLink'
$Manifest = Get-Content -Raw (Join-Path $Root 'ArtSource\NormandyMaterials.json') | ConvertFrom-Json
$MaterialNames = @($Manifest.materials | ForEach-Object { $_.name }) + @('Target','Stand','Tracer','ImpactCloud','WebFleet')
$GroundNames = @('WebGroundVillage','WebGroundForest','WebGroundDesert','WebRoad','TankRut')

function Test-Assets([string]$Folder, [string]$Prefix, [string[]]$Names) {
    foreach ($Name in $Names) {
        if (-not (Test-Path -LiteralPath (Join-Path $Content "$Folder\$Prefix$Name.uasset"))) {
            return $false
        }
    }
    return $true
}

if ((-not (Test-Assets 'Materials' 'M_' $MaterialNames)) -or (-not (Test-Assets 'Materials' 'M_' $GroundNames))) {
    $MaterialScript = Join-Path $PSScriptRoot 'PrepareMaterials.py'
    try { Invoke-Step 'Preparing layered terrain, foliage, and vehicle materials' $EditorCmd ($Common + @(
        '-run=pythonscript', "-script=$MaterialScript", "-abslog=$(Join-Path $LogDir 'SteelFrontMaterials.log')"
    )) } catch { Write-Warning "Material generation reported an error: $_" }
}
if (-not (Test-Assets 'Materials' 'M_' $MaterialNames)) {
    throw "Unreal did not generate all the expected baseline materials. Check $LogDir."
}
if (-not (Test-Assets 'Materials' 'M_' $GroundNames)) { Write-Warning "New ground shaders incomplete; using the original vertex-colour fallback when needed." }

# Build the per-vehicle camouflage/PBR material instances. The source textures are
# included in ArtSource/WebFleetMaterials; this step imports them into the project
# and creates one MI per web vehicle so runtime can animate the track UV phase.
$FleetCatalog = Get-Content -Raw (Join-Path $Prototype 'WebFleet\catalog.json') | ConvertFrom-Json
$FleetIds = @($FleetCatalog.tanks | ForEach-Object { $_.id })
$FleetMaterialDirectory = Join-Path $Content 'Materials\WebFleet'
$FleetMaterialsReady = (Test-Path -LiteralPath (Join-Path $Root 'Saved\SteelFrontFleetMaterial-v010.ready')) -and (Test-Path -LiteralPath (Join-Path $FleetMaterialDirectory 'M_WebFleet_Master.uasset')) -and
    (Test-Path -LiteralPath (Join-Path $Content 'Materials\M_WebFleet_Track.uasset'))
if ($FleetMaterialsReady) {
    foreach ($Id in $FleetIds) {
        if (-not (Test-Path -LiteralPath (Join-Path $FleetMaterialDirectory "MI_WebFleet_$Id.uasset"))) {
            $FleetMaterialsReady = $false
            break
        }
    }
}
if (-not $FleetMaterialsReady) {
    $FleetMaterialScript = Join-Path $PSScriptRoot 'Editor\BuildWebFleetMaterials.py'
    try {
        Invoke-Step 'Building 47 per-vehicle PBR camouflage materials' $EditorCmd ($Common + @(
            '-run=pythonscript', "-script=$FleetMaterialScript", "-abslog=$(Join-Path $LogDir 'SteelFrontFleetMaterials.log')"
        ))
    } catch {
        Write-Warning "Per-vehicle PBR material generation failed; continuing with the fallback vertex-colour material. $_"
    }
}
if (-not (Test-Path -LiteralPath (Join-Path $FleetMaterialDirectory 'M_WebFleet_Master.uasset'))) {
    Write-Warning "WebFleet PBR master material is unavailable. The imported vehicles will use the fallback M_WebFleet material."
}
if (-not (Test-Path -LiteralPath (Join-Path $Content 'Materials\M_WebFleet_Track.uasset'))) {
    Write-Warning "The separate tread material is unavailable. Imported SFV2 track belts will use the fallback material."
}
foreach ($Id in $FleetIds) {
    if (-not (Test-Path -LiteralPath (Join-Path $FleetMaterialDirectory "MI_WebFleet_$Id.uasset"))) {
        Write-Warning "Missing WebFleet material instance MI_WebFleet_$Id. That vehicle will use the fallback material."
    }
}

$UpgradeMarker = Join-Path $Root 'Saved\SteelFrontMesh-v011.ready'
if ((-not (Test-Assets 'Meshes' 'SM_' $MeshNames)) -or (-not (Test-Path -LiteralPath $UpgradeMarker))) {
    Invoke-Step 'Preparing high-detail Normandy meshes and Nanite data' $EditorCmd ($Common + @(
        '-run=SteelFrontBake', '-rebuild', "-abslog=$(Join-Path $LogDir 'SteelFrontBake.log')"
    ))
    Set-Content -LiteralPath $UpgradeMarker -Value 'v011' -Encoding ASCII
}
if (-not (Test-Assets 'Meshes' 'SM_' $MeshNames)) {
    throw "Unreal did not generate all the expected assets. Check $LogDir."
}

if (-not (Test-Assets 'Audio' '' @('Cannon','Impact','Engine'))) {
    try { Invoke-Step 'Importing original synthesized prototype audio' $EditorCmd ($Common + @('-run=pythonscript', "-script=$(Join-Path $PSScriptRoot 'PrepareAudio.py')", "-abslog=$(Join-Path $LogDir 'SteelFrontAudio.log')")) }
    catch { Write-Warning "Audio import failed; continuing without audio. $_" }
}
$QuotedProject = '"{0}"' -f $Project
$ArgsList = @($QuotedProject, '/Engine/Maps/Entry', '-dx12', '-log')
if (-not $Editor) {
    if ($Cinematic) { $RenderProfile = 'Quality' }
    $ArgsList += @('-game', '-windowed', "-ResX=$Width", "-ResY=$Height", "-SFTank=$Tank", "-SFMap=$Map", "-SFWeather=$Weather",
        "-SFRenderProfile=$RenderProfile")
    if (-not $Practice) { $ArgsList += '-SFBattle' }
    if ($LegacyDrive) { $ArgsList += '-SFLegacyDrive' }
    $Preset = switch ($RenderProfile) {
        'Performance' { @{ Level=2; Resolution=67; RayTracing=0; FogPixel=16; FogSlices=48; History=100; Anisotropy=8; Sharpen='0.30' } }
        'Balanced'    { @{ Level=3; Resolution=77; RayTracing=0; FogPixel=12; FogSlices=64; History=100; Anisotropy=16; Sharpen='0.24' } }
        'Quality'     { @{ Level=3; Resolution=88; RayTracing=1; FogPixel=8; FogSlices=96; History=150; Anisotropy=16; Sharpen='0.18' } }
    }
    if ($NativeResolution -or $Cinematic) { $Preset.Resolution = 100 }
    if ($Cinematic) { $Preset.Level = 4; $Preset.History = 200; $Preset.FogSlices = 128 }
    $Commands = @(foreach ($Group in @('ViewDistance', 'AntiAliasing', 'Shadow', 'PostProcess', 'Texture',
                'Effects', 'Foliage', 'Shading', 'GlobalIllumination', 'Reflection')) {
        "sg.${Group}Quality $($Preset.Level)"
    }) + @(
        "r.ScreenPercentage $($Preset.Resolution)",
        "r.Lumen.HardwareRayTracing $($Preset.RayTracing)",
        "r.VolumetricFog.GridPixelSize $($Preset.FogPixel)",
        "r.VolumetricFog.GridSizeZ $($Preset.FogSlices)",
        "r.TSR.History.ScreenPercentage $($Preset.History)",
        "r.MaxAnisotropy $($Preset.Anisotropy)",
        "r.Tonemapper.Sharpen $($Preset.Sharpen)",
        'r.MotionBlurQuality 0'
    )
    $ArgsList += ('-ExecCmds="{0}"' -f ($Commands -join ','))
    Write-Host "Render profile: $RenderProfile ($($Preset.Resolution)% TSR input at ${Width}x${Height})"
}
Start-Process -FilePath $EditorExe -ArgumentList $ArgsList -WorkingDirectory $Root
