package casa.spese.pagamenti;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.IOException;
import java.util.Map;

/** Mostra l'app web (cartella web/ del repository), contenuta per intero nell'APK. */
public class MainActivity extends Activity {
    /** Dominio riservato da Google a questo uso: non esiste in rete, i file arrivano dall'APK. */
    private static final String DOMINIO = "appassets.androidplatform.net";
    private static final String PAGINA = "https://" + DOMINIO + "/";
    private static final String NUOVA = "casa.spese.pagamenti.NUOVA";
    /** Prima versione del motore web che conosce tutto ciò che usa la pagina (light-dark nei colori). */
    private static final int MOTORE_MINIMO = 123;

    private static final Map<String, String> TIPI = Map.of(
            "html", "text/html", "js", "text/javascript", "css", "text/css", "png", "image/png",
            "woff2", "font/woff2", "webmanifest", "application/manifest+json", "txt", "text/plain");

    private WebView web;

    @Override
    protected void onCreate(Bundle stato) {
        super.onCreate(stato);
        LinearLayout tutto = new LinearLayout(this);
        tutto.setOrientation(LinearLayout.VERTICAL);
        View sopra = fascia(tutto, R.color.testata);
        View centro = motoreAdatto() ? creaPagina() : avviso();
        tutto.addView(centro, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        View sotto = fascia(tutto, R.color.pannello);

        // Da Android 15 l'app occupa tutto lo schermo: le fasce tengono la pagina fuori da barre e tastiera.
        tutto.setOnApplyWindowInsetsListener((v, bordi) -> {
            int sinistra;
            int alto;
            int destra;
            int basso;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets b = bordi.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                sinistra = b.left;
                alto = b.top;
                destra = b.right;
                basso = b.bottom;
            } else {
                sinistra = bordi.getSystemWindowInsetLeft();
                alto = bordi.getSystemWindowInsetTop();
                destra = bordi.getSystemWindowInsetRight();
                basso = bordi.getSystemWindowInsetBottom();
            }
            v.setPadding(sinistra, 0, destra, 0);
            altezza(sopra, alto);
            altezza(sotto, basso);
            return bordi.consumeSystemWindowInsets();
        });
        setContentView(tutto);
        // Se Android ricrea la schermata, la scorciatoia è già stata usata.
        boolean nuova = stato == null && NUOVA.equals(getIntent().getAction());
        if (web != null) web.loadUrl(nuova ? PAGINA + "#nuova" : PAGINA);
    }

    // La pagina è solo quella dell'APK e la sua Content-Security-Policy vieta script e cornici di altri.
    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    private WebView creaPagina() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.pannello));
        WebSettings opzioni = web.getSettings();
        opzioni.setJavaScriptEnabled(true);
        opzioni.setDomStorageEnabled(true);
        opzioni.setAllowFileAccess(false);
        opzioni.setAllowContentAccess(false);
        web.addJavascriptInterface(new Ponte(this), "SplitwiserAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest richiesta) {
                return DOMINIO.equals(richiesta.getUrl().getHost()) ? file(richiesta.getUrl()) : null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest richiesta) {
                return !DOMINIO.equals(richiesta.getUrl().getHost());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail dettaglio) {
                recreate();
                return true;
            }
        });
        return web;
    }

    private WebResourceResponse file(Uri indirizzo) {
        String percorso = indirizzo.getPath();
        String nome = percorso == null || percorso.length() < 2 ? "index.html" : percorso.substring(1);
        String tipo = TIPI.get(nome.substring(nome.lastIndexOf('.') + 1));
        try {
            return new WebResourceResponse(tipo, "utf-8", getAssets().open(nome));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(), null);
        }
    }

    private static boolean motoreAdatto() {
        PackageInfo motore = WebView.getCurrentWebViewPackage();
        if (motore == null) return false;
        try {
            return Integer.parseInt(motore.versionName.split("\\.")[0]) >= MOTORE_MINIMO;
        } catch (NumberFormatException e) {
            return true;
        }
    }

    private View avviso() {
        TextView testo = new TextView(this);
        int margine = Math.round(24 * getResources().getDisplayMetrics().density);
        testo.setPadding(margine, margine, margine, margine);
        testo.setTextSize(18);
        testo.setText("Splitwiser ha bisogno di un componente di Android più recente.\n\n"
                + "Apri il Play Store, cerca \"Android System WebView\" e aggiornalo. Aggiorna anche Chrome."
                + " Poi chiudi e riapri Splitwiser.");
        return testo;
    }

    private View fascia(LinearLayout dove, int colore) {
        View fascia = new View(this);
        fascia.setBackgroundColor(getColor(colore));
        dove.addView(fascia, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0));
        return fascia;
    }

    private static void altezza(View fascia, int valore) {
        if (fascia.getLayoutParams().height == valore) return;
        fascia.getLayoutParams().height = valore;
        fascia.requestLayout();
    }

    @Override
    protected void onNewIntent(Intent richiesta) {
        super.onNewIntent(richiesta);
        if (web != null && NUOVA.equals(richiesta.getAction())) web.evaluateJavascript("location.hash = 'nuova'", null);
    }

    /** "Indietro" chiude prima la scheda aperta, poi torna a Casa, infine esce. */
    @Override
    public void onBackPressed() {
        if (web == null) {
            finish();
            return;
        }
        web.evaluateJavascript("window.tornaIndietro ? tornaIndietro() : false", fatto -> {
            if (!"true".equals(fatto)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
