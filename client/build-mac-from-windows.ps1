param([string]$Repo)
$ErrorActionPreference = 'Stop'
function Invoke-Checked($Program, [string[]]$Arguments) {
  & $Program @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}
Set-Location $PSScriptRoot
Get-Command gh,git | Out-Null
Invoke-Checked gh @('auth','status','--hostname','github.com')
if (!$Repo) { $Repo = Read-Host 'New private GitHub repo (OWNER/NAME)' }
if ($Repo -notmatch '^[A-Za-z0-9-]+/[A-Za-z0-9_.-]+$') { throw 'Expected OWNER/NAME' }
Write-Host "This creates a NEW private repository $Repo, uploads the source and runs macOS Actions. GitHub charges may apply."
if ((Read-Host 'Type BUILD to continue') -cne 'BUILD') { exit 1 }
$work = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $work | Out-Null
foreach ($file in (Get-Content -LiteralPath 'mac-files.txt')) {
  if ($file -notmatch '^(desktop/|src/pcb_point_detector/web/|\.github/workflows/mac\.yml$|build-mac\.command$)' -or $file.Contains('..')) { throw "Unexpected path $file" }
  $dest = Join-Path $work $file
  New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
  Copy-Item -LiteralPath $file -Destination $dest
}
Push-Location $work
try {
  Invoke-Checked git @('init','-b','main')
  Invoke-Checked git @('add','-f','--','.')
  Invoke-Checked git @('-c','user.name=PCB Builder','-c','user.email=builder@localhost','commit','-m','Build HileuPCBMarker for macOS')
  Invoke-Checked gh @('repo','create',$Repo,'--private','--source=.','--remote=origin','--push')
  $sha = git rev-parse HEAD
  $id = $null
  for ($i=0; $i -lt 36 -and !$id; $i++) {
    Start-Sleep 5
    $id = gh run list -R $Repo --commit $sha --event push --json databaseId --jq '.[0].databaseId // empty'
  }
  if (!$id) { throw "Check https://github.com/$Repo/actions" }
  Invoke-Checked gh @('run','watch',"$id",'-R',$Repo,'--exit-status','--interval','20')
  $out = Join-Path $PSScriptRoot "dist\$id"
  Invoke-Checked gh @('run','download',"$id",'-R',$Repo,'-n','macOS-DMG','-D',$out)
  foreach ($arch in 'arm64','x86_64') { Get-FileHash -LiteralPath (Join-Path $out "HileuPCBMarker-0.16.0-macOS-$arch.dmg") }
  Write-Host "DMGs saved in $out"
} finally { Pop-Location }
