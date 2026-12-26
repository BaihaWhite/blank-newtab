$ErrorActionPreference = "Stop"
$root = "G:\workspace\newtabextension"
$tmp  = Join-Path $env:TEMP "blank-pack-check"
Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
Expand-Archive -Path (Join-Path $root "dist\blank-0.2.0.zip") -DestinationPath $tmp

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead((Join-Path $root "dist\blank-0.2.0.zip"))
$names = $zip.Entries.FullName
$zip.Dispose()

$mf = Get-Content (Join-Path $tmp "manifest.json") -Raw | ConvertFrom-Json
$refs = @($mf.icons.PSObject.Properties.Value) + @($mf.action.default_icon.PSObject.Properties.Value) + @($mf.background.service_worker) + @($mf.chrome_url_overrides.newtab)
$missing = $refs | Where-Object { $names -notcontains $_ }
if ($missing) { "MANIFEST 指向了包里没有的文件: " + ($missing -join ", ") } else { "manifest 引用全部命中 (" + $refs.Count + " 项)" }

$html = Get-Content (Join-Path $tmp "newtab.html") -Raw
$local = [regex]::Matches($html, '(?:src|href)="([^"#:]+)"') | ForEach-Object { $_.Groups[1].Value }
$bad = $local | Where-Object { $names -notcontains $_ }
if ($bad) { "HTML 引用了包里没有的文件: " + ($bad -join ", ") } else { "HTML 本地引用全部命中 (" + $local.Count + " 项)" }

# 用真实扩展加载器过一遍：manifest 字段非法或图标读不出来会在这里报错
$bin = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
& $bin --pack-extension="$tmp" --no-message-box 2>&1 | Out-String | ForEach-Object { $_.Trim() }
$crx = Join-Path $env:TEMP "blank-pack-check.crx"
if (Test-Path $crx) { "pack-extension 通过，产出 " + [math]::Round((Get-Item $crx).Length/1KB,1) + " KB" } else { "pack-extension 没有产出 crx（可能被拒绝）" }
Remove-Item -Recurse -Force $tmp, $crx, ($crx -replace "\.crx$", ".pem") -ErrorAction SilentlyContinue