#!/bin/bash
# Compila l'APK e lo firma con i segreti FIRMA (il file .pfx in base64) e FIRMA_PASSWORD.
set -euo pipefail
cd "$(dirname "$0")"
export FIRMA_FILE="$RUNNER_TEMP/firma.pfx" FIRMA_PASSWORD
trap 'rm -f "$FIRMA_FILE"' EXIT
errore() { echo "::error::$1"; exit 1; }

printf '%s' "$FIRMA" | tr -d '[:space:]' | base64 -d > "$FIRMA_FILE" 2>/dev/null ||
  errore "Il segreto FIRMA non è completo: va incollato di nuovo."
contenuto=$(LC_ALL=C keytool -list -v -storetype PKCS12 -keystore "$FIRMA_FILE" -storepass:env FIRMA_PASSWORD 2>/dev/null) ||
  errore "FIRMA e FIRMA_PASSWORD non corrispondono: controlla la password o incolla di nuovo la firma."
# Prima firma, preparata da Claude e mai usata: non va accettata, perché non l'ha creata il proprietario.
if grep -q '33:AF:45:14:35:66:9F:1E:A0:97:9F:1F:C9:40:1F:9B:78:C7:BA:1E:31:B1:A4:6C:09:32:A4:84:4C:97:85:AC' <<< "$contenuto"; then
  errore "FIRMA contiene la vecchia firma: va sostituita con quella creata sul proprio PC."
fi
# Windows sceglie da solo il nome della chiave dentro il file.
FIRMA_NOME=$(sed -n 's/^Alias name: //p' <<< "$contenuto" | head -1)
export FIRMA_NOME

./gradlew --no-daemon assembleRelease
"$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)/apksigner" verify --print-certs \
  app/build/outputs/apk/release/app-release.apk
mv app/build/outputs/apk/release/app-release.apk splitwiser.apk
