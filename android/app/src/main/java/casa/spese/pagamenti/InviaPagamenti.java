package casa.spese.pagamenti;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Invia al foglio i pagamenti in attesa, appena c'è rete, e riprova se qualcosa va storto. */
public class InviaPagamenti extends JobService {
    private static final int LAVORO = 1;

    static void programma(Context contesto) {
        contesto.getSystemService(JobScheduler.class).schedule(
                new JobInfo.Builder(LAVORO, new ComponentName(contesto, InviaPagamenti.class))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                        .setBackoffCriteria(60_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                        .setPersisted(true)
                        .build());
    }

    @Override
    public boolean onStartJob(JobParameters parametri) {
        new Thread(() -> jobFinished(parametri, !inviaTutti(this))).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters parametri) {
        return true;
    }

    /** Restituisce true se non resta nulla da riprovare. Ogni id è unico, quindi rinviare è sicuro. */
    static synchronized boolean inviaTutti(Context contesto) {
        Archivio archivio = Archivio.di(contesto);
        if (archivio.indirizzo().isEmpty()) return true;
        try {
            for (Archivio.Voce v : archivio.daInviare()) {
                JSONObject r = new JSONObject()
                        .put("azione", "pagamento")
                        .put("id", v.id)
                        .put("importo", v.importo)
                        .put("negozio", v.negozio)
                        .put("carta", v.carta)
                        .put("data", new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date(v.quando)))
                        .put("origine", "Google Wallet")
                        .put("testo", v.titolo + " | " + v.testo);
                chiedi(archivio.indirizzo(), archivio.chiave(), r);
                archivio.segnaInviato(v.id);
            }
            archivio.segnaErrore("");
            return true;
        } catch (IOException | JSONException e) {
            archivio.segnaErrore(messaggio(e));
            return false;
        }
    }

    static JSONObject chiedi(String indirizzo, String chiave, JSONObject richiesta)
            throws IOException, JSONException {
        JSONObject risposta;
        String testo = Collegamento.invia(indirizzo, richiesta.put("chiave", chiave).toString());
        try {
            risposta = new JSONObject(testo);
        } catch (JSONException e) {
            throw new IOException("Il foglio non ha risposto come previsto: controlla l'indirizzo e l'accesso \"Chiunque\"");
        }
        if (!risposta.optBoolean("ok")) throw new IOException(risposta.optString("errore", "Richiesta non riuscita"));
        return risposta;
    }

    static String messaggio(Exception e) {
        if (e instanceof java.net.UnknownHostException) return "Nessuna connessione a internet";
        return e.getMessage() == null ? "Errore di collegamento" : e.getMessage();
    }
}
