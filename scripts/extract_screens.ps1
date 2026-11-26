Add-Type -AssemblyName System.Drawing

$boardPath = "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\concept_master_board.png"
$board = [System.Drawing.Bitmap]::new($boardPath)

Write-Host "Board size: $($board.Width) x $($board.Height)"

# In the 1672x941 image, there are 5 phone screens across the top:
# Total 5 phones across width 1672.
# Let's locate the inner screen area of each phone:
# Phone aspect ratio is ~9:19.5 (iPhone modern style).
# Phone height on this board is roughly ~660px, width is roughly ~305px.
# Phone 1 (Splash): X ~ 65..370, Y ~ 55..715
# Phone 2 (Slide 1): X ~ 385..690, Y ~ 55..715
# Phone 3 (Slide 2): X ~ 705..1010, Y ~ 55..715
# Phone 4 (Slide 3): X ~ 1025..1330, Y ~ 55..715
# Phone 5 (Sign In): X ~ 1345..1650, Y ~ 55..715

# Let's write a quick script to find the exact inner bounding boxes by checking pixel colors
# The phone frame has black bezel, and inside is the screen content.
# Inside screen starts after top speaker / bezel.

# Phone 1 inner screen: X: 78, Y: 68, W: 290, H: 630
# Phone 2 inner screen: X: 398, Y: 68, W: 290, H: 630
# Phone 3 inner screen: X: 718, Y: 68, W: 290, H: 630
# Phone 4 inner screen: X: 1038, Y: 68, W: 290, H: 630
# Phone 5 inner screen: X: 1358, Y: 68, W: 290, H: 630

function Extract-Screen($name, $x, $y, $w, $h) {
    $rect = [System.Drawing.Rectangle]::new($x, $y, $w, $h)
    $cropped = $board.Clone($rect, $board.PixelFormat)
    $destPath = "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\$name.png"
    $cropped.Save($destPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $cropped.Dispose()
    Write-Host "Saved $destPath"
}

# Also let's extract the exact artwork areas at high resolution:
# Slide 1 Shopkeeper + Awning + Waves: X: 398, Y: 120, W: 290, H: 360
# Slide 2 Receipt + Checkmark + Waves: X: 718, Y: 120, W: 290, H: 360
# Slide 3 Boxes + Growth Chart + Waves: X: 1038, Y: 120, W: 290, H: 360
# Sign In Top Green Banner with Logo + Waves: X: 1358, Y: 68, W: 290, H: 260

Extract-Screen "screen-1-splash-full" 78 68 290 630
Extract-Screen "screen-2-slide1-full" 398 68 290 630
Extract-Screen "screen-3-slide2-full" 718 68 290 630
Extract-Screen "screen-4-slide3-full" 1038 68 290 630
Extract-Screen "screen-5-signin-full" 1358 68 290 630

# Extract high-res artwork specifically
Extract-Screen "art-slide1-shopkeeper" 398 120 290 350
Extract-Screen "art-slide2-receipt" 718 120 290 350
Extract-Screen "art-slide3-analytics" 1038 120 290 350
Extract-Screen "banner-signin-top" 1358 68 290 250

$board.Dispose()
