Add-Type -AssemblyName System.Drawing

$origPath = "C:\Users\umark\.gemini\antigravity\brain\23bfa52f-8562-4712-85e9-02e8e93ecd92\.user_uploaded\media_1795710255916_9c0ebba0.jpg"
$orig = [System.Drawing.Bitmap]::new($origPath)

# In the 1024x576 image, there are 5 phones side by side:
# Phone 1 (Splash): x: ~40..215, y: ~30..415
# Phone 2 (Slide 1 - Effortlessly): x: ~230..405, y: ~30..415
# Phone 3 (Slide 2 - Faster Sales): x: ~420..595, y: ~30..415
# Phone 4 (Slide 3 - Stay in Control): x: ~610..785, y: ~30..415
# Phone 5 (Sign In): x: ~800..975, y: ~30..415

# Let's crop the art/top/body exactly:
# For Phone 2 (Shopkeeper):
# Art rect: x: 236, y: 75, w: 165, h: 180
# For Phone 3 (Receipt):
# Art rect: x: 426, y: 75, w: 165, h: 180
# For Phone 4 (Inventory Boxes):
# Art rect: x: 616, y: 75, w: 165, h: 180
# For Phone 5 (Sign In top header background & wave):
# Header wave rect: x: 800, y: 35, w: 180, h: 135

function Crop-Rect($bmp, $x, $y, $w, $h, $outPath) {
    $rect = [System.Drawing.Rectangle]::new($x, $y, $w, $h)
    $cropped = $bmp.Clone($rect, $bmp.PixelFormat)
    $cropped.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $cropped.Dispose()
    Write-Host "Cropped to $outPath"
}

Crop-Rect $orig 236 65 168 190 "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\screen-slide1-art.png"
Crop-Rect $orig 426 65 168 190 "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\screen-slide2-art.png"
Crop-Rect $orig 616 65 168 190 "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\screen-slide3-art.png"
Crop-Rect $orig 802 34 180 135 "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\signin-top-banner.png"

$orig.Dispose()
