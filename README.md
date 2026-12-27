# Vigilanza, studio di Francesca

Web app installabile per preparare il concorso da Funzionario di Vigilanza a Caltagirone: 1.720 quesiti, prove a tempo e ripasso degli errori. Nessuna dipendenza e nessuna compilazione: sono file statici.

    npm start            # apre un server su http://localhost:8080
    npm test             # verifica punteggi, composizione delle prove e filtri
    npm run file-unico   # crea dist/Vigilanza_Francesca.html, da aprire con doppio clic

## Come si studia

| Modalità | Cosa fa |
| --- | --- |
| Trainer | Soluzione subito dopo ogni risposta |
| Questionario | Correzione solo alla consegna |
| Prova scritta | 60 quesiti in 60 minuti: 45 materie, 5 situazionali, 5 inglese, 5 informatica. +0,60, −0,15, 0 omessa. Soglia 21/30 |
| Preselettiva | 40 quesiti in 60 minuti. +0,75, −0,375, 0 omessa. Soglia 21/30 |
| Elenco | Tutte le domande con la risposta, ricerca e stampa |

Inglese e informatica sono riportati a parte e non entrano nei 30 punti. La separazione tra Trainer e Questionario, il numero di domande in un tocco e l’ordine casuale o originale riprendono il modo di lavorare di Mininterno.net; grafica e testi sono originali.

La scala in apertura è quella di Santa Maria del Monte: 142 gradini, che si colorano in proporzione ai quesiti la cui ultima risposta è giusta.

## Dove si cambia

| Cosa | File |
| --- | --- |
| Colori | `css/theme.css` |
| Quesiti (uno per riga) | `data/quesiti.json` |
| Inventario delle fonti | `data/fonti.json` |
| Punteggi e composizione delle prove | `js/logic.js` |
| Schermate | `js/app.js` |

Dopo ogni pubblicazione aumenta il numero in `CACHE` dentro `sw.js`.

## Limiti

- I progressi restano nel browser di chi usa l’app: si spostano con Esporta e Importa.
- Non è la banca dati del concorso di Caltagirone. 1.635 quesiti vengono da fonti ufficiali storiche, 85 sono adattati o di esercitazione; 1.410 sono di profili affini (Agente o Istruttore). Le chiavi sono quelle pubblicate dagli enti: verificare la normativa vigente.
- Situazionali (6), inglese (7) e informatica (8) sono pochi: nelle simulazioni si ripetono.

I quesiti da InPA sono riusati con attribuzione secondo le [note legali del portale](https://www.inpa.gov.it/note-legali-app/). Font: Titillium Web, licenza OFL (`fonts/`).
