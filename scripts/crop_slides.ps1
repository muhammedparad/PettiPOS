Add-Type -AssemblyName System.Drawing

# 1. Slide 1 Image: media_1795711247024_562c656f.jpg
# 2. Slide 2 Image: media_1795711231952_6f7b1114.jpg
# 3. Slide 3 Image: media_1795711238807_1158390a.jpg
# 4. Sign In Image: media_1795711223420_944881e1.jpg

$slide1Src = "C:\Users\umark\.gemini\antigravity\brain\23bfa52f-8562-4712-85e9-02e8e93ecd92\.user_uploaded\media_1795711247024_562c656f.jpg"
$slide2Src = "C:\Users\umark\.gemini\antigravity\brain\23bfa52f-8562-4712-85e9-02e8e93ecd92\.user_uploaded\media_1795711231952_6f7b1114.jpg"
$slide3Src = "C:\Users\umark\.gemini\antigravity\brain\23bfa52f-8562-4712-85e9-02e8e93ecd92\.user_uploaded\media_1795711238807_1158390a.jpg"

function Crop-Illustration($srcPath, $outPath, $cropYStartRatio, $cropHeightRatio) {
    $img = [System.Drawing.Bitmap]::new($srcPath)
    $w = $img.Width
    $h = $img.Height

    $y = [int]($h * $cropYStartRatio)
    $ch = [int]($h * $cropHeightRatio)
    if ($y + $ch -gt $h) { $ch = $h - $y }

    $rect = [System.Drawing.Rectangle]::new(0, $y, $w, $ch)
    $cropped = $img.Clone($rect, $img.PixelFormat)

    # Scale nicely if needed or save directly
    $dest = [System.Drawing.Bitmap]::new($w, $ch)
    $g = [System.Drawing.Graphics]::FromImage($dest)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($cropped, 0, 0, $w, $ch)
    $g.Dispose()

    $dest.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $dest.Dispose()
    $cropped.Dispose()
    $img.Dispose()
    Write-Host "Saved cropped artwork to $outPath"
}

# In the uploaded slides (height ~420), the 3D illustration is between top ~10% (below header) and ~60% (above title text)
Crop-Illustration $slide1Src "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\slide1-art.png" 0.08 0.52
Crop-Illustration $slide2Src "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\slide2-art.png" 0.08 0.52
Crop-Illustration $slide3Src "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\slide3-art.png" 0.08 0.52
