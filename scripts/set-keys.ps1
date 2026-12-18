# Safon Ads — local credential entry.
# Prompts for each API key with MASKED input and writes apps/api/.env.
# Values are never displayed, never logged, and never sent anywhere.
# Run:  powershell -ExecutionPolicy Bypass -File ".\scripts\set-keys.ps1"

$ErrorActionPreference = "Stop"
$envPath = Join-Path $PSScriptRoot "..\apps\api\.env"

$keys = @(
  "LEVELPLAY_SECRET_KEY",
  "LEVELPLAY_REFRESH_TOKEN",
  "META_SYSTEM_USER_TOKEN",
  "UNITY_API_KEY",
  "INMOBI_API_KEY"
)

function Read-Masked([string]$prompt) {
  $secure = Read-Host $prompt -AsSecureString
  if ($secure.Length -eq 0) { return "" }
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

Write-Host "Paste each ROTATED key when prompted (input is hidden). Press Enter to KEEP the existing value (or skip if none)."
Write-Host "Tip: Ctrl+V works in Windows Terminal / VS Code terminal."
Write-Host ""

# Existing values are preserved when a prompt is skipped (never erase a saved key).
$values = @{}
if (Test-Path $envPath) {
  foreach ($line in Get-Content $envPath) {
    if ($line -match '^([A-Z_]+)=(.+)$') { $values[$Matches[1]] = $Matches[2] }
  }
}
$entered = @{}
foreach ($k in $keys) {
  $v = Read-Masked "Paste $k (Enter to keep existing/skip)"
  if ($v.Trim().Length -ge 8) { $values[$k] = $v.Trim(); $entered[$k] = $true }
}

# Preserve the two non-secret settings from any earlier run.
$demoMode = "true"
if (Test-Path $envPath) {
  $m = Get-Content $envPath | Select-String '^DEMO_MODE=(true|false)'
  if ($m) { $demoMode = $m.Matches[0].Groups[1].Value }
}

$lines = @("PORT=3001", "DEMO_MODE=$demoMode")
foreach ($k in $keys) {
  if ($values.ContainsKey($k)) { $lines += "$k=$($values[$k])" }
  else { $lines += "#$k=" }
}
$lines += "# DATABASE_URL=postgres://safon:safon@localhost:5432/safon_ads"
$lines += "# API_TOKEN="
$lines += "# LIFTOFF_REPORTING_API_KEY="

Set-Content -Path $envPath -Value $lines -Encoding ASCII
$written = $entered.Count
$values.Clear(); $entered.Clear()

Write-Host ""
Write-Host "Saved to apps\api\.env — $written secret line(s) written, values not displayed."
Write-Host "Now reply 'saved' in chat (no values) so the dashboard can be switched to live mode."
