package casa.spese.pagamenti;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import java.util.ArrayList;
import java.util.List;

/** Impostazioni e notifiche lette, conservate solo nel telefono. */
final class Archivio extends SQLiteOpenHelper {
    static final int DA_INVIARE = 0;
    static final int INVIATO = 1;
    static final int IGNORATO = 2;

    private static final long STESSA_NOTIFICA_MS = 60_000;
    private static final int RIGHE_CONSERVATE = 200;
    private static Archivio unico;

    static final class Voce {
        String id;
        long quando;
        String titolo;
        String testo;
        String importo;
        String negozio;
        String carta;
        int stato;
    }

    private final SharedPreferences impostazioni;

    static synchronized Archivio di(Context contesto) {
        if (unico == null) unico = new Archivio(contesto.getApplicationContext());
        return unico;
    }

    private Archivio(Context contesto) {
        super(contesto, "pagamenti.db", null, 1);
        impostazioni = contesto.getSharedPreferences("impostazioni", Context.MODE_PRIVATE);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE voci (id TEXT PRIMARY KEY, quando INTEGER NOT NULL, titolo TEXT NOT NULL,"
                + " testo TEXT NOT NULL, importo TEXT, negozio TEXT, carta TEXT, stato INTEGER NOT NULL)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int vecchia, int nuova) {}

    String indirizzo() {
        return impostazioni.getString("indirizzo", "");
    }

    String chiave() {
        return impostazioni.getString("chiave", "");
    }

    void salvaCollegamento(String indirizzo, String chiave) {
        impostazioni.edit().putString("indirizzo", indirizzo).putString("chiave", chiave).apply();
    }

    /** Vero mentre è attiva la ricerca del pagamento nelle notifiche di tutte le app. */
    boolean ricercaAttiva() {
        return System.currentTimeMillis() < impostazioni.getLong("ricercaFino", 0);
    }

    void avviaRicerca(long durataMs) {
        impostazioni.edit().putLong("ricercaFino", System.currentTimeMillis() + durataMs).apply();
    }

    String ultimoErrore() {
        return impostazioni.getString("errore", "");
    }

    void segnaErrore(String errore) {
        impostazioni.edit().putString("errore", errore).apply();
    }

    /** Restituisce false se la stessa notifica è già stata letta da poco. */
    synchronized boolean aggiungi(Voce v) {
        SQLiteDatabase db = getWritableDatabase();
        try (Cursor c = db.rawQuery(
                "SELECT 1 FROM voci WHERE titolo = ? AND testo = ? AND ABS(quando - CAST(? AS INTEGER)) < "
                        + STESSA_NOTIFICA_MS,
                new String[] {v.titolo, v.testo, String.valueOf(v.quando)})) {
            if (c.moveToFirst()) return false;
        }
        ContentValues valori = new ContentValues();
        valori.put("id", v.id);
        valori.put("quando", v.quando);
        valori.put("titolo", v.titolo);
        valori.put("testo", v.testo);
        valori.put("importo", v.importo);
        valori.put("negozio", v.negozio);
        valori.put("carta", v.carta);
        valori.put("stato", v.stato);
        db.insertOrThrow("voci", null, valori);
        // Le voci ancora da inviare non si cancellano mai.
        db.execSQL("DELETE FROM voci WHERE stato <> " + DA_INVIARE
                + " AND id NOT IN (SELECT id FROM voci ORDER BY quando DESC LIMIT " + RIGHE_CONSERVATE + ")");
        return true;
    }

    synchronized void segnaInviato(String id) {
        ContentValues valori = new ContentValues();
        valori.put("stato", INVIATO);
        getWritableDatabase().update("voci", valori, "id = ?", new String[] {id});
    }

    List<Voce> daInviare() {
        return leggi("SELECT * FROM voci WHERE stato = " + DA_INVIARE + " ORDER BY quando");
    }

    List<Voce> recenti() {
        return leggi("SELECT * FROM voci ORDER BY quando DESC LIMIT 20");
    }

    private synchronized List<Voce> leggi(String domanda) {
        List<Voce> voci = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery(domanda, null)) {
            while (c.moveToNext()) {
                Voce v = new Voce();
                v.id = c.getString(0);
                v.quando = c.getLong(1);
                v.titolo = c.getString(2);
                v.testo = c.getString(3);
                v.importo = c.getString(4);
                v.negozio = c.getString(5);
                v.carta = c.getString(6);
                v.stato = c.getInt(7);
                voci.add(v);
            }
        }
        return voci;
    }
}
