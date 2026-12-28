#!/bin/bash
# Apre l'app in un telefono Android simulato e controlla pagina, tasto Indietro e lettura delle notifiche.
# Usa solo dati finti. Si aspetta un emulatore acceso e l'APK di prova già compilato.
set -eu
APP=casa.spese.pagamenti
IMMAGINI=${1:-immagini}
mkdir -p "$IMMAGINI"

schermo() {
  adb shell uiautomator dump /sdcard/schermo.xml >/dev/null 2>&1 || true
  adb shell cat /sdcard/schermo.xml 2>/dev/null || true
}

aspetta() {
  for _ in $(seq 40); do
    if schermo | grep -qF "$1"; then echo "Visto: $1"; return 0; fi
    sleep 1
  done
  echo "Mai comparso: $1"
  schermo | grep -oE '(text|content-desc)="[^"]+"' | head -60
  adb logcat -d -t 400 | grep -E 'chromium|AndroidRuntime|casa.spese' | tail -60
  adb exec-out screencap -p > "$IMMAGINI/errore.png"
  return 1
}

database() {
  adb exec-out run-as $APP cat databases/pagamenti.db > /tmp/pagamenti.db
  adb exec-out run-as $APP cat databases/pagamenti.db-wal > /tmp/pagamenti.db-wal 2>/dev/null || true
  sqlite3 /tmp/pagamenti.db "SELECT titolo, testo, stato FROM voci"
}

# Un emulatore lento può mostrare avvisi di altre app sopra la nostra.
adb shell settings put global hide_error_dialogs 1
adb shell dumpsys package com.google.android.webview | grep -m1 versionName || true
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb logcat -c
adb shell am start -W -n $APP/.MainActivity
aspetta "Collega il vostro foglio"
aspetta "Hai già collegato il PC?"
adb exec-out screencap -p > "$IMMAGINI/collega.png"
# Nel registro, per vederla anche senza scaricare gli allegati.
echo "IMMAGINE:$(base64 -w0 "$IMMAGINI/collega.png")"

echo "Lettura delle notifiche: la ricerca annota quelle di altre app con un importo, senza inviarle."
adb shell cmd notification allow_listener $APP/$APP.AscoltaNotifiche
adb shell am force-stop $APP
fino=$(( ($(date +%s) + 600) * 1000 ))
printf '<?xml version="1.0" encoding="utf-8" standalone="yes" ?>\n<map><long name="ricercaFino" value="%s" /></map>\n' "$fino" |
  adb shell "run-as $APP sh -c 'mkdir -p shared_prefs && cat > shared_prefs/impostazioni.xml'"
adb shell am start -W -n $APP/.MainActivity
aspetta "Collega il vostro foglio"
sleep 5
adb shell "cmd notification post -t 'Bar di prova' uno '3,20 € con Visa'"
adb shell "cmd notification post -t 'Messaggio' due 'Ciao senza numeri'"
sleep 5
lette=$(database)
echo "Notifiche annotate: $lette"
echo "$lette" | grep -qF "Bar di prova|3,20 € con Visa|2"
if echo "$lette" | grep -qF "Messaggio"; then echo "Annotata una notifica senza importo"; exit 1; fi

adb shell input keyevent KEYCODE_BACK
sleep 2
if adb shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' | grep -q $APP; then
  echo "Il tasto Indietro non esce dall'app"
  exit 1
fi
if adb logcat -d | grep -E 'FATAL EXCEPTION|chromium.*(Uncaught|Refused)'; then exit 1; fi
echo "Tutto a posto"
