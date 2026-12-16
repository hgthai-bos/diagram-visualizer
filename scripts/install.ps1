[CmdletBinding()]
param(
    [ValidateSet('install','update','doctor','uninstall')]
    [string]$Action = 'install'
)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'On Linux run bash scripts/install.sh.' }
$script = Join-Path $PSScriptRoot 'team.py'
$operation = if ($Action -eq 'install') { 'setup' } else { $Action.ToLowerInvariant() }
foreach ($name in @('python.exe','py.exe','python3.exe')) {
    $python = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $python) { continue }
    $prefix = @()
    if ($name -eq 'py.exe') { $prefix = @('-3') }
    & $python.Source @prefix -c 'import sys; sys.exit(sys.version_info < (3, 11))'
    if ($LASTEXITCODE -ne 0) { continue }
    & $python.Source @prefix $script $operation
    exit $LASTEXITCODE
}
throw 'Install Python 3.11 or later, then open a new terminal and run this command again.'
