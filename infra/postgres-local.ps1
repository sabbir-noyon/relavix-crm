#Requires -Version 5.1

param(
    [ValidateSet('Start', 'Stop', 'Status')]
    [string]$Action = 'Status',
    [string]$PostgresBin
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$localDir = Join-Path $projectRoot '.local'
$dataDir = Join-Path $localDir 'postgres'
$identityFile = Join-Path $dataDir 'relavix.identity'
$pidFile = Join-Path $dataDir 'postmaster.pid'
$logFile = Join-Path $localDir 'postgres.log'
$lockFile = Join-Path $localDir 'postgres-workflow.lock'
$passwordFile = Join-Path $localDir 'postgres-init-password'
$port = 55432

function Assert-LocalPath([string]$Path) {
    if ((Test-Path -LiteralPath $Path) -and
        ((Get-Item -LiteralPath $Path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Refusing to use a link or junction at $Path."
    }
}

function Get-ClusterId {
    $previousLocale = $env:LC_ALL
    try {
        $env:LC_ALL = 'C'
        $control = & $pgControlData -D $dataDir
        if ($LASTEXITCODE -ne 0) {
            throw 'Could not read the Relavix cluster control data.'
        }
        foreach ($line in $control) {
            if ($line -match '^Database system identifier:\s+(\d+)\s*$') {
                return $Matches[1]
            }
        }
        throw 'Could not identify the Relavix cluster.'
    }
    finally {
        $env:LC_ALL = $previousLocale
    }
}

function Assert-RunningCluster {
    $pidLines = @(Get-Content -LiteralPath $pidFile)
    $serverProcessId = 0
    if ($pidLines.Count -lt 6 -or
        -not [int]::TryParse($pidLines[0], [ref]$serverProcessId) -or
        $serverProcessId -le 0 -or
        $pidLines[1].Replace('/', '\') -ne $dataDir -or
        $pidLines[3] -ne [string]$port -or
        $pidLines[5] -ne '127.0.0.1') {
        throw 'The running database does not match the Relavix local endpoint and data directory.'
    }

    $serverProcess = Get-Process -Id $serverProcessId
    $listener = "^\s*TCP\s+127\.0\.0\.1:${port}\s+0\.0\.0\.0:0\s+\S+\s+${serverProcessId}\s*$"
    $listeners = & netstat.exe -ano -p tcp
    if ($LASTEXITCODE -ne 0 -or $serverProcess.Path -ne $postgres -or -not ($listeners -match $listener)) {
        throw 'Could not verify the Relavix database process and its loopback listener.'
    }
}

function Initialize-Cluster([string]$Password) {
    $passwordStream = [IO.File]::Open($passwordFile, 'CreateNew', 'Write', 'None')
    try {
        try {
            $encodedPassword = [Text.Encoding]::UTF8.GetBytes($Password + "`n")
            $passwordStream.Write($encodedPassword, 0, $encodedPassword.Length)
        }
        finally {
            $passwordStream.Dispose()
        }
        & $initdb -D $dataDir --username=relavix_crm_local --auth=scram-sha-256 "--pwfile=$passwordFile" --encoding=UTF8 --locale=C --no-clean
        if ($LASTEXITCODE -ne 0) {
            throw 'PostgreSQL initialization failed. Inspect the project-local files before retrying.'
        }
        Get-ClusterId | Set-Content -LiteralPath $identityFile -Encoding ASCII
    }
    finally {
        Remove-Item -LiteralPath $passwordFile
    }
}

function Invoke-LocalSql([string]$Sql) {
    $connection = "host=127.0.0.1 hostaddr=127.0.0.1 port=$port user=relavix_crm_local dbname=postgres connect_timeout=3 sslmode=disable"
    $result = & $psql -X -w -tA -v ON_ERROR_STOP=1 --dbname=$connection -c $Sql
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not query the verified Relavix cluster. Check the project database password and log.'
    }
    return $result
}

foreach ($path in @($projectRoot, $localDir, $dataDir, $identityFile, $pidFile, $logFile, $lockFile, $passwordFile)) {
    Assert-LocalPath $path
}

if ($Action -ne 'Start' -and -not (Test-Path -LiteralPath $dataDir)) {
    Write-Output 'Relavix native PostgreSQL has not been initialized.'
    return
}

if (-not $PostgresBin) {
    $PostgresBin = Split-Path -Parent (Get-Command pg_ctl.exe -CommandType Application -ErrorAction Stop).Source
}
$pgCtl = Join-Path $PostgresBin 'pg_ctl.exe'
$pgControlData = Join-Path $PostgresBin 'pg_controldata.exe'
$postgres = Get-Item -LiteralPath (Join-Path $PostgresBin 'postgres.exe') | Select-Object -ExpandProperty FullName
$initdb = Join-Path $PostgresBin 'initdb.exe'
$psql = Join-Path $PostgresBin 'psql.exe'
$version = & $postgres --version
if ($LASTEXITCODE -ne 0 -or $version -notmatch '^postgres \(PostgreSQL\) 18(?:\.|\s|$)') {
    throw 'This workflow requires the PostgreSQL 18 Windows binaries.'
}

$lock = $null
$password = $env:POSTGRES_PASSWORD
try {
    if ($Action -ne 'Status') {
        if (-not (Test-Path -LiteralPath $localDir)) {
            New-Item -ItemType Directory -Path $localDir | Out-Null
        }
        $lock = [IO.File]::Open($lockFile, 'OpenOrCreate', 'ReadWrite', 'None')
    }

    if ($Action -eq 'Start') {
        if ([string]::IsNullOrWhiteSpace($password) -or $password -match '[\r\n\x00]') {
            throw 'Set POSTGRES_PASSWORD in this shell to the single-line project database password.'
        }
        $env:POSTGRES_PASSWORD = $null
        if (Test-Path -LiteralPath $passwordFile) {
            throw "An initialization password file remains at $passwordFile. Inspect interrupted initialization before proceeding."
        }
        if (-not (Test-Path -LiteralPath $dataDir)) {
            Initialize-Cluster $password
        }
    }

    if (-not (Test-Path -LiteralPath $identityFile -PathType Leaf)) {
        throw "No Relavix identity marker in $dataDir. Preserve the files and inspect the cluster before retrying."
    }
    $clusterId = Get-ClusterId
    if ((Get-Content -LiteralPath $identityFile -Raw).Trim() -ne $clusterId) {
        throw 'The Relavix identity marker does not match the local cluster.'
    }

    $null = & $pgCtl status -D $dataDir
    $status = $LASTEXITCODE
    if ($status -ne 0 -and $status -ne 3) {
        throw "Could not determine Relavix database status (pg_ctl exit $status)."
    }

    if ($status -eq 3 -and (Test-Path -LiteralPath $pidFile)) {
        throw 'The PostgreSQL PID file exists but pg_ctl could not see the server. Check from the Windows account that started it and preserve the data directory.'
    }

    if ($status -eq 0) {
        Assert-RunningCluster
    }

    switch ($Action) {
        'Status' {
            if ($status -eq 0) {
                Write-Output "Relavix native PostgreSQL is running at 127.0.0.1:$port."
            }
            else {
                Write-Output 'Relavix native PostgreSQL is initialized and stopped.'
            }
        }
        'Stop' {
            if ($status -eq 3) {
                Write-Output 'Relavix native PostgreSQL is already stopped.'
                return
            }
            & $pgCtl stop -D $dataDir -w -t 30 -m fast
            if ($LASTEXITCODE -ne 0) {
                throw 'PostgreSQL shutdown failed. Inspect the project-local status and log.'
            }
        }
        'Start' {
            if ($status -eq 3) {
                $existingListeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
                if ($existingListeners.Port -contains $port) {
                    throw "Port $port is in use. Stop the Relavix Compose database if it is running."
                }
                & $pgCtl start -D $dataDir -l $logFile -o "-h 127.0.0.1 -p $port" -w -t 30
                if ($LASTEXITCODE -ne 0) {
                    throw "PostgreSQL startup failed. Inspect $logFile and preserve the project-local data."
                }
                Assert-RunningCluster
            }

            $previousPassword = $env:PGPASSWORD
            try {
                $env:PGPASSWORD = $password
                if ((Invoke-LocalSql 'SELECT system_identifier::text FROM pg_control_system();') -ne $clusterId) {
                    throw 'The loopback database does not match the Relavix cluster identity.'
                }
                if (-not (Invoke-LocalSql "SELECT 1 FROM pg_database WHERE datname = 'relavix_crm';")) {
                    Invoke-LocalSql 'CREATE DATABASE relavix_crm;' | Out-Null
                }
            }
            finally {
                $env:PGPASSWORD = $previousPassword
            }
            Write-Output "Relavix database relavix_crm is ready at 127.0.0.1:$port."
        }
    }
}
finally {
    if ($Action -eq 'Start') {
        $env:POSTGRES_PASSWORD = $password
    }
    if ($lock) {
        $lock.Dispose()
    }
}
