Add-Type -AssemblyName System.Drawing

function Create-Transparent-Illustration($srcPath, $outPath) {
    $src = [System.Drawing.Bitmap]::new($srcPath)
    $w = $src.Width
    $h = $src.Height
    $dest = [System.Drawing.Bitmap]::new($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    
    # We want to remove the solid deep forest green background outside the artwork
    # Deep forest green background in this image is around:
    # R: 0..10, G: 25..55, B: 20..45
    # The illustrations have distinct colors:
    # Shopkeeper: skin tones (orange/peach), shirt (white), hair (dark brown/black), apron (medium green), awning (bright lime/green stripes)
    # Receipt: white paper, checkmark (bright lime green)
    # Boxes: warm cardboard brown/tan, chart (bright neon green / lime)

    # Let's flood fill from top corners to remove the background
    $visited = New-Object 'bool[,]' $w, $h
    $queue = New-Object System.Collections.Generic.Queue[System.Drawing.Point]

    # Initialize all pixels from src
    for ($y = 0; $y -lt $h; $y++) {
        for ($x = 0; $x -lt $w; $x++) {
            $dest.SetPixel($x, $y, $src.GetPixel($x, $y))
        }
    }

    # Queue top border pixels
    for ($x = 0; $x -lt $w; $x++) {
        $queue.Enqueue([System.Drawing.Point]::new($x, 0))
    }

    $transparent = [System.Drawing.Color]::FromArgb(0, 0, 0, 0)

    while ($queue.Count -gt 0) {
        $pt = $queue.Dequeue()
        $x = $pt.X
        $y = $pt.Y

        if ($x -lt 0 -or $x -ge $w -or $y -lt 0 -or $y -ge $h) { continue }
        if ($visited[$x, $y]) { continue }
        $visited[$x, $y] = $true

        $c = $src.GetPixel($x, $y)
        # Background is dark forest green: R < 25 and G < 60 and B < 50
        # Also include top ambient glow if very dark: (R+G+B) < 115 and G > R and G > B
        $isDarkGreen = ($c.R -lt 28 -and $c.G -lt 65 -and $c.B -lt 55) -or ($c.R -lt 15 -and $c.G -lt 50 -and $c.B -lt 45)
        
        if ($isDarkGreen) {
            $dest.SetPixel($x, $y, $transparent)

            $queue.Enqueue([System.Drawing.Point]::new($x + 1, $y))
            $queue.Enqueue([System.Drawing.Point]::new($x - 1, $y))
            $queue.Enqueue([System.Drawing.Point]::new($x, $y + 1))
            $queue.Enqueue([System.Drawing.Point]::new($x, $y - 1))
        }
    }

    $dest.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $dest.Dispose()
    $src.Dispose()
    Write-Host "Created transparent artwork: $outPath"
}

Create-Transparent-Illustration "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\art-slide1-shopkeeper.png" "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\art-slide1-clean.png"
Create-Transparent-Illustration "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\art-slide2-receipt.png" "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\art-slide2-clean.png"
Create-Transparent-Illustration "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\art-slide3-analytics.png" "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\art-slide3-clean.png"
