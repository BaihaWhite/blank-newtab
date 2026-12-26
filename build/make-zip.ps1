# 打包成可以直接上传商店的 zip：只带运行时文件，测试与构建脚本不进包。
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

$manifest = Get-Content manifest.json -Raw | ConvertFrom-Json
$version = $manifest.version

$include = @(
  "manifest.json",
  "newtab.html",
  "newtab.css",
  "newtab.js",
  "service_worker.js",
  "icons"
)

foreach ($item in $include) {
  if (-not (Test-Path $item)) { throw "缺少文件：$item" }
}

New-Item -ItemType Directory -Force dist | Out-Null
Get-ChildItem dist -Filter *.zip | Remove-Item -Force

$out = Join-Path $root ("dist/blank-" + $version + ".zip")
Compress-Archive -Path $include -DestinationPath $out -CompressionLevel Optimal -Force

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($out)
$rows = $zip.Entries | Sort-Object FullName | ForEach-Object {
  "{0,-24} {1,8} bytes" -f $_.FullName, $_.Length
}
$zip.Dispose()

$size = [math]::Round((Get-Item $out).Length / 1KB, 1)
Write-Output ("包：" + $out + "  " + $size + " KB")
Write-Output "内容："
$rows | ForEach-Object { "  " + $_ }
