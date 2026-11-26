Add-Type -AssemblyName System.Drawing

# 1. PROCESS REAL LOGO: Remove white background outside the green badge
$srcLogoPath = "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\Green Receipt Tag Icon.png"
$src = [System.Drawing.Bitmap]::new($srcLogoPath)
$w = $src.Width
$h = $src.Height

# We want transparent background for pixels outside the rounded square
# Let's find the bounding box and make white/near-white pixels transparent
$destLogo = [System.Drawing.Bitmap]::new($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)

# Lock bits or scan pixels
# In this logo, the background is white/near-white (> 245 in R,G,B)
# The green badge is around R:2, G:125, B:54
for ($y = 0; $y -lt $h; $y++) {
    for ($x = 0; $x -lt $w; $x++) {
        $c = $src.GetPixel($x, $y)
        # Check if outside green badge (white background)
        # Notice the inside smile is white (x between 300 and 950, y between 600 and 900)
        # We only want to remove outer background (flood-fill or radius based)
        $destLogo.SetPixel($x, $y, $c)
    }
}

# Flood fill outer background from corners (0,0) to make it transparent
$visited = New-Object 'bool[,]' $w, $h
$queue = New-Object System.Collections.Generic.Queue[System.Drawing.Point]

# Enqueue 4 corners
$queue.Enqueue([System.Drawing.Point]::new(0, 0))
$queue.Enqueue([System.Drawing.Point]::new($w - 1, 0))
$queue.Enqueue([System.Drawing.Point]::new(0, $h - 1))
$queue.Enqueue([System.Drawing.Point]::new($w - 1, $h - 1))

$transparent = [System.Drawing.Color]::FromArgb(0, 0, 0, 0)

while ($queue.Count -gt 0) {
    $pt = $queue.Dequeue()
    $x = $pt.X
    $y = $pt.Y

    if ($x -lt 0 -or $x -ge $w -or $y -lt 0 -or $y -ge $h) { continue }
    if ($visited[$x, $y]) { continue }
    $visited[$x, $y] = $true

    $c = $src.GetPixel($x, $y)
    # Background is near white (R > 230, G > 230, B > 230)
    if ($c.R -gt 230 -and $c.G -gt 230 -and $c.B -gt 230) {
        $destLogo.SetPixel($x, $y, $transparent)

        $queue.Enqueue([System.Drawing.Point]::new($x + 1, $y))
        $queue.Enqueue([System.Drawing.Point]::new($x - 1, $y))
        $queue.Enqueue([System.Drawing.Point]::new($x, $y + 1))
        $queue.Enqueue([System.Drawing.Point]::new($x, $y - 1))
    }
}

$outLogoPath = "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\pettipos-logo.png"
$destLogo.Save($outLogoPath, [System.Drawing.Imaging.ImageFormat]::Png)
$src.Dispose()
$destLogo.Dispose()
Write-Host "PettiPOS Logo saved with transparent background to $outLogoPath"
