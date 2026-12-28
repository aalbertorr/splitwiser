package casa.spese.pagamenti;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class LettoreNotificaTest {
    private static void controlla(String titolo, String testo, String importo, String negozio, String carta) {
        LettoreNotifica.Pagamento p = LettoreNotifica.leggi(titolo, testo);
        assertEquals(importo, p.importo);
        assertEquals(negozio, p.negozio);
        assertEquals(carta, p.carta);
    }

    @Test
    public void leggeIFormatiPrevisti() {
        controlla("Esselunga", "12,50 € con Visa •••• 1234", "12,50 €", "Esselunga", "Visa •••• 1234");
        controlla("Esselunga", "€12.50 with Visa ••1234", "€12.50", "Esselunga", "Visa ••1234");
        controlla("Mobili Rossi", "1.234,56\u00a0€ con Mastercard", "1.234,56\u00a0€", "Mobili Rossi", "Mastercard");
        controlla("Bar", "EUR 3", "EUR 3", "Bar", "");
        controlla("Bar Roma - 3,20 €", "Pagato con Visa", "3,20 €", "Bar Roma", "Visa");
        controlla("3,20 €", "Bar Roma", "3,20 €", "Bar Roma", "");
        controlla("Negozio 24", "Pagamento di 1200,00 €", "1200,00 €", "Negozio 24", "");
        controlla("Bar", "0,00 € con Visa", "0,00 €", "Bar", "Visa");
    }

    @Test
    public void ignoraLeNotificheSenzaImporto() {
        assertNull(LettoreNotifica.leggi("Carta aggiunta", "Visa •••• 1234 è pronta"));
        assertNull(LettoreNotifica.leggi(null, null));
    }

    @Test
    public void accettaSoloIndirizziDelloScript() {
        assertTrue(Collegamento.indirizzoValido("https://script.google.com/macros/s/AKfy_c-b/exec"));
        assertFalse(Collegamento.indirizzoValido("https://script.google.com/macros/s/AKfy/dev"));
        assertFalse(Collegamento.indirizzoValido("https://script.google.com.esempio.it/macros/s/x/exec"));
        assertFalse(Collegamento.indirizzoValido("http://script.google.com/macros/s/x/exec"));
    }
}
