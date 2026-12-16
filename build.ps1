$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
$prior=$env:TAURI_CONFIG
$priorFlags=$env:CARGO_ENCODED_RUSTFLAGS
try {
  $env:TAURI_CONFIG=$null
  node node_modules/typescript/bin/tsc -p ui
  if ($LASTEXITCODE) { throw 'Desktop type check failed' }
  node tools/desktop.mjs
  if ($LASTEXITCODE) { throw 'Desktop frontend failed' }
  # Avoid embedding local checkout and Cargo registry paths in panic locations.
  $cargoHome=if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $HOME '.cargo' }
  $flags=if ($priorFlags) { $priorFlags } else { $env:RUSTFLAGS -replace '\s+', [char]31 }
  $env:CARGO_ENCODED_RUSTFLAGS=(@($flags,"--remap-path-prefix=$PSScriptRoot=GBP-Team","--remap-path-prefix=$cargoHome=cargo") | Where-Object { $_ }) -join [char]31
  cargo build --manifest-path desktop/Cargo.toml --release --locked --offline --quiet
  if ($LASTEXITCODE) { throw 'Desktop build failed' }
  python -X utf8 tools/package-release.py
  if ($LASTEXITCODE) { throw 'Packaging failed' }
} finally {
  $env:CARGO_ENCODED_RUSTFLAGS=$priorFlags
  $env:TAURI_CONFIG=$prior
  Pop-Location
}
