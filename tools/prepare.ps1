param([switch]$Tests)
$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
$dir='data/inputs'
New-Item -ItemType Directory -Force $dir|Out-Null
if($Tests){
  $base='https://raw.githubusercontent.com/BluewaterAlnilamII/hhwx/57e381d3574d48e2e6db413945a0ccdc0eb7b282/src/lib/bandori/medley-wasm/pkg'
  $blobs=@{'bandori_medley.js'='c4aa779fb611737fbf0fdf1ad49441e9d99b6d16';'bandori_medley_bg.wasm'='6db523c747a476d20dcaa2e88f0e432a1afd92d1'}
  foreach($name in $blobs.Keys){
    $path="$dir/$name"
    if(!(Test-Path $path)){Invoke-WebRequest "$base/$name" -OutFile $path -MaximumRetryCount 2}
    if((git hash-object --no-filters $path) -ne $blobs[$name]){throw "Unexpected reference $name"}
  }
}
$manifest="$dir/sources.json"
$refs=if(Test-Path $manifest){Get-Content $manifest -Raw|ConvertFrom-Json -AsHashtable}else{@{}}
$urls=Get-Content tools/sources.json -Raw|ConvertFrom-Json -AsHashtable
foreach($key in $urls.Keys){
  if(!$Tests -and $key.StartsWith('bd-')){continue}
  $path="$dir/$key.json"
  if((Test-Path $path) -and $refs.Contains($key)){
    if((Get-FileHash $path).Hash -ne $refs[$key].sha256 -or $urls[$key] -ne $refs[$key].url){throw "Unexpected input $key"}
    continue
  }
  Write-Output "Fetching $key"
  Invoke-WebRequest $urls[$key] -OutFile $path -MaximumRetryCount 2
  $body=Get-Content $path -Raw|ConvertFrom-Json -AsHashtable
  if(!$body -or ($key.StartsWith('hh-') -and (!$body.success -or !$body.data))){throw "Invalid input $key"}
  $refs[$key]=@{url=$urls[$key];sha256=(Get-FileHash $path).Hash.ToLowerInvariant()}
  $refs|ConvertTo-Json|Set-Content $manifest
  Start-Sleep -Milliseconds 500
}
