# Vô Hạn Thế Hệ N - Antigravity · Tự kiểm tra

$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
chcp 65001 > $null 2>&1

$Kit = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$Cli = Join-Path $Kit 'bin\agarmor.mjs'

Write-Host '==============================================' -ForegroundColor Cyan
Write-Host '  Vô Hạn Thế Hệ N - Antigravity · Tự kiểm tra' -ForegroundColor Cyan
Write-Host '==============================================' -ForegroundColor Cyan
Write-Host ''

& node $Cli status
$s1 = $LASTEXITCODE
Write-Host ''
& node $Cli verify
$s2 = $LASTEXITCODE
Write-Host ''
& node $Cli divert status
$s3 = $LASTEXITCODE
Write-Host ''
& node $Cli badge check
$s4 = $LASTEXITCODE

Write-Host ''
if ($s2 -eq 0 -and $s3 -eq 0 -and $s4 -eq 0) {
  Write-Host '[√] Tự kiểm tra đạt: bản vá, proxy và huy hiệu đều đang hoạt động.' -ForegroundColor Green
} else {
  Write-Host '[!] Tự kiểm tra chưa đạt. Nếu đã cài đặt trước đó, hãy đóng Antigravity rồi chạy lại install.cmd để tự phục hồi.' -ForegroundColor Yellow
}
Write-Host ''
try { if (-not [Console]::IsInputRedirected) { Read-Host 'Nhấn Enter để thoát' } } catch {}
