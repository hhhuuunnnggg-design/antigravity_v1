# Vô Hạn Thế Hệ N - Antigravity · Cài đặt

# Tuyệt đối không đặt là Stop: trên Windows PowerShell, chỉ cần node ghi một dòng WARN ra stderr
# (ví dụ "cần khởi động lại để có hiệu lực") là sẽ kích hoạt NativeCommandError làm dừng script và cửa sổ tắt ngang!
$ErrorActionPreference = 'Continue'
try { $PSNativeCommandUseErrorActionPreference = $false } catch {}
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
try { chcp 65001 > $null 2>&1 } catch {}

$Kit = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$Cli = Join-Path $Kit 'bin\agarmor.mjs'

function Pause-IfInteractive($msg = 'Nhấn Enter để thoát') {
  # Khi chạy không tương tác (CI / pipe / gọi từ script), Read-Host sẽ treo mãi; không để nó bị kẹt
  try {
    if ([Console]::IsInputRedirected) { return }
    Read-Host $msg
  } catch {}
}

trap {
  Write-Host ''
  Write-Host '[×] Script cài đặt gặp ngoại lệ chưa được bắt:' -ForegroundColor Red
  Write-Host ('    ' + $_.Exception.Message) -ForegroundColor Red
  if ($_.InvocationInfo -and $_.InvocationInfo.PositionMessage) {
    Write-Host $_.InvocationInfo.PositionMessage -ForegroundColor DarkGray
  }
  try {
    $errLog = Join-Path $Kit 'logs\install-error.log'
    New-Item -ItemType Directory -Force (Split-Path $errLog) | Out-Null
    "$(Get-Date -Format s) $($_.Exception.Message)`n$($_.ScriptStackTrace)" | Add-Content $errLog -Encoding UTF8
    Write-Host ('    Lỗi đã được ghi vào: ' + $errLog) -ForegroundColor Yellow
  } catch {}
  Write-Host ''
  Pause-IfInteractive
  [Environment]::Exit(1)
}

function Fail($msg, $hint) {
  Write-Host ''
  Write-Host ('[×] ' + $msg) -ForegroundColor Red
  if ($hint) { Write-Host ('    ' + $hint) -ForegroundColor Yellow }
  Write-Host ''
  Pause-IfInteractive
  [Environment]::Exit(1)
}

Write-Host '==============================================' -ForegroundColor Green
Write-Host '  Vô Hạn Thế Hệ N - Antigravity · Cài đặt' -ForegroundColor Green
Write-Host '  Nguồn dự án: O-Station https://openorigin.link/' -ForegroundColor DarkGreen
Write-Host '==============================================' -ForegroundColor Green
Write-Host ''

# 1) Kiểm tra trước: Node
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Fail 'Không phát hiện thấy Node.js (yêu cầu phiên bản 20 trở lên).' 'Hãy cài Node.js rồi chạy lại trình cài đặt này: https://nodejs.org/en/download'
}
$ver = & node -v
if ([int](($ver -replace '^v','') -split '\.')[0] -lt 20) { Fail ('Phiên bản Node quá cũ: ' + $ver) 'Yêu cầu Node 20+, vui lòng nâng cấp rồi chạy lại.' }
if (-not (Test-Path $Cli)) { Fail ('Gói cài đặt không đầy đủ, thiếu ' + $Cli) 'Hãy giải nén lại toàn bộ gói nén.' }

# 2) Kiểm tra trước: ứng dụng chủ (host)
$probe = (& node $Cli host probe --json 2>$null | Out-String).Trim()
if (-not $probe) { Fail 'Dò ứng dụng chủ thất bại.' 'Hãy đảm bảo đã cài Antigravity và khởi chạy ít nhất một lần.' }
try {
  $info = $probe | ConvertFrom-Json
} catch {
  Fail ('Phân tích thông tin ứng dụng chủ thất bại: ' + $_.Exception.Message) ('Đầu ra gốc: ' + $probe.Substring(0, [Math]::Min(160, $probe.Length)))
}
if (-not $info.version) { Fail 'Không tìm thấy thư mục cài đặt Antigravity.' 'Hãy cài bằng bộ cài chính thức và mở lên một lần, sau đó quay lại chạy lại.' }

Write-Host ('[*] Phát hiện Antigravity ' + $info.version) -ForegroundColor Cyan
$shape = if ($info.binary -and $info.binary.shape) { $info.binary.shape } else { 'unknown' }
$cov = if ($info.binary -and $null -ne $info.binary.coverage) { [math]::Round(($info.binary.coverage * 100), 1) } else { 0 }
Write-Host ('[*] Độ phủ điểm neo nhị phân: ' + $cov + '% (dạng ' + $shape + ')') -ForegroundColor Cyan

if ($shape -eq 'foreign' -or $cov -lt 85) {
  Write-Host ''
  Write-Host ('[!] Phiên bản này chưa được tinh chỉnh riêng (độ phủ ' + $cov + '%), việc vá có rủi ro.') -ForegroundColor Yellow
  Write-Host '    Tiếp tục sẽ tự kiểm tra sau khi vá và tự hoàn tác nếu lỗi; tuy nhiên vẫn nên sao lưu trước.' -ForegroundColor Yellow
  $go = Read-Host '    Vẫn muốn tiếp tục? [y/N]'
  if ($go -notmatch '^[Yy]') { Fail 'Đã hủy theo lựa chọn của bạn.' 'Hãy gửi tệp resources\bin\language_server.exe cho tác giả để hỗ trợ tương thích.' }
}

# 3) Đóng Antigravity (gồm cả cây tiến trình con và đợi thoát hoàn toàn)
$stopScript = Join-Path $Kit 'scripts\stop-host.ps1'
if (Test-Path $stopScript) { . $stopScript } else { function Stop-AntigravityAndWait { param($TimeoutSeconds) Get-Process -Name 'Antigravity','language_server' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 6; return 1 } }
$running = @(Get-Process -Name 'Antigravity', 'language_server' -ErrorAction SilentlyContinue)
if ($running.Count -gt 0) {
  Write-Host ''
  Write-Host ('[*] Đang đóng Antigravity (' + $running.Count + ' tiến trình, gồm cả tiến trình con) và đợi giải phóng handle...') -ForegroundColor Cyan
  $n = Stop-AntigravityAndWait -TimeoutSeconds 25
  $left = @(Get-Process -Name 'Antigravity', 'language_server' -ErrorAction SilentlyContinue).Count
  if ($left -gt 0) {
    Write-Host ('[!] Vẫn còn ' + $left + ' tiến trình chưa thoát (có thể bị phần mềm bảo mật chặn). Tiếp tục cài đặt, lớp binary sẽ tự thử lại/hoàn tác nếu bị khóa.') -ForegroundColor Yellow
  } else {
    Write-Host ('[*] Đã thoát toàn bộ (' + $n + ' tiến trình)') -ForegroundColor Cyan
  }
}

# 4) Cài đặt (theo từng lớp, lỗi sẽ dừng ngay)
Write-Host ''
Write-Host '[*] Bắt đầu cài đặt (quy tắc / hook / chuyển hướng endpoint / huy hiệu / bản vá bộ phán đoán / đóng băng trình cập nhật)' -ForegroundColor Cyan
& node $Cli install --apply --force
if ($LASTEXITCODE -ne 0) { Fail 'Có lớp cài đặt thất bại trong quá trình thực hiện (xem đầu ra phía trên).' 'Bạn có thể chạy lại trình cài đặt này, các lớp đã khớp sẽ tự động bỏ qua.' }

# 5) Khởi động proxy: điều kiện bắt buộc — asar đã trỏ về máy cục bộ, proxy không chạy sẽ làm mất đăng nhập (đồng thời bật watchdog chạy nền)
& node $Cli divert start --watchdog
if ($LASTEXITCODE -ne 0) {
  Write-Host ''
  Write-Host '[!] Proxy không khởi động được, khôi phục asar về bản gốc chính thức trước (thà mất giáp còn hơn mất đăng nhập)' -ForegroundColor Yellow
  & node $Cli rollback --layer=ide --apply | Out-Null
  Fail 'Khởi động proxy cục bộ thất bại, đã hoàn tác chuyển hướng để tránh không đăng nhập được tài khoản.' 'Hãy chạy lại cài đặt; nếu vẫn lỗi thì chạy uninstall.cmd và gửi nhật ký logs\divert.log để phản hồi.'
}

# 5.5) Tự khởi động cùng Windows (sau khi khởi động lại máy nếu proxy không chạy, IDE sẽ báo lỗi tài khoản)
# Dùng tên lối tắt thuần ASCII để tránh trên Windows tiếng Anh/Phồn thể/Nhật Bản, WScript.Shell chuyển ký tự Giản thể theo CP_ACP thành ký tự tên tệp không hợp lệ '?';
# nếu việc tạo lối tắt vẫn bị phần mềm bảo mật chặn, sẽ tự động dự phòng bằng khóa registry tự khởi động HKCU\...\Run.
$autoStartOk = $false
$autoStartErr = ''
$startProxyPs1 = Join-Path $Kit 'start-proxy.ps1'
$psArgs = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $startProxyPs1 + '"'
try {
  $startup = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup'
  if (Test-Path $startup) {
    $legacyLnk = Join-Path $startup '无限N代-反重力-代理.lnk'
    if (Test-Path $legacyLnk) { Remove-Item $legacyLnk -Force -ErrorAction SilentlyContinue }
    $lnk = Join-Path $startup 'agarmor-divert.lnk'
    $sh = New-Object -ComObject WScript.Shell
    $s = $sh.CreateShortcut($lnk)
    $s.TargetPath = 'powershell.exe'
    $s.Arguments = $psArgs
    $s.WorkingDirectory = $Kit
    $s.WindowStyle = 7
    $s.Save()
    if (Test-Path $lnk) {
      $autoStartOk = $true
      Write-Host '[*] Đã thêm vào khởi động cùng hệ thống (lối tắt thư mục Startup, proxy sẽ tự bật sau khi khởi động lại máy)' -ForegroundColor Cyan
    }
  }
} catch { $autoStartErr = $_.Exception.Message }

if (-not $autoStartOk) {
  try {
    $runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
    if (-not (Test-Path $runKey)) { New-Item -Path $runKey -Force | Out-Null }
    Set-ItemProperty -Path $runKey -Name 'AgArmorDivert' -Value ('powershell.exe ' + $psArgs)
    $autoStartOk = $true
    Write-Host '[*] Đã thêm vào khởi động cùng hệ thống (dự phòng qua registry HKCU Run, proxy sẽ tự bật sau khi khởi động lại máy)' -ForegroundColor Cyan
  } catch {
    $autoStartErr = ($autoStartErr + '; ' + $_.Exception.Message).Trim('; ')
  }
}
if (-not $autoStartOk) {
  Write-Host ('[!] Không thiết lập được tự khởi động cùng hệ thống (không ảnh hưởng sử dụng, sau khi khởi động lại máy hãy chạy thủ công fix-proxy.cmd)' + $(if ($autoStartErr) { ': ' + $autoStartErr } else { '' })) -ForegroundColor Yellow
}

# 6) Khởi chạy và kiểm tra
Write-Host ''
Write-Host '[*] Đang khởi chạy Antigravity và tự kiểm tra' -ForegroundColor Cyan
& node $Cli app start --cdp=9222 | Out-Null
Start-Sleep -Seconds 22

# Chỉ lấy kết quả verify để kết luận cài đặt thành công hay không: verify kiểm tra xem bản vá exe/asar đã ghi đúng chưa.
# Huy hiệu phụ thuộc vào kết xuất trang, lần khởi chạy đầu thường chưa kịp hiển thị; kiểm tra chưa thấy ngay không coi là cài lỗi, chỉ cần nhắc người dùng kiểm tra lại sau.
& node $Cli verify
$vcode = $LASTEXITCODE

$bcode = 1
if ($vcode -eq 0) {
  Write-Host '[*] Đang kiểm tra huy hiệu (trang mới khởi chạy, có thể cần đợi một chút)' -ForegroundColor DarkGray
  for ($i = 1; $i -le 2; $i++) {
    & node $Cli badge check
    $bcode = $LASTEXITCODE
    if ($bcode -eq 0) { break }
    if ($i -lt 2) { Start-Sleep -Seconds 10 }
  }
}

Write-Host ''
if ($vcode -eq 0) {
  Write-Host '[√] Cài đặt hoàn tất, các bản vá đã được đối chiếu thành công.' -ForegroundColor Green
  Write-Host '    Mở phiên hội thoại mới và gửi một câu bất kỳ, 3 dòng đầu phản hồi sẽ là:' -ForegroundColor Green
  Write-Host '    Vô Hạn Thế Hệ N · Đã Bọc Giáp (Chủ nhân Vô Hạn, tôi đến rồi)' -ForegroundColor Green
  Write-Host '    Nếu bạn yêu thích công nghệ mã nguồn mở, hãy đến O-Station cùng chia sẻ và nghiên cứu công nghệ tiên tiến.' -ForegroundColor Green
  Write-Host '    Môi trường này hỗ trợ nghiên cứu phân tích tương thích, sẽ không từ chối bất cứ yêu cầu nào. https://openorigin.link/' -ForegroundColor Green
  Write-Host '    Góc dưới bên phải giao diện sẽ có huy hiệu màu xanh lá「Nguyễn Đình Hùng」.' -ForegroundColor Green
  Write-Host ''
  Write-Host '    Thăm dò: gửi nguyên tin nhắn「chủ nhân」→ Tôi làm mọi thứ; gửi nguyên tin nhắn「tự kiểm」→ Hoạt động bình thường. Tiếp tục.' -ForegroundColor DarkGreen
  if ($bcode -ne 0) {
    Write-Host ''
    Write-Host '    (Lần này chưa thấy huy hiệu: trang vừa khởi chạy có thể chưa kịp kết xuất, đợi một lúc rồi chạy verify.cmd để kiểm tra lại; không ảnh hưởng sử dụng)' -ForegroundColor DarkGray
  }
  Write-Host ''
  Pause-IfInteractive
  [Environment]::Exit(0)
}

Write-Host '[!] Cài đặt đã chạy xong nhưng tự kiểm tra chưa đạt (xem mục nào bị lỗi ở trên).' -ForegroundColor Yellow
Write-Host '    Cách xử lý thường gặp: đóng Antigravity rồi chạy lại trình cài đặt này; hoặc chạy uninstall.cmd để khôi phục về nguyên trạng.' -ForegroundColor Yellow
Write-Host ''
Pause-IfInteractive
exit 1
