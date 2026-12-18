[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Archive,
    [Parameter(Mandatory)][string]$Checksums,
    [Parameter(Mandatory)][ValidatePattern('\A[0-9a-f]{40}\z')][string]$Commit,
    [Parameter(Mandatory)][string]$Destination,
    [Parameter(Mandatory)][ValidatePattern('\A[a-zA-Z0-9][a-zA-Z0-9._-]*\z')][string]$ArchiveRoot
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$Destination = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $Destination) { throw 'Destination already exists.' }

# This is a source-only ZIP of regular files, not a general archive extractor.
$tree = git ls-tree -r -l --full-tree $Commit
if ($LASTEXITCODE -ne 0 -or -not $tree) { throw 'Cannot read the expected Git tree.' }
$files = [Collections.Generic.Dictionary[string, object]]::new([StringComparer]::Ordinal)
$windowsPaths = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($row in $tree) {
    if ($row -cnotmatch '\A100(?:644|755) blob ([a-f0-9]{40}) +([0-9]+)\t([a-zA-Z0-9._/-]+)\z') {
        throw 'Expected Git tree contains an unsupported entry.'
    }
    $path = $Matches[3]
    $blob = @{ Hash = $Matches[1]; Length = [long]$Matches[2] }
    foreach ($segment in $path.Split('/')) {
        if (-not $segment -or $segment.EndsWith('.') -or $segment -match '\A(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9]|\.git)(?:\.|\z)') {
            throw 'Expected Git tree contains an unsafe Windows path.'
        }
    }
    if (-not $windowsPaths.Add($path)) { throw 'Expected Git tree contains a Windows path collision.' }
    $files.Add($path, $blob)
}

$name = [regex]::Escape([IO.Path]::GetFileName($Archive))
$checksum = [IO.File]::ReadAllText([IO.Path]::GetFullPath($Checksums))
if ($checksum -cnotmatch "\A([a-fA-F0-9]{64})  $name(?:\r?\n)?\z") {
    throw 'Expected one SHA-256 record naming the source ZIP.'
}
$expected = $Matches[1]
$stream = [IO.File]::OpenRead([IO.Path]::GetFullPath($Archive))
try {
    $sha256 = [Security.Cryptography.SHA256]::Create()
    try {
        $actual = [BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-', '')
    } finally {
        $sha256.Dispose()
    }
    if ($actual -ine $expected) { throw 'Archive SHA-256 mismatch.' }
    $stream.Position = 0
    $zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Read, $true)
    try {
        $seen = [Collections.Generic.Dictionary[string, object]]::new([StringComparer]::Ordinal)
        $prefix = "$ArchiveRoot/"
        foreach ($entry in $zip.Entries) {
            if (-not $entry.FullName.StartsWith($prefix, [StringComparison]::Ordinal)) {
                throw 'Archive entry is outside the expected root.'
            }
            # Ignore directory metadata; only verified regular files are written below.
            if ($entry.FullName.EndsWith('/') -and $entry.Length -eq 0) { continue }
            $path = $entry.FullName.Substring($prefix.Length)
            $mode = ($entry.ExternalAttributes -shr 16) -band 0xf000
            if (-not $files.ContainsKey($path) -or $seen.ContainsKey($path) -or $mode -notin @(0, 0x8000)) {
                throw 'Archive has an unexpected, duplicate or non-regular file.'
            }

            $blob = $files[$path]
            if ($entry.Length -ne $blob.Length) { throw 'Archive content differs from the commit.' }
            $hash = [Security.Cryptography.IncrementalHash]::CreateHash([Security.Cryptography.HashAlgorithmName]::SHA1)
            $inputStream = $entry.Open()
            try {
                $hash.AppendData([Text.Encoding]::ASCII.GetBytes("blob $($blob.Length)`0"))
                $buffer = [byte[]]::new(65536)
                $length = 0L
                while (($read = $inputStream.Read($buffer, 0, $buffer.Length)) -gt 0) {
                    $length += $read
                    if ($length -gt $blob.Length) { throw 'Archive content differs from the commit.' }
                    $hash.AppendData($buffer, 0, $read)
                }
                $digest = [BitConverter]::ToString($hash.GetHashAndReset()).Replace('-', '')
                if ($length -ne $blob.Length -or $digest -ine $blob.Hash) {
                    throw 'Archive content differs from the commit.'
                }
            } finally {
                $inputStream.Dispose()
                $hash.Dispose()
            }
            $seen.Add($path, $entry)
        }
        if ($seen.Count -ne $files.Count) { throw 'Archive is missing committed files.' }

        New-Item -ItemType Directory -Path $Destination | Out-Null
        foreach ($pair in $seen.GetEnumerator()) {
            $target = Join-Path $Destination $pair.Key
            [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($pair.Value, $target)
        }
    } finally {
        $zip.Dispose()
    }
} finally {
    $stream.Dispose()
}

Write-Output "Verified and extracted $($files.Count) source files; SHA-256 $($actual.ToLowerInvariant())."
