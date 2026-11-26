Add-Type -AssemblyName System.Drawing

$filePath = "c:\Users\umark\Downloads\PettiPOS_Onboarding_Concept.html"
$content = [System.IO.File]::ReadAllText($filePath)

$prefix = '<img src="data:image/png;base64,'
$idx1 = $content.IndexOf($prefix)
if ($idx1 -ge 0) {
    $idx1 += $prefix.Length
    $idx2 = $content.IndexOf('"', $idx1)
    $b64 = $content.Substring($idx1, $idx2 - $idx1).Trim()
    Write-Host "Base64 string length: $($b64.Length)"
    $bytes = [System.Convert]::FromBase64String($b64)
    $outPng = "c:\Users\umark\OneDrive\Documents\@MG\pos\pos SAAS app\public\concept_master_board.png"
    [System.IO.File]::WriteAllBytes($outPng, $bytes)
    
    $bmp = [System.Drawing.Bitmap]::new($outPng)
    Write-Host "SUCCESS! Concept board saved. Dimensions: Width=$($bmp.Width), Height=$($bmp.Height)"
    $bmp.Dispose()
} else {
    Write-Host "Could not find image base64 prefix"
}
