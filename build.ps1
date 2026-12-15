param([switch]$Preview)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
$prior=$env:TAURI_CONFIG
try {
  $flags=@()
  if($Preview){
    $env:TAURI_CONFIG='{"identifier":"local.gbp.team.p5","version":"0.4.1"}'
    $flags=@('--preview')
  }
  node node_modules/typescript/bin/tsc -p ui
  if ($LASTEXITCODE) { throw 'Desktop type check failed' }
  node tools/desktop.mjs @flags
  if ($LASTEXITCODE) { throw 'Desktop frontend failed' }
  cargo build --manifest-path desktop/Cargo.toml --release --locked --offline --quiet
  if ($LASTEXITCODE) { throw 'Desktop build failed' }
  python -X utf8 tools/package-release.py @flags
  if ($LASTEXITCODE) { throw 'Packaging failed' }
} finally {
  $env:TAURI_CONFIG=$prior
  Pop-Location
}
