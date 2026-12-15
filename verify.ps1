$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
  cargo build --locked --release --offline --quiet
  if ($LASTEXITCODE) { throw 'Rust build failed' }
  foreach ($manifest in 'Cargo.toml','vendor/hhwx/Cargo.toml','desktop/Cargo.toml') {
    cargo test --manifest-path $manifest --locked --release --offline --quiet
    if ($LASTEXITCODE) { throw "Rust tests failed for $manifest" }
  }
  npm run typecheck
  if ($LASTEXITCODE) { throw 'TypeScript checks failed' }
  npm test
  if ($LASTEXITCODE) { throw 'Integration tests failed' }
} finally { Pop-Location }
