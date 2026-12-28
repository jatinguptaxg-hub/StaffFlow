$ErrorActionPreference = 'Stop'
$appRoot = $PSScriptRoot
$appUrl = 'http://127.0.0.1:3000'

function Test-StaffFlowReady {
    try {
        $response = Invoke-WebRequest -Uri "$appUrl/login" -UseBasicParsing -TimeoutSec 10
        return $response.StatusCode -eq 200 -and $response.Content -match 'stafflow'
    } catch {
        return $false
    }
}

try {
    if (-not (Test-StaffFlowReady)) {
        $listener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
        if ($listener) {
            # An existing StaffFlow server may still be compiling its first page.
            for ($attempt = 0; $attempt -lt 15; $attempt++) {
                if (Test-StaffFlowReady) { break }
                Start-Sleep -Seconds 2
            }
            if (-not (Test-StaffFlowReady)) {
                throw 'Port 3000 is busy, but StaffFlow is not responding. Close the app using that port and try again.'
            }
        } else {
            $nextCli = Join-Path $appRoot 'node_modules\next\dist\bin\next'
            if (-not (Test-Path -LiteralPath $nextCli)) {
                throw 'StaffFlow dependencies are missing. Run npm install in the StaffFlow folder first.'
            }
            $nodeExe = (Get-Command node.exe -ErrorAction Stop).Source
            $logDirectory = Join-Path $appRoot '.next'
            New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
            $server = Start-Process -FilePath $nodeExe -ArgumentList @("`"$nextCli`"", 'dev', '--hostname', '0.0.0.0', '--port', '3000') -WorkingDirectory $appRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDirectory 'launcher-output.log') -RedirectStandardError (Join-Path $logDirectory 'launcher-error.log') -PassThru
            $ready = $false
            for ($attempt = 0; $attempt -lt 45; $attempt++) {
                if (Test-StaffFlowReady) { $ready = $true; break }
                if ($server.HasExited) { break }
                Start-Sleep -Seconds 2
            }
            if (-not $ready) {
                throw "StaffFlow did not start. See $logDirectory\launcher-error.log for details."
            }
        }
    }
    Start-Process $appUrl
} catch {
    $shell = New-Object -ComObject WScript.Shell
    $shell.Popup($_.Exception.Message, 0, 'StaffFlow could not start', 16) | Out-Null
    exit 1
}
