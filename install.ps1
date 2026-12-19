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
        $useGitHub = $false
        if (Get-Command gh -ErrorAction SilentlyContinue) {
            gh auth status --hostname github.com *> $null
            $useGitHub = ($LASTEXITCODE -eq 0)
        }
        foreach ($file in @('SHA256SUMS', $package)) {
            $target = Join-Path $work $file
            if ($useGitHub) {
                gh release download $tag -R $repo -p $file -O $target
                if ($LASTEXITCODE) { throw "Unable to download $file." }
            } else {
                Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/$repo/releases/download/$tag/$file" -OutFile $target
            }
        }
        $match = @(Select-String -LiteralPath $checksums -Pattern '^([0-9a-fA-F]{64})\s+PiPulse-Setup\.exe$')
        if ($match.Count -ne 1 -or (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash -ne $match[0].Matches[0].Groups[1].Value) {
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
