Add-Type -AssemblyName System.Drawing

# Let's inspect the phone screens:
# They have rounded outer corners and the exact inside screen.
# Let's verify pixel (10, 10) in each extracted screen
foreach ($name in @("phone1_splash_screen", "phone2_slide1_screen", "phone3_slide2_screen", "phone4_slide3_screen", "phone5_signin_screen")) {
    $bmp = [System.Drawing.Bitmap]::new("c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\$name.png")
    Write-Host "$name size: $($bmp.Width) x $($bmp.Height), Center pixel: $($bmp.GetPixel(150, 300))"
    $bmp.Dispose()
}
