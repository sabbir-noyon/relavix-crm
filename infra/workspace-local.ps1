#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('Start', 'Stop', 'Status')]
    [string]$Action = 'Status',
    [ValidateSet('Sample', 'Application')]
    [string]$Workspace = 'Sample',
    [switch]$KeepDatabase,
    [string]$PostgresBin
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$local = Join-Path $root '.local'
$work = Join-Path $local 'workspace-services'
$statePath = Join-Path $work 'processes.json'
$lockPath = Join-Path $work 'operation.lock'
$origin = 'http://127.0.0.1:43100'
$database = if ($Workspace -eq 'Sample') { 'relavix_crm_demo' } else { 'relavix_crm' }
$postgresArguments = @{}
if ($PostgresBin) { $postgresArguments.PostgresBin = $PostgresBin }
$envNames = @('DATABASE_URL','POSTGRES_PASSWORD','PGPASSWORD','PGCONNECT_TIMEOUT','API_PORT','APP_ORIGIN','NODE_ENV','AI_PROVIDER','OPENAI_EXTERNAL_ENABLED','OPENAI_API_KEY','OPENAI_MODEL','OPENAI_DAILY_REQUEST_LIMIT')
$environmentBefore = @{}
foreach ($name in $envNames) { $environmentBefore[$name] = [Environment]::GetEnvironmentVariable($name) }

function Assert-PlainPath([string]$Path) {
    if ((Test-Path -LiteralPath $Path) -and ((Get-Item -LiteralPath $Path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Refusing to use a link or junction at $Path."
    }
}

function Read-Setting([string]$Name) {
    $lines = @(Get-Content -LiteralPath (Join-Path $root '.env') | Where-Object { $_.StartsWith("$Name=") })
    if ($lines.Count -ne 1 -or $lines[0].Length -le ($Name.Length + 1)) {
        throw "Set one nonempty $Name in the project .env file."
    }
    return $lines[0].Substring($Name.Length + 1)
}

function Invoke-Postgres([string]$Operation) {
    & (Join-Path $PSScriptRoot 'postgres-local.ps1') -Action $Operation @postgresArguments
}

function Save-State($State) {
    $pending = "$statePath.pending"
    $previous = "$statePath.previous"
    Assert-PlainPath $pending
    Assert-PlainPath $previous
    $json = ConvertTo-Json -InputObject $State -Depth 4
    [IO.File]::WriteAllText($pending, $json, [Text.UTF8Encoding]::new($false))
    if (Test-Path -LiteralPath $statePath) { [IO.File]::Replace($pending, $statePath, $previous) }
    else { [IO.File]::Move($pending, $statePath) }
}

function Get-OwnedProcess($Entry) {
    $process = Get-Process -Id $Entry.Id -ErrorAction SilentlyContinue
    if (!$process -or $process.HasExited) { return }
    if ($process.Path -ne $Entry.Executable -or $process.StartTime.ToUniversalTime().Ticks -ne [long]$Entry.StartTicks) {
        throw "PID $($Entry.Id) no longer matches the recorded $($Entry.Name) process. Inspect the port and process before taking action."
    }
    return $process
}

function Start-LocalProcess([string]$Name, [string]$EntryPoint, [string]$Arguments, [string]$Directory, $State) {
    $out = Join-Path $work "$Name.log"
    $err = Join-Path $work "$Name-error.log"
    Assert-PlainPath $out
    Assert-PlainPath $err
    $process = Start-Process -FilePath $node -ArgumentList ('"' + $EntryPoint + '" ' + $Arguments) -WorkingDirectory $Directory -WindowStyle Hidden -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
    $State.Processes = @($State.Processes) + @{ Name = $Name; Id = $process.Id; Executable = $node; StartTicks = $process.StartTime.ToUniversalTime().Ticks.ToString() }
    Save-State $State
}

function Stop-Owned($State, [bool]$LeaveDatabase) {
    $processes = @()
    foreach ($entry in @($State.Processes)) {
        $process = Get-OwnedProcess $entry
        if ($process) { $processes += $process }
    }
    for ($index = $processes.Count - 1; $index -ge 0; $index--) {
        Stop-Process -InputObject $processes[$index]
        if (!$processes[$index].WaitForExit(10000)) { throw 'A recorded application process did not exit.' }
    }
    $State.Processes = @()
    Save-State $State
    if ($State.OwnsDatabase -and !$LeaveDatabase) {
        Invoke-Postgres Stop
        $State.OwnsDatabase = $false
        Save-State $State
    }
}

function Assert-DatabaseReady([string]$Psql) {
    $connection = @('-X','-w','-h','127.0.0.1','-p','55432','-U','relavix_crm_local','-d',$database,'-v','ON_ERROR_STOP=1','-tA')
    $identity = & $Psql @connection -c "SELECT current_database() || '|' || COALESCE(shobj_description(oid, 'pg_database'), '') FROM pg_database WHERE datname = current_database();"
    if ($LASTEXITCODE) { throw "Database $database is unavailable. Prepare the selected workspace before starting." }
    if ($Workspace -eq 'Sample' -and $identity -ne "$database|Relavix CRM isolated fictional workspace") {
        throw 'Refusing to start an unmarked fictional sample database.'
    }
    $actual = @(& $Psql @connection -c 'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name;')
    if ($LASTEXITCODE) { throw "Apply the committed migrations to $database before starting this build." }
    $expected = @(Get-ChildItem -LiteralPath (Join-Path $root 'apps/api/prisma/migrations') -Directory | Sort-Object Name | ForEach-Object Name)
    if (($actual -join ',') -ne ($expected -join ',')) {
        throw "Migration history differs in $database. Follow the database recovery guide before applying migrations."
    }
}

foreach ($path in @($root,$local,$work,$statePath,$lockPath)) { Assert-PlainPath $path }
if (!(Test-Path -LiteralPath $work)) { New-Item -ItemType Directory -Path $work -Force | Out-Null }
$lock = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None')
try {
    $state = if (Test-Path -LiteralPath $statePath) {
        Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    } else {
        [pscustomobject]@{ Root = $root; Database = $null; OwnsDatabase = $false; Processes = @() }
    }
    if ($state.Root -ne $root) { throw 'The process record belongs to another workspace.' }

    if ($Action -eq 'Status') {
        Invoke-Postgres Status
        foreach ($entry in @($state.Processes)) {
            $process = Get-OwnedProcess $entry
            if ($process) { Write-Output "$($entry.Name) is running (PID $($entry.Id)), database $($state.Database)." }
            else { Write-Output "$($entry.Name) is stopped." }
        }
        if (@($state.Processes).Count -eq 0) { Write-Output 'No API or web processes are recorded by this launcher.' }
        return
    }
    if ($Action -eq 'Stop') {
        Stop-Owned $state $KeepDatabase.IsPresent
        Write-Output 'Recorded Relavix application services stopped.'
        return
    }

    foreach ($entry in @($state.Processes)) {
        if (Get-OwnedProcess $entry) { throw 'The application is already running. Use Status or Stop.' }
    }
    $listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    if ($listeners.Port -contains 43100 -or $listeners.Port -contains 43101) {
        throw 'Port 43100 or 43101 is occupied. Identify its owner before starting.'
    }

    $api = Join-Path $root 'apps/api/dist/main.js'
    $web = Join-Path $root 'apps/web'
    $vite = Join-Path $root 'node_modules/vite/bin/vite.js'
    foreach ($file in @($api,$vite,(Join-Path $web 'dist/index.html'))) {
        if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw 'Install dependencies, generate Prisma and run npm.cmd run build before starting.' }
    }
    $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    $version = & $node --version
    if ($LASTEXITCODE -or $version -notmatch '^v24\.(\d+)\.' -or [int]$Matches[1] -lt 15) {
        throw 'Use Node.js 24 LTS, version 24.15 or newer on the 24 line.'
    }
    $psql = if ($PostgresBin) { Join-Path $PostgresBin 'psql.exe' } else { (Get-Command psql.exe -CommandType Application | Select-Object -First 1).Source }
    if (!(Test-Path -LiteralPath $psql -PathType Leaf)) { throw 'Put PostgreSQL 18 tools on PATH or set -PostgresBin.' }

    $source = $null
    if (!( [Uri]::TryCreate((Read-Setting 'DATABASE_URL'), [UriKind]::Absolute, [ref]$source)) -or
        $source.Scheme -notin @('postgres','postgresql') -or $source.Host -ne '127.0.0.1' -or
        $source.Port -ne 55432 -or $source.AbsolutePath -ne '/relavix_crm' -or
        $source.UserInfo -notmatch '^relavix_crm_local:.+$' -or $source.Query -or $source.Fragment) {
        throw 'Use the dedicated local Relavix DATABASE_URL template from .env.example.'
    }
    $env:POSTGRES_PASSWORD = Read-Setting 'POSTGRES_PASSWORD'
    $env:PGPASSWORD = [Uri]::UnescapeDataString($source.UserInfo.Split(':',2)[1])
    if ($env:POSTGRES_PASSWORD -cne $env:PGPASSWORD -or $env:POSTGRES_PASSWORD -eq 'replace-with-local-password') {
        throw 'Set the same real local PostgreSQL password in both .env settings.'
    }
    $env:PGCONNECT_TIMEOUT = '5'
    $running = @(Invoke-Postgres Status) -contains 'Relavix native PostgreSQL is running at 127.0.0.1:55432.'
    $state.Database = $database
    $state.Processes = @()
    $state.OwnsDatabase = $state.OwnsDatabase -or !$running
    Save-State $state

    try {
        Invoke-Postgres Start
        Assert-DatabaseReady $psql
        $env:DATABASE_URL = $source.AbsoluteUri -replace '/relavix_crm$', "/$database"
        $env:API_PORT = '43101'
        $env:APP_ORIGIN = $origin
        $env:NODE_ENV = 'development'
        $env:AI_PROVIDER = 'rules'
        $env:OPENAI_EXTERNAL_ENABLED = 'false'
        foreach ($name in @('POSTGRES_PASSWORD','PGPASSWORD','OPENAI_API_KEY','OPENAI_MODEL','OPENAI_DAILY_REQUEST_LIMIT')) {
            [Environment]::SetEnvironmentVariable($name, $null)
        }
        Start-LocalProcess 'api' $api '' $root $state
        $env:DATABASE_URL = $null
        Start-LocalProcess 'web' $vite 'preview --host 127.0.0.1 --port 43100 --strictPort' $web $state
        $ready = $false
        $deadline = [DateTime]::UtcNow.AddSeconds(75)
        while ([DateTime]::UtcNow -lt $deadline) {
            foreach ($entry in @($state.Processes)) {
                if (!(Get-OwnedProcess $entry)) { throw "The $($entry.Name) process exited. Inspect its error log under .local/workspace-services." }
            }
            try { $ready = (Invoke-RestMethod -Uri "$origin/api/ready" -TimeoutSec 2).database -eq 'up' } catch {}
            if ($ready) { break }
            Start-Sleep -Milliseconds 500
        }
        if (!$ready) { throw 'Readiness timed out. Inspect the local workspace service logs.' }
        Write-Output "Relavix CRM is ready at $origin/login (database: $database; provider: local rules)."
    }
    catch {
        $failure = $_
        try { Stop-Owned $state $false } catch { Write-Warning 'Startup cleanup was incomplete. Preserve the process record and inspect Status.' }
        throw $failure
    }
}
finally {
    foreach ($name in $envNames) { [Environment]::SetEnvironmentVariable($name, $environmentBefore[$name]) }
    $lock.Dispose()
}
