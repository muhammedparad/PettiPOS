Add-Type -AssemblyName System.Drawing

$boardPath = "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\concept_master_board.png"
$board = [System.Drawing.Bitmap]::new($boardPath)
$W = $board.Width
$H = $board.Height
Write-Host "Concept Board: $W x $H"

# We want to find the exact inner screen rectangle for each of the 5 phones.
# Phone 1 (Splash)
# Phone 2 (Run Your Store Effortlessly)
# Phone 3 (Faster Sales & Billing)
# Phone 4 (Stay in Control)
# Phone 5 (Sign In)

# In the 1672x941 image:
# Looking at the top row of 5 phones:
# Each phone has a dark green/black border and rounded corners.
# Let's inspect along y = 300 to find the 5 phone screen spans.
for ($x = 0; $x -lt $W; $x += 10) {
    $c = $board.GetPixel($x, 300)
    # Write-Host "$x: R=$($c.R) G=$($c.G) B=$($c.B)"
}

# Let's do a precise horizontal scan across Y=200, Y=300, Y=400:
# Phone centers are roughly at X = 210, 530, 850, 1170, 1490
# Let's crop candidate regions around each phone with exact dimensions:
# Width of each phone screen is ~296px, height is ~624px.
# Top of screen: Y ~ 58
# Bottom of screen: Y ~ 682

# Phone 1: X: 64 to 360  (W: 296, H: 624)
# Phone 2: X: 384 to 680 (W: 296, H: 624)
# Phone 3: X: 704 to 1000 (W: 296, H: 624)
# Phone 4: X: 1024 to 1320 (W: 296, H: 624)
# Phone 5: X: 1344 to 1640 (W: 296, H: 624)

function Crop-Exact($name, $x, $y, $w, $h) {
    $rect = [System.Drawing.Rectangle]::new($x, $y, $w, $h)
    $cropped = $board.Clone($rect, $board.PixelFormat)
    $out = "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\$name.png"
    $cropped.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
    $cropped.Dispose()
    Write-Host "Extracted $out (X=$x, Y=$y, W=$w, H=$h)"
}

# Let's extract the phone bodies (excluding the outer chassis or including screen bezel)
# Inside screen:
Crop-Exact "phone1_splash_screen" 64 56 300 626
Crop-Exact "phone2_slide1_screen" 384 56 300 626
Crop-Exact "phone3_slide2_screen" 704 56 300 626
Crop-Exact "phone4_slide3_screen" 1024 56 300 626
Crop-Exact "phone5_signin_screen" 1344 56 300 626

# Also extract the 3D illustration zones with zero crop, full background context:
# On Phone 2, artwork zone is between Y = 135 and Y = 430:
Crop-Exact "art_slide1_full_context" 388 140 292 290
Crop-Exact "art_slide2_full_context" 708 140 292 290
Crop-Exact "art_slide3_full_context" 1028 140 292 290

$board.Dispose()
