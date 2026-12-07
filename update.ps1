# After changing the code (yourself or with Claude Code): rebuild and publish.
# powershell -ExecutionPolicy Bypass -File .\update.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path node_modules)) { npm install }
npm run build
git add -A
git commit -m "Update $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
git push
Write-Host 'Pushed. The app on your phone will show an update button within a few minutes.' -ForegroundColor Green
