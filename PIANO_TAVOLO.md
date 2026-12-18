# Tavolo — piano di lavoro

*VTT autonomo per D&D 5.5 (2024) in presenza: TV + telefoni + DM. Avviato il 18/12/2026.*

## Stato

- **Fase 0 (decisioni): conclusa il 18/12/2026.**
- **Fase 1 (porting del Tavolo VTT): conclusa il 18/12/2026** — da provare al tavolo (vedi sotto).
- Riferimento congelato: `D:\GDRIVE\H\APP OWLBEAR RODEO\obr-tavolo\` = GitHub `mjf76/obr-tavolo` @ `0a25f53` (verificato: identico a parte fine riga CRLF e `public/icon.svg`; manca solo `.github/`).
- Il VTT attuale resta online su `mjf76.github.io/obr-tavolo/vtt/` come **piano B** al tavolo finché Tavolo non lo sostituisce.

## Decisioni (Fase 0)

| # | Tema | Decisione |
|---|---|---|
| 1 | Cartella | Codice in `D:\DEV\tavolo` (fuori da Google Drive). In GDRIVE restano dati (`dati/`) e pacchetti `.tavolo.zip`. |
| 2 | Repository | Nuovo repo **`mjf76/tavolo`**, pubblicato su `mjf76.github.io/tavolo/` (GitHub Pages via Actions). `obr-tavolo` resta intatto. |
| 3 | Stack | **Vite + TypeScript + React**. Mappa, fog e luci su **Canvas** puro (prestazioni su Fire TV/Silk); React per pannelli e schede. PeerJS e JSZip come dipendenze npm nel bundle (niente CDN, così funziona anche in LAN offline). Test con `node --experimental-strip-types`. |
| 4 | Regole | **SRD 5.2.1 EN + ITA nel repo** in JSON (CC-BY-4.0, attribuzione visibile nell'app), una voce per id con testo `en`/`it`. Contenuti fuori SRD (bestiario MM2024 ITA, manuali) in **pacchetti regole** JSON separati, caricati dal DM (IndexedDB o dentro il `.tavolo.zip`), **mai nel repo**. Gerarchia: manuale > SRD > glossario/CSV. |
| 5 | Rete | **Protocollo v1 e prefisso PeerJS identici** al vecchio VTT: i due si parlano (DM nuovo con client vecchi e viceversa). Cambiarli solo con un motivo e una versione del protocollo. |

## Vincoli fissi (dal prompt di avvio)

1. Regole analogiche: dadi, PF e iniziativa possono restare a mano; dadi fisici inseribili a mano, virtuali opzionali. Il database serve a consultare.
2. Contenuti non SRD solo per uso privato, in file separati.
3. Rete: PeerJS via internet come oggi, dietro un **livello di trasporto astratto** (poi server locale LAN).
4. I `.tavolo.zip` esistenti (es. DL0 Saltmarsh) devono aprirsi; se il formato cambia, convertitore.
5. Hardware: DM su Android, Tavolo su Fire TV (Silk) o PC, giocatori da telefono con un unico link.
6. File: niente modifiche/cancellazioni a file esistenti senza conferma; `obr-tavolo/` congelato; in GDRIVE si sposta in `D:\GDRIVE\_CESTINO` invece di cancellare.
7. Per ogni funzione si dichiara se è provata **dal vivo** o solo in test/simulazione.

## Architettura (Fase 1: core, pack, net, session, render, audio, app)

```
src/
  net/        Transport (interfaccia) → PeerTransport (PeerJS), poi LanTransport (WebSocket)
  state/      stato di sessione condiviso, messaggi tipizzati, sincronizzazione DM → client
  pack/       lettura/scrittura .tavolo.zip (formato v1 del VTT attuale) + convertitore
  geometry/   muri, porte, visione, import UVTT/DD2VTT (da obr-tavolo/src/shared, senza SDK OBR)
  render/     Canvas: mappa, griglia quadrata/esagonale, token, fog, luci
  sheet/      modulo scheda 5.5 (da obr-tavolo/src/sheet)
  rules/      database regole EN/ITA + ricerca
  views/      Preparazione (PC), DM (telefono), Tavolo (TV), Giocatore (telefono)
public/regole/srd/   JSON SRD 5.2.1 EN/ITA
tests/              unit + harness multi-client locale
```

## Fasi

| # | Fase | Esito provabile al tavolo | Stato |
|---|---|---|---|
| 0 | Decisioni | — | ✅ 18/12/2026 |
| 1 | Porting di Tavolo VTT in struttura modulare, con test | DL0 Saltmarsh si gioca come oggi | ✅ 18/12/2026 (test + harness; manca la prova al tavolo) |
| 2 | Geometria unificata (muri, porte, visione, UVTT/DD2VTT), luci e buio | le 9 mappe DL1 in `dati/mappe/DL1/` | da fare |
| 3 | Telefono giocatore a schede: Personaggio / Inventario / Mappa / Dadi | le 5 schede in `dati/pg/` | da fare |
| 4 | Database regole EN/ITA, ricerca istantanea, link da scheda e stat block | consultazione al tavolo | da fare |
| 5 | DM: stat block dal bestiario ITA, PF mostri, mostra/nascondi, anteprima TV | DM solo da telefono | da fare |
| 6 | Stanze concatenate, handout, atmosfere | — | da fare |
| 7 | (Opzionale) server locale LAN sul mini PC | gioco offline | da fare |

Prova di riferimento finale: pacchetto completo per la prima parte di **DL1 Dragons of Despair**.

## Verifiche

Legenda: **T** = test automatico (`npm test`), **H** = harness in memoria (1 DM + TV + 2 giocatori, Node), **B** = prova nel browser integrato su questo PC con più schede (PeerJS vero via internet, DM + Tavolo + giocatore nuovo + giocatore col **vecchio VTT**), **V** = dal vivo al tavolo (TV/Fire Stick, telefoni veri).

| Funzione | T | H | B | V |
|---|---|---|---|---|
| Apertura pacchetti DL0 e DL1, integrità, riscrittura identica | ✔ | | ✔ | ✘ |
| Griglia quadrata ed esagonale, aggancio, distanza, calibrazione 2 clic (calcolo) | ✔ | | ✔ (esagoni DL1) | ✘ |
| Lettura griglia dal nome file; dall'immagine (autocorrelazione) | nome ✔ | | ✘ | ✘ |
| Muri/porte: blocco movimento, linea di vista | ✔ | ✔ | ✔ ("C'è un muro") | ✘ |
| Import .dd2vtt (test-cripta: 30×20, 39 muri, 4 porte, 3 luci) | ✔ | | ✔ (in Preparazione, con light automatica) | ✘ |
| DM → client: campagna, mappa, immagine full/light, video e audio solo alla TV | | ✔ | ✔ | ✘ |
| Mappa solo DM / solo TV | | ✔ | ✘ | ✘ |
| Sito pubblicato (mjf76.github.io/tavolo): DM da file, Tavolo e giocatore via PeerJS, video della mappa sulla TV | | | ✔ (pacchetto ridotto da 4 MB) | ✘ |
| Movimento PG dal telefono (nuovo e vecchio VTT), respinto se attraversa muri o se non è il proprio | | ✔ | ✔ | ✘ |
| Porte aperte/chiuse dal DM (tocco sulla mappa) | | ✔ | ✔ | ✘ |
| Nebbia, zone esplorate, buio, torce | | | ✔ (identica tra nuovo e vecchio) | ✘ |
| Token nascosti / rivela tutti / segni / torcia / duplica | | ✔ | ✔ (tranne duplica) | ✘ |
| Versioni della mappa (giorno/notte) | | ✔ | ✔ | ✘ |
| Atmosfere ed effetti sonori al Tavolo | | ✔ | ✔ dati (audio in riproduzione); ascolto ✘ | ✘ |
| Griglia per schermo; giocatore che arriva tardi | | ✔ | giocatore in ritardo ✔ | ✘ |
| Ricollegamento automatico (DM ricaricato, cambio pacchetto) | | | ✔ | ✘ |
| Zone esplorate conservate dopo la ricarica del DM | | | ✔ (sito pubblicato) | ✘ |
| Preparazione: apertura, modifica nomi, Posiziona i PG | | | ✔ | ✘ |
| Preparazione: calibrazione con 2 clic (99,7 px contro 100 reali) | | | ✔ | ✘ |
| Preparazione: pacchetto ricostruito e riletto con la mappa nuova (muri, porte, luci, immagini) | | | ✔ (in memoria) | ✘ |
| Preparazione: finestra di Salva/Salva come su disco; caricare video/audio | | | ✘ | ✘ |
| Fire TV Silk (prestazioni, video, telecomando) | | | | ✘ |

## Differenze volute dal vecchio VTT (Fase 1)

- **Ricollegamento più tenace dei client**: se il DM non c'è ancora o ricarica la pagina, TV e telefoni riprovano da soli ogni pochi secondi (prima la TV restava su "Nessun DM con il codice…" finché non si ricaricava). Trovato nella prova B.
- Il DM ricarica il pacchetto da file (come prima); solo in sviluppo può aprirlo da URL (`?dm=/__pack/dl0`).
- Il campo `ver` (versione attiva in sessione) non viene scritto nel pacchetto salvato.
- In Preparazione il numero "Caselle tra i 2 clic" resta quello scritto anche dopo una calibrazione (prima tornava a 5 perché il pannello si ricrea).

## Limiti noti / da fare

- Pubblicato il 18/12/2026: repo `mjf76/tavolo`, sito `https://mjf76.github.io/tavolo/` (Pages da GitHub Actions a ogni push su main).
- Pacchetti di prova (sola lettura, mai modificati):
  - **DL0**: `D:\GDRIVE\H\DND -Campagna Dragonlance\4_CAMPAGNA\DL0_Saltmarsh\TAVOLO_VTT\DL0_Saltmarsh.tavolo.zip` (85 MB, formato v1: 5 PG, 15 mappe di cui 1 con fog e 8 animate, 20 voci di libreria) + `tavolo_config.json`.
  - **DL1**: `...\4_CAMPAGNA\DL1\TAVOLO_VTT\DL1_Sessione_01_v3.tavolo.zip` (140 MB, v1 con 4 atmosfere, 6 mappe con versioni, griglia esagonale, video e audio per mappa).
  - Struttura v1: `campagna.json` + `mappe/<id>/{full,light,video,audio}`, `mappe/<id>/v/<idVersione>/…`, `atmosfere/<id>`.
- L'harness B gira su un solo PC: i telefoni simulati condividono il `localStorage` con il vecchio VTT (stessa origine), quindi la scelta del PG va forzata a mano. Con telefoni veri non succede.
- Il bundle pesa 422 KB (130 KB gzip), contro 90 KB + CDN del vecchio file unico: da misurare sulla Fire Stick.
- Come nel vecchio VTT, se il DM ricarica la pagina si conservano le zone esplorate ma **non le posizioni dei token** decise in sessione (restano quelle salvate in Preparazione). Possibile miglioria: salvarle come le zone esplorate.
- Serve la fonte dell'SRD 5.2.1 ITA (PDF o testo) per la Fase 4.
