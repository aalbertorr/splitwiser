package casa.spese.pagamenti;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Ricava importo, negozio e carta dal testo di una notifica di Google Wallet. */
final class LettoreNotifica {
    private static final String VALUTA = "(?:€|EUR|\\$|USD|£|GBP|CHF)";
    private static final String NUMERO = "\\d+(?:[.,'\\u00a0\\u202f ]\\d{3})*(?:[.,]\\d{1,2})?";
    private static final Pattern IMPORTO = Pattern.compile(
            VALUTA + "[\\s\\u00a0\\u202f]*" + NUMERO + "(?!\\d)"
                    + "|(?<![\\d.,])" + NUMERO + "[\\s\\u00a0\\u202f]*" + VALUTA,
            Pattern.CASE_INSENSITIVE);
    private static final Pattern CARTA = Pattern.compile(
            "(?:^|\\s)(?:con|with|su|on)\\s+(.+)$", Pattern.CASE_INSENSITIVE);

    static final class Pagamento {
        final String importo;
        final String negozio;
        final String carta;

        Pagamento(String importo, String negozio, String carta) {
            this.importo = importo;
            this.negozio = negozio;
            this.carta = carta;
        }
    }

    private LettoreNotifica() {}

    /** Restituisce null se nella notifica non c'è un importo con la valuta. */
    static Pagamento leggi(String titolo, String testo) {
        titolo = pulisci(titolo);
        testo = pulisci(testo);

        Matcher nelTesto = IMPORTO.matcher(testo);
        if (nelTesto.find()) {
            return new Pagamento(nelTesto.group().trim(), titolo, carta(testo.substring(nelTesto.end())));
        }
        Matcher nelTitolo = IMPORTO.matcher(titolo);
        if (nelTitolo.find()) {
            // Importo nel titolo: il negozio è il resto del titolo oppure, se manca, il testo.
            String resto = pulisci(titolo.substring(0, nelTitolo.start()) + " " + titolo.substring(nelTitolo.end()))
                    .replaceAll("^[\\s\\-–—·:|]+|[\\s\\-–—·:|]+$", "");
            return new Pagamento(nelTitolo.group().trim(), resto.isEmpty() ? testo : resto, carta(testo));
        }
        return null;
    }

    private static String carta(String testo) {
        Matcher trovata = CARTA.matcher(testo);
        return trovata.find() ? trovata.group(1).trim() : "";
    }

    private static String pulisci(String testo) {
        return testo == null ? "" : testo.replaceAll("[\\r\\n\\t]+", " ").trim();
    }
}
