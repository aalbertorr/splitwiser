package casa.spese.pagamenti;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

/** Invia una richiesta allo script del foglio Google. */
final class Collegamento {
    private static final Pattern INDIRIZZO =
            Pattern.compile("https://script\\.google\\.com/[A-Za-z0-9_./-]+/exec");
    private static final int ATTESA_MS = 40_000;

    private Collegamento() {}

    static boolean indirizzoValido(String indirizzo) {
        return INDIRIZZO.matcher(indirizzo).matches();
    }

    static String invia(String indirizzo, String json) throws IOException {
        HttpURLConnection c = apri(new URL(indirizzo));
        URL risposta;
        try {
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "text/plain;charset=utf-8");
            try (OutputStream uscita = c.getOutputStream()) {
                uscita.write(json.getBytes(StandardCharsets.UTF_8));
            }
            int codice = c.getResponseCode();
            if (codice == 200) return leggi(c.getInputStream());
            String destinazione = c.getHeaderField("Location");
            if ((codice != 302 && codice != 303) || destinazione == null) {
                throw new IOException("Risposta inattesa da Google (" + codice + ")");
            }
            risposta = new URL(c.getURL(), destinazione);
        } finally {
            c.disconnect();
        }

        // Google fa ritirare la risposta da un secondo indirizzo; la chiave non viene rimandata.
        HttpURLConnection r = apri(risposta);
        try {
            if (r.getResponseCode() != 200) {
                throw new IOException("Risposta inattesa da Google (" + r.getResponseCode() + ")");
            }
            return leggi(r.getInputStream());
        } finally {
            r.disconnect();
        }
    }

    private static HttpURLConnection apri(URL indirizzo) throws IOException {
        HttpURLConnection c = (HttpURLConnection) indirizzo.openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(ATTESA_MS);
        c.setReadTimeout(ATTESA_MS);
        return c;
    }

    private static String leggi(InputStream ingresso) throws IOException {
        try (InputStream in = ingresso; ByteArrayOutputStream tutto = new ByteArrayOutputStream()) {
            byte[] pezzo = new byte[8192];
            for (int n; (n = in.read(pezzo)) > 0; ) tutto.write(pezzo, 0, n);
            return new String(tutto.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
