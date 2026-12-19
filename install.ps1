# Download and check the Windows setup program before launching the wizard.
[CmdletBinding()]
param([switch]$VerifyOnly)

& {
    $ErrorActionPreference = 'Stop'
    if ($env:OS -ne 'Windows_NT' -or -not [Environment]::Is64BitOperatingSystem) {
        throw 'Use a 64-bit Windows PC.'
    }
    $repo = 'FactShin/pipulse'
    $tag = 'v1.0.0'
    $package = 'PiPulse-Setup.exe'
    $work = Join-Path ([IO.Path]::GetTempPath()) ('PiPulse-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $work | Out-Null
    $setup = Join-Path $work $package
    $checksums = Join-Path $work 'SHA256SUMS'
    try {
        foreach ($file in @('SHA256SUMS', $package)) {
            $target = Join-Path $work $file
            Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/$repo/releases/download/$tag/$file" -OutFile $target
        }
        $match = @(Select-String -LiteralPath $checksums -Pattern '^([0-9a-fA-F]{64})\s+PiPulse-Setup\.exe$')
        # Windows PowerShell started from cmd may inherit a different module path.
        # Use the built-in .NET stream API so verification does not depend on Get-FileHash.
        $sha = [System.Security.Cryptography.SHA256]::Create()
        try {
            $stream = [System.IO.File]::OpenRead($setup)
            try {
                $digest = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '')
            } finally {
                $stream.Dispose()
            }
        } finally {
            $sha.Dispose()
        }
        if ($match.Count -ne 1 -or $digest -ne $match[0].Matches[0].Groups[1].Value) {
            throw 'Checksum failed. Setup was not launched.'
        }
        Write-Output "Verified $package $tag"
        if (-not $VerifyOnly) {
            $process = Start-Process -FilePath $setup -PassThru
            $process.WaitForExit()
            if ($process.ExitCode -ne 0) { throw "Setup exited with code $($process.ExitCode)." }
        }
    } finally {
        foreach ($item in @($setup, $checksums, $work)) {
            if (Test-Path -LiteralPath $item) { Remove-Item -LiteralPath $item -ErrorAction SilentlyContinue }
        }
    }
}
