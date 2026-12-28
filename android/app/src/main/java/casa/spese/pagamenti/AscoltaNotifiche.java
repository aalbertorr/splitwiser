package casa.spese.pagamenti;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.UUID;

/**
 * Legge le notifiche di Google Wallet e ignora subito tutte le altre.
 * Solo durante la ricerca avviata dall'utente conserva nel telefono, senza inviarle,
 * anche le notifiche di altre app che contengono un importo.
 */
public class AscoltaNotifiche extends NotificationListenerService {
    static final String WALLET = "com.google.android.apps.walletnfcrel";

    @Override
    public void onListenerConnected() {
        // Recupera i pagamenti arrivati mentre l'ascolto era fermo e ancora visibili nella tendina.
        StatusBarNotification[] presenti = getActiveNotifications();
        if (presenti == null) return;
        for (StatusBarNotification notifica : presenti) {
            if (WALLET.equals(notifica.getPackageName())) registra(notifica);
        }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification notifica) {
        if (WALLET.equals(notifica.getPackageName()) || Archivio.di(this).ricercaAttiva()) registra(notifica);
    }

    private void registra(StatusBarNotification notifica) {
        Notification n = notifica.getNotification();
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        Bundle extra = n.extras;
        String breve = testo(extra.getCharSequence(Notification.EXTRA_TEXT));
        String esteso = testo(extra.getCharSequence(Notification.EXTRA_BIG_TEXT));
        Archivio.Voce v = new Archivio.Voce();
        v.id = UUID.randomUUID().toString();
        v.quando = notifica.getPostTime();
        v.titolo = testo(extra.getCharSequence(Notification.EXTRA_TITLE));
        v.testo = breve.isEmpty() ? esteso : breve;

        LettoreNotifica.Pagamento p = LettoreNotifica.leggi(v.titolo, v.testo);
        if (p == null && !esteso.isEmpty() && !esteso.equals(v.testo)) {
            // A volte l'importo compare solo nella versione estesa della notifica.
            v.testo = esteso;
            p = LettoreNotifica.leggi(v.titolo, v.testo);
        }
        if (v.titolo.isEmpty() && v.testo.isEmpty()) return;

        if (!WALLET.equals(notifica.getPackageName())) {
            if (p == null) return;
            v.titolo = "[" + notifica.getPackageName() + "] " + v.titolo;
            p = null;
        }
        if (p == null) {
            // Conservata solo nel telefono, per capire i formati non riconosciuti.
            v.stato = Archivio.IGNORATO;
        } else {
            v.stato = Archivio.DA_INVIARE;
            v.importo = p.importo;
            v.negozio = p.negozio;
            v.carta = p.carta;
        }
        if (Archivio.di(this).aggiungi(v) && p != null) InviaPagamenti.programma(this);
    }

    private static String testo(CharSequence valore) {
        return valore == null ? "" : valore.toString().trim();
    }
}
