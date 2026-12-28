package casa.spese.pagamenti;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.PersistableBundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Le funzioni del telefono che la pagina (web/app.js) può usare, con il nome SplitwiserAndroid. */
final class Ponte {
    private static final long RICERCA_MS = 10 * 60_000L;
    private static final String AGGIORNAMENTO =
            "https://github.com/aalbertorr/splitwiser/releases/latest/download/splitwiser.apk";

    private final Activity schermata;
    private final Archivio archivio;

    Ponte(Activity schermata) {
        this.schermata = schermata;
        archivio = Archivio.di(schermata);
    }

    /** Indirizzo e chiave si inseriscono nella pagina: qui servono per inviare i pagamenti anche ad app chiusa. */
    @JavascriptInterface
    public void collegamento(String indirizzo, String chiave) {
        if (!indirizzo.isEmpty() && !Collegamento.indirizzoValido(indirizzo)) return;
        if (indirizzo.equals(archivio.indirizzo()) && chiave.equals(archivio.chiave())) return;
        archivio.salvaCollegamento(indirizzo, chiave);
        archivio.segnaErrore("");
        if (!indirizzo.isEmpty()) InviaPagamenti.programma(schermata);
    }

    @JavascriptInterface
    public String pagamenti() throws JSONException {
        JSONArray voci = new JSONArray();
        for (Archivio.Voce v : archivio.recenti()) {
            voci.put(new JSONObject()
                    .put("quando", v.quando)
                    .put("titolo", v.titolo)
                    .put("testo", v.testo)
                    .put("importo", v.importo)
                    .put("negozio", v.negozio)
                    .put("stato", v.stato == Archivio.INVIATO ? "inviato"
                            : v.stato == Archivio.DA_INVIARE ? "da inviare" : "non inviata"));
        }
        return new JSONObject()
                .put("accesso", accessoAttivo())
                .put("ricerca", archivio.ricercaAttiva())
                .put("errore", archivio.ultimoErrore())
                .put("versione", versione())
                .put("voci", voci)
                .toString();
    }

    @JavascriptInterface
    public void apriAccesso() {
        apri(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
    }

    @JavascriptInterface
    public void apriInformazioni() {
        apri(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", schermata.getPackageName(), null)));
    }

    @JavascriptInterface
    public void aggiorna() {
        apri(new Intent(Intent.ACTION_VIEW, Uri.parse(AGGIORNAMENTO)));
    }

    @JavascriptInterface
    public void cerca() {
        archivio.avviaRicerca(RICERCA_MS);
    }

    /** Il collegamento contiene la chiave: Android non ne mostra l'anteprima. */
    @JavascriptInterface
    public void copia(String testo) {
        ClipData dati = ClipData.newPlainText("Splitwiser", testo);
        PersistableBundle extra = new PersistableBundle();
        extra.putBoolean("android.content.extra.IS_SENSITIVE", true);
        ClipDescription descrizione = dati.getDescription();
        descrizione.setExtras(extra);
        schermata.getSystemService(ClipboardManager.class).setPrimaryClip(dati);
    }

    private void apri(Intent richiesta) {
        schermata.runOnUiThread(() -> schermata.startActivity(richiesta));
    }

    private String versione() {
        try {
            return schermata.getPackageManager().getPackageInfo(schermata.getPackageName(), 0).versionName;
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            throw new IllegalStateException(e);
        }
    }

    private boolean accessoAttivo() {
        String attivi = Settings.Secure.getString(schermata.getContentResolver(), "enabled_notification_listeners");
        if (attivi == null) return false;
        ComponentName mio = new ComponentName(schermata, AscoltaNotifiche.class);
        for (String nome : attivi.split(":")) {
            if (mio.equals(ComponentName.unflattenFromString(nome))) return true;
        }
        return false;
    }
}
