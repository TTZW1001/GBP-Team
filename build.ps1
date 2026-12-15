param([string]$LocalIcon)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
$prior=$env:TAURI_CONFIG
try {
  $flags=@()
  $env:TAURI_CONFIG=$null
  if ($LocalIcon) {
    & "$PSScriptRoot/tools/local-icon.ps1" -Source $LocalIcon
    $env:TAURI_CONFIG='{"bundle":{"icon":["icons/local.ico"]}}'
    $flags=@('--local-icon')
  }
  node node_modules/typescript/bin/tsc -p ui
  if ($LASTEXITCODE) { throw 'Desktop type check failed' }
  node tools/desktop.mjs
  if ($LASTEXITCODE) { throw 'Desktop frontend failed' }
  cargo build --manifest-path desktop/Cargo.toml --release --locked --offline --quiet
  if ($LASTEXITCODE) { throw 'Desktop build failed' }
  python -X utf8 tools/package-release.py @flags
  if ($LASTEXITCODE) { throw 'Packaging failed' }
} finally {
  $env:TAURI_CONFIG=$prior
  Pop-Location
}
