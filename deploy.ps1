# One-time setup: puts this app on GitHub Pages so you can open it on your iPhone.
# Run in PowerShell from this folder:  powershell -ExecutionPolicy Bypass -File .\deploy.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$repo = 'pokemon-partner'

function Need($cmd, $wingetId) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    Write-Host "Installing $cmd ..." -ForegroundColor Yellow
    winget install --id $wingetId -e --accept-source-agreements --accept-package-agreements
    Write-Host "Installed $cmd. Close this window, open a new PowerShell, and run deploy.ps1 again." -ForegroundColor Green
    exit 0
  }
}
Need git 'Git.Git'
Need gh 'GitHub.cli'

# Run a native command quietly: with 'Stop', PowerShell 5.1 turns any stderr output into a fatal error.
function Quiet([scriptblock]$cmd) {
  $ErrorActionPreference = 'Continue'
  & $cmd 2>$null | Out-Null
}

Quiet { gh auth status }
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Sign in to GitHub (choose GitHub.com, HTTPS, login with a web browser):' -ForegroundColor Yellow
  gh auth login --hostname github.com --git-protocol https --web
}
$owner = gh api user --jq .login

if (-not (Test-Path .git)) { git init -b main | Out-Null }
if (-not (git config user.name)) { git config user.name $owner }
if (-not (git config user.email)) { git config user.email "$owner@users.noreply.github.com" }
git add -A
Quiet { git commit -m 'Pokemon Partner app' }

Quiet { gh repo view "$owner/$repo" }
if ($LASTEXITCODE -ne 0) {
  gh repo create $repo --public --source . --remote origin --push
} else {
  if (-not (git remote 2>$null | Select-String origin)) { git remote add origin "https://github.com/$owner/$repo.git" }
  git push -u origin main
}

# Serve the prebuilt app in /docs
Quiet { gh api -X POST "repos/$owner/$repo/pages" -f 'source[branch]=main' -f 'source[path]=/docs' }
$url = "https://$owner.github.io/$repo/"
Write-Host ''
Write-Host "Done! In 1-2 minutes the app will be live at:" -ForegroundColor Green
Write-Host $url -ForegroundColor Cyan
Write-Host 'On iPhone: open it in Safari > Share > Add to Home Screen.'
