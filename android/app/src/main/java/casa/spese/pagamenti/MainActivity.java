package casa.spese.pagamenti;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.text.method.PasswordTransformationMethod;
import android.view.View;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.text.DateFormat;
import java.util.Date;

/** Schermata unica: collegamento al foglio, accesso alle notifiche, ultime notifiche lette. */
public class MainActivity extends Activity {
    private static final int MINUTI_RICERCA = 10;

    private LinearLayout pagina;
    private EditText indirizzo;
    private EditText chiave;
    private TextView esito;
    private TextView accesso;
    private TextView ricerca;
    private TextView elenco;

    @Override
    protected void onCreate(Bundle stato) {
        super.onCreate(stato);
        pagina = new LinearLayout(this);
        pagina.setOrientation(LinearLayout.VERTICAL);
        int margine = dp(20);
        pagina.setPadding(margine, margine, margine, margine);

        titolo("1. Collega il foglio");
        indirizzo = campo("Indirizzo che finisce con /exec",
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        chiave = campo("La tua chiave segreta",
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        indirizzo.setText(Archivio.di(this).indirizzo());
        chiave.setText(Archivio.di(this).chiave());
        CheckBox mostra = new CheckBox(this);
        mostra.setText("Mostra la chiave");
        mostra.setOnCheckedChangeListener((v, visibile) ->
                chiave.setTransformationMethod(visibile ? null : PasswordTransformationMethod.getInstance()));
        pagina.addView(mostra);
        pulsante("Salva e prova", v -> salvaEProva());
        esito = testo("");

        titolo("2. Permetti di leggere le notifiche");
        accesso = testo("");
        pulsante("Apri accesso alle notifiche",
                v -> startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
        testo("Se Android dice che l'impostazione è limitata: apri le informazioni dell'app, tocca i tre puntini"
                + " in alto e scegli \"Consenti impostazioni con limitazioni\", poi torna qui.");
        pulsante("Informazioni dell'app", v -> startActivity(new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))));

        titolo("3. Ultime notifiche di Google Wallet");
        pulsante("Aggiorna e invia", v -> inviaOra());
        elenco = testo("");
        elenco.setTextIsSelectable(true);

        titolo("Un pagamento non compare?");
        testo("Premi il pulsante e paga entro " + MINUTI_RICERCA + " minuti. In quel tempo l'app annota qui sopra anche"
                + " le notifiche di altre app che contengono un importo. Restano nel telefono: non vengono inviate.");
        pulsante("Cerca in tutte le app per " + MINUTI_RICERCA + " minuti", v -> {
            Archivio.di(this).avviaRicerca(MINUTI_RICERCA * 60_000L);
            aggiorna();
        });
        ricerca = testo("");

        ScrollView scorri = new ScrollView(this);
        scorri.addView(pagina);
        scorri.setOnApplyWindowInsetsListener((v, bordi) -> {
            v.setPadding(bordi.getSystemWindowInsetLeft(), bordi.getSystemWindowInsetTop(),
                    bordi.getSystemWindowInsetRight(), bordi.getSystemWindowInsetBottom());
            return bordi;
        });
        setContentView(scorri);
    }

    @Override
    protected void onResume() {
        super.onResume();
        aggiorna();
    }

    private void salvaEProva() {
        String i = indirizzo.getText().toString().trim();
        String c = chiave.getText().toString().trim();
        if (!Collegamento.indirizzoValido(i)) {
            esito.setText("L'indirizzo deve iniziare con https://script.google.com/ e finire con /exec");
            return;
        }
        if (c.isEmpty()) {
            esito.setText("Inserisci la chiave segreta");
            return;
        }
        esito.setText("Provo il collegamento…");
        new Thread(() -> {
            String messaggio;
            try {
                JSONObject r = InviaPagamenti.chiedi(i, c, new JSONObject().put("azione", "prova"));
                Archivio.di(this).salvaCollegamento(i, c);
                InviaPagamenti.programma(this);
                messaggio = "Collegamento riuscito. Ciao " + r.optString("nome") + "!";
            } catch (Exception e) {
                messaggio = "Non salvato. " + InviaPagamenti.messaggio(e);
            }
            String finale = messaggio;
            runOnUiThread(() -> esito.setText(finale));
        }).start();
    }

    private void inviaOra() {
        elenco.setText("Invio in corso…");
        new Thread(() -> {
            InviaPagamenti.inviaTutti(this);
            runOnUiThread(this::aggiorna);
        }).start();
    }

    private void aggiorna() {
        accesso.setText(accessoAttivo() ? "✓ Accesso alle notifiche attivo" : "Accesso alle notifiche non ancora attivo");

        ricerca.setText(Archivio.di(this).ricercaAttiva() ? "Ricerca attiva" : "");

        StringBuilder righe = new StringBuilder();
        String errore = Archivio.di(this).ultimoErrore();
        if (!errore.isEmpty()) righe.append("Ultimo invio non riuscito: ").append(errore).append("\n\n");
        DateFormat formato = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT);
        for (Archivio.Voce v : Archivio.di(this).recenti()) {
            righe.append(formato.format(new Date(v.quando))).append(" · ").append(stato(v.stato)).append('\n')
                    .append(v.titolo).append('\n').append(v.testo).append('\n');
            if (v.importo != null) {
                righe.append("→ importo: ").append(v.importo).append(", negozio: ").append(v.negozio)
                        .append(v.carta.isEmpty() ? "" : ", carta: " + v.carta).append('\n');
            }
            righe.append('\n');
        }
        elenco.setText(righe.length() == 0 ? "Nessuna notifica letta finora." : righe.toString().trim());
    }

    private static String stato(int stato) {
        if (stato == Archivio.INVIATO) return "inviato al foglio";
        if (stato == Archivio.DA_INVIARE) return "in attesa di invio";
        return "non inviata";
    }

    private boolean accessoAttivo() {
        String attivi = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        if (attivi == null) return false;
        ComponentName mio = new ComponentName(this, AscoltaNotifiche.class);
        for (String nome : attivi.split(":")) {
            if (mio.equals(ComponentName.unflattenFromString(nome))) return true;
        }
        return false;
    }

    private void titolo(String valore) {
        TextView t = testo(valore);
        t.setTextSize(20);
        t.setPadding(0, dp(20), 0, dp(8));
    }

    private TextView testo(String valore) {
        TextView t = new TextView(this);
        t.setText(valore);
        t.setTextSize(15);
        t.setPadding(0, dp(4), 0, dp(4));
        pagina.addView(t);
        return t;
    }

    private EditText campo(String suggerimento, int tipo) {
        EditText e = new EditText(this);
        e.setHint(suggerimento);
        e.setInputType(tipo);
        e.setSingleLine(true);
        pagina.addView(e);
        return e;
    }

    private void pulsante(String valore, View.OnClickListener azione) {
        Button b = new Button(this);
        b.setText(valore);
        b.setAllCaps(false);
        b.setOnClickListener(azione);
        pagina.addView(b);
    }

    private int dp(int valore) {
        return Math.round(valore * getResources().getDisplayMetrics().density);
    }
}
