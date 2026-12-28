# Splitwiser

App per le spese di famiglia, con i dati in un foglio Google privato e nessun server dedicato.

- `android/`: app Android. Contiene l'app web di `web/` e, se si dà l'accesso, legge le notifiche dei pagamenti di Google Wallet e le invia al foglio come pagamenti da confermare.
- `web/`: app per Android, iPhone e PC, pubblicata su GitHub Pages. Funziona anche senza rete e si sincronizza con il foglio.
- `foglio-google/`: script da incollare nel foglio (Estensioni > Apps Script). Crea lui le chiavi, che restano fuori da questo repository.
- `prove-web/`: prove dell'app web contro lo script vero, con Google simulato. Si lanciano con `npm install` e `npm test`.

Il repository è pubblico: indirizzo dello script, chiavi del foglio, spese e firma dell'app non vanno mai scritti qui.
L'indirizzo e la chiave si inseriscono nell'app sul telefono; la firma la crea il proprietario sul suo PC con `android/crea-firma.ps1` e sta nei segreti `FIRMA` e `FIRMA_PASSWORD` del repository.
