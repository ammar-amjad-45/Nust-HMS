<#
.SYNOPSIS
    Cross-platform Windows PowerShell database helper for Nust-HMS.
    Starts PostGIS container, runs TypeORM migrations/seeds, verifies DB constraints, and creates backups.
#>
param(
    [Parameter(Position = 0)]
    [ValidateSet("up", "migrate", "seed", "verify", "e2e", "reset", "backup")]
    [string]$Action = "verify"
)

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Resolve-Path (Join-Path $ScriptDir "..\..")
$DbDir = Join-Path $RootDir "database"
$BackendDir = Join-Path $RootDir "backend"
$ComposeFile = Join-Path $RootDir "docker-compose.yml"

# Load root .env if present, fallback to backend/.env
foreach ($EnvFile in @((Join-Path $BackendDir ".env"), (Join-Path $RootDir ".env"))) {
    if (Test-Path $EnvFile) {
        Get-Content $EnvFile | ForEach-Object {
            if ($_ -match "^\s*([^#][^=]+)=(.*)$") {
                $k = $matches[1].Trim()
                $v = $matches[2].Trim()
                [Environment]::SetEnvironmentVariable($k, $v, "Process")
            }
        }
    }
}

$PgUser = if ($env:DB_USERNAME) { $env:DB_USERNAME } else { "postgres" }
$DevDb  = if ($env:DB_NAME) { $env:DB_NAME } else { "nust_hms_dev" }
$TestDb = if ($env:DB_TEST_NAME) { $env:DB_TEST_NAME } else { "nust_hms_test" }

function Invoke-PsqlFile([string]$Database, [string]$SqlFilePath) {
    $raw = Get-Content -Raw -Encoding UTF8 $SqlFilePath
    $raw | docker compose -f $ComposeFile exec -T db psql -v ON_ERROR_STOP=1 -U $PgUser -d $Database
    if ($LASTEXITCODE -ne 0) {
        throw "psql failed executing $SqlFilePath on $Database"
    }
}

function Invoke-PsqlScalar([string]$Database, [string]$Sql) {
    $out = docker compose -f $ComposeFile exec -T db psql -v ON_ERROR_STOP=1 -U $PgUser -d $Database -tAc $Sql
    if ($LASTEXITCODE -ne 0) {
        throw "psql command failed on $Database"
    }
    return ($out | Out-String).Trim()
}

switch ($Action) {
    "up" {
        docker compose -f $ComposeFile up -d --wait db
    }
    "migrate" {
        Push-Location $BackendDir
        try {
            npm run migration:run
            if ($LASTEXITCODE -ne 0) { throw "TypeORM migration:run failed" }
        } finally {
            Pop-Location
        }
    }
    "seed" {
        Push-Location $BackendDir
        try {
            npm run seed:dev
            if ($LASTEXITCODE -ne 0) { throw "TypeORM seed:dev failed" }
        } finally {
            Pop-Location
        }
    }
    "verify" {
        Write-Host "==> Running Person 3 SQL schema, PostGIS, and constraint verification on $TestDb"
        Invoke-PsqlFile $TestDb (Join-Path $DbDir "tests\001_schema_and_constraint_verification.sql")
        Write-Host "==> All SQL database verification checks passed!"
    }
    "e2e" {
        Push-Location $BackendDir
        try {
            npm run test:e2e
            if ($LASTEXITCODE -ne 0) { throw "Backend E2E tests failed" }
        } finally {
            Pop-Location
        }
    }
    "reset" {
        Write-Host "==> Recreating $DevDb and $TestDb"
        Invoke-PsqlScalar "postgres" "DROP DATABASE IF EXISTS `"$DevDb`" WITH (FORCE);" | Out-Null
        Invoke-PsqlScalar "postgres" "DROP DATABASE IF EXISTS `"$TestDb`" WITH (FORCE);" | Out-Null
        Invoke-PsqlScalar "postgres" "CREATE DATABASE `"$DevDb`" OWNER `"$PgUser`";" | Out-Null
        Invoke-PsqlScalar "postgres" "CREATE DATABASE `"$TestDb`" OWNER `"$PgUser`";" | Out-Null
        Invoke-PsqlScalar $DevDb "CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE EXTENSION IF NOT EXISTS postgis;" | Out-Null
        Invoke-PsqlScalar $TestDb "CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE EXTENSION IF NOT EXISTS postgis;" | Out-Null
        Push-Location $BackendDir
        try {
            npm run migration:run
            npm run seed:dev
        } finally {
            Pop-Location
        }
    }
    "backup" {
        $backupDir = Join-Path $DbDir "backups"
        New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
        $ts = (Get-Date).ToUniversalTime().ToString("yyyyMMdd_HHmmss")
        $outFile = Join-Path $backupDir "${DevDb}_${ts}.dump"
        cmd /c "docker compose -f `"$ComposeFile`" exec -T db pg_dump -U $PgUser -d $DevDb -Fc > `"$outFile`""
        if ($LASTEXITCODE -ne 0) { throw "pg_dump failed" }
        Write-Host "==> Backup created: $outFile"
    }
}
