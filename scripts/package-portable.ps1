$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$exePath = Join-Path $repoRoot 'src-tauri\target\release\sticky-notes.exe'
if (-not (Test-Path -LiteralPath $exePath -PathType Leaf)) {
    throw "Built executable not found: $exePath. Run npm run tauri build first."
}

$package = Get-Content -LiteralPath (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$bundleDir = Join-Path $repoRoot 'src-tauri\target\release\bundle\portable'
$zipPath = Join-Path $bundleDir ("Sticky.Notes_{0}_x64_portable.zip" -f $package.version)
$stageDir = Join-Path ([System.IO.Path]::GetTempPath()) ("sticky-notes-portable-" + [guid]::NewGuid().ToString('N'))

New-Item -ItemType Directory -Path $bundleDir -Force | Out-Null
New-Item -ItemType Directory -Path $stageDir | Out-Null

try {
    Copy-Item -LiteralPath $exePath -Destination (Join-Path $stageDir 'sticky-notes.exe')
    New-Item -ItemType File -Path (Join-Path $stageDir 'portable.txt') | Out-Null
    Compress-Archive -Path (Join-Path $stageDir '*') -DestinationPath $zipPath -Force
}
finally {
    Remove-Item -LiteralPath $stageDir -Recurse -Force
}

Write-Output "Created portable package: $zipPath"
