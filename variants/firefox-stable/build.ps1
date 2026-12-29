param(
    [string]$Output = "../../build/Faska-Firefox-dev.zip"
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
$source = Join-Path $projectRoot "stable"
$destination = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot $Output))
$stage = Join-Path $projectRoot (".firefox-stage-" + [guid]::NewGuid().ToString("N"))
if (-not $stage.StartsWith($projectRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Папка сборки находится вне проекта"
}

try {
    New-Item -ItemType Directory -Path $stage | Out-Null
    Copy-Item -Path (Join-Path $source "*") -Destination $stage -Recurse
    $manifestPath = Join-Path $stage "manifest.json"
    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    $manifest.PSObject.Properties.Remove("minimum_chrome_version")
    $manifest.PSObject.Properties.Remove("side_panel")
    $manifest.permissions = @($manifest.permissions | Where-Object { $_ -ne "sidePanel" })
    $manifest.background = @{ scripts = @("background.js") }
    $manifest | Add-Member -MemberType NoteProperty -Name sidebar_action -Value @{
        default_title = "Фаска"
        default_panel = "sidepanel.html"
        default_icon = "assets/icon32.png"
    }
    $manifest | Add-Member -MemberType NoteProperty -Name browser_specific_settings -Value @{
        gecko = @{ id = "faska-stable@feksyonok.github.io"; strict_min_version = "128.0" }
    }
    $manifest | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $manifestPath -Encoding utf8
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "background.js") -Destination (Join-Path $stage "background.js")
    $panelPath = Join-Path $stage "sidepanel.js"
    $panel = Get-Content $panelPath -Raw
    $accessCall = 'chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).then(() =>'
    if (-not $panel.Contains($accessCall)) { throw "Не найден вызов setAccessLevel в sidepanel.js" }
    $panel.Replace($accessCall, 'Promise.resolve().then(() =>') | Set-Content -LiteralPath $panelPath -Encoding utf8
    New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
    Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $destination -Force
    Write-Output $destination
}
finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
}
