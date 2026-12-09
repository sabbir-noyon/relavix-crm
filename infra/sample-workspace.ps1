#Requires -Version 5.1
param(
    [ValidateSet('Initialize', 'Rotate')]
    [string]$Action = 'Initialize'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$sampleDb = 'relavix_crm_demo'
$marker = 'Relavix CRM isolated fictional workspace'
$port = 55432
$local = Join-Path $root '.local'
$passFile = Join-Path $local 'sample-workspace-passphrase'
$previousDatabaseUrl = $env:DATABASE_URL
$previousSampleUrl = $env:RELAVIX_SAMPLE_DATABASE_URL
$previousSamplePassword = $env:RELAVIX_SAMPLE_PASSWORD
$previousPgPassword = $env:PGPASSWORD

function Read-DatabaseMarker {
    $result = & psql.exe @connection -d postgres -tAc "SELECT COALESCE(shobj_description(oid, 'pg_database'), '') FROM pg_database WHERE datname = '$sampleDb';"
    if ($LASTEXITCODE) { throw 'Could not inspect the local sample database.' }
    return $result
}

Push-Location -LiteralPath $root
try {
    $connection = @('-X', '-w', '-h', '127.0.0.1', '-p', $port, '-U', 'relavix_crm_local', '-v', 'ON_ERROR_STOP=1')
    $clusterStatus = & powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File (Join-Path $PSScriptRoot 'postgres-local.ps1') -Action Status
    if ($LASTEXITCODE -or $clusterStatus -notcontains "Relavix native PostgreSQL is running at 127.0.0.1:$port.") { throw 'Start the dedicated Relavix PostgreSQL cluster before preparing the sample.' }

    $urlLine = @(Get-Content -LiteralPath .env | Where-Object { $_ -match '^DATABASE_URL=' })
    if ($urlLine.Count -ne 1) { throw 'Expected one DATABASE_URL in the local .env file.' }
    $source = [Uri]($urlLine[0] -replace '^DATABASE_URL=', '')
    if ($source.Scheme -notin @('postgres', 'postgresql') -or $source.Host -ne '127.0.0.1' -or $source.Port -ne $port -or $source.AbsolutePath -ne '/relavix_crm' -or $source.UserInfo -notmatch '^relavix_crm_local:.+$' -or $source.Query -or $source.Fragment) {
        throw 'The sample requires the dedicated local Relavix PostgreSQL connection.'
    }
    $env:PGPASSWORD = [Uri]::UnescapeDataString($source.UserInfo.Split(':', 2)[1])
    $tag = Read-DatabaseMarker
    $existing = & psql.exe @connection -d postgres -tAc "SELECT datname FROM pg_database WHERE datname = '$sampleDb';"
    if ($LASTEXITCODE -or ($existing -and $tag -ne $marker)) { throw 'Refusing to modify an unmarked database.' }

    foreach ($path in @($local, $passFile)) {
        if ((Test-Path -LiteralPath $path) -and ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Refusing to use a link or junction at $path."
        }
    }
    if ($Action -eq 'Initialize' -and $existing -and !(Test-Path -LiteralPath $passFile -PathType Leaf)) {
        throw 'Existing sample passphrase file is missing. Restore it from your private backup, or stop the sample API and use Rotate to preserve the existing sample and create a fresh one.'
    }

    if ($Action -eq 'Rotate') {
        if (!$existing) { throw 'There is no marked sample database to rotate.' }
        $archive = 'relavix_crm_demo_saved_' + [DateTime]::UtcNow.ToString('yyyyMMddHHmmss')
        & psql.exe @connection -d postgres -tAc "ALTER DATABASE $sampleDb RENAME TO $archive;"
        if ($LASTEXITCODE) { throw 'Sample rotation failed. Stop sample connections and retry. Existing data was retained.' }
        Write-Output "Previous sample preserved as $archive."
        $existing = $null
    }
    if (!$existing) {
        & psql.exe @connection -d postgres -tAc "CREATE DATABASE $sampleDb;"
        if ($LASTEXITCODE) { throw 'Could not create the isolated sample database.' }
        & psql.exe @connection -d postgres -tAc "COMMENT ON DATABASE $sampleDb IS '$marker';"
        if ($LASTEXITCODE) { throw 'Could not mark the sample database.' }
    }
    if ((Read-DatabaseMarker) -ne $marker) { throw 'Local sample database identity changed.' }

    if (!(Test-Path -LiteralPath $passFile)) {
        $bytes = New-Object byte[] 24
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $stream = [IO.File]::Open($passFile, 'CreateNew', 'Write', 'None')
        try {
            $encoded = [Text.Encoding]::ASCII.GetBytes([Convert]::ToBase64String($bytes))
            $stream.Write($encoded, 0, $encoded.Length)
        }
        finally { $stream.Dispose() }
    }

    $env:RELAVIX_SAMPLE_PASSWORD = [IO.File]::ReadAllText($passFile).Trim()
    $env:RELAVIX_SAMPLE_DATABASE_URL = $source.AbsoluteUri -replace '/relavix_crm$', "/$sampleDb"
    $env:DATABASE_URL = $env:RELAVIX_SAMPLE_DATABASE_URL
    & npm.cmd run db:deploy
    if ($LASTEXITCODE) { throw 'Sample migration failed. Preserve the database and inspect its migration status.' }
    & node.exe scripts/sample-workspace.mjs
    if ($LASTEXITCODE) { throw 'Sample initialization failed. Preserve the database to diagnose the issue.' }
    Write-Output 'The fictional account passphrase is in .local/sample-workspace-passphrase.'
}
finally {
    $env:DATABASE_URL = $previousDatabaseUrl
    $env:RELAVIX_SAMPLE_DATABASE_URL = $previousSampleUrl
    $env:RELAVIX_SAMPLE_PASSWORD = $previousSamplePassword
    $env:PGPASSWORD = $previousPgPassword
    Pop-Location
}
