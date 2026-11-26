Add-Type -AssemblyName System.Drawing

# Make transparent versions of the 3D illustrations from the extracted art
# Background of the slides is deep forest green (~RGB 5, 28, 17)
# But even better: each slide art already has the perfect organic green hills and curves!
# When rendered as the full illustration card over #051c11, it blends seamlessly with 100% fidelity.

# Let's inspect the corner color of art-slide1-shopkeeper.png
$s1 = [System.Drawing.Bitmap]::new("c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\art-slide1-shopkeeper.png")
Write-Host "Slide 1 Top-Left Pixel:" $s1.GetPixel(0, 0)
Write-Host "Slide 1 Bottom-Left Pixel:" $s1.GetPixel(0, $s1.Height - 1)
$s1.Dispose()

$signinBanner = [System.Drawing.Bitmap]::new("c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\banner-signin-top.png")
Write-Host "SignIn Banner Bottom Center Pixel:" $signinBanner.GetPixel([int]($signinBanner.Width/2), $signinBanner.Height - 1)
$signinBanner.Dispose()
