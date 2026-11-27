Add-Type -AssemblyName System.Drawing

$srcPath = "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\pettipos-logo.png"
$src = [System.Drawing.Bitmap]::new($srcPath)
$w = $src.Width
$h = $src.Height

$minX = $w; $minY = $h; $maxX = 0; $maxY = 0
for ($y = 0; $y -lt $h; $y++) {
    for ($x = 0; $x -lt $w; $x++) {
        if ($src.GetPixel($x, $y).A -gt 10) {
            if ($x -lt $minX) { $minX = $x }
            if ($x -gt $maxX) { $maxX = $x }
            if ($y -lt $minY) { $minY = $y }
            if ($y -gt $maxY) { $maxY = $y }
        }
    }
}

$cw = $maxX - $minX + 1
$ch = $maxY - $minY + 1
$rect = [System.Drawing.Rectangle]::new($minX, $minY, $cw, $ch)
$cropped = $src.Clone($rect, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$src.Dispose()

$cropped.Save($srcPath, [System.Drawing.Imaging.ImageFormat]::Png)
$cropped.Dispose()
Write-Host "Trimmed pettipos-logo.png to ${cw}x${ch} (from ${w}x${h})"
