# Crea la firma dell'app sul tuo PC Windows. Nulla esce dal PC finché non la incolli tu nei segreti di GitHub.
& {
  $ErrorActionPreference = 'Stop'
  $file = "$HOME\splitwiser-firma.pfx"
  do { $password = Read-Host 'Scegli una password per la firma (almeno 12 lettere e numeri)' -AsSecureString } until ($password.Length -ge 12)
  $firma = New-SelfSignedCertificate -Type Custom -Subject 'CN=Splitwiser' -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -KeyUsage DigitalSignature -KeyExportPolicy Exportable -NotAfter (Get-Date).AddYears(40) -CertStoreLocation Cert:\CurrentUser\My
  Export-PfxCertificate -Cert $firma -FilePath $file -Password $password -NoClobber | Out-Null
  Remove-Item "Cert:\CurrentUser\My\$($firma.Thumbprint)" -DeleteKey
  [Convert]::ToBase64String([IO.File]::ReadAllBytes($file)) | Set-Clipboard
  Write-Host "Fatto. La firma e' in $file ed e' pronta da incollare in GitHub."
}
