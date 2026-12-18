# Tavolo — piano di lavoro

*VTT autonomo per D&D 5.5 (2024) in presenza: TV + telefoni + DM. Avviato il 18/12/2026.*

## Stato

- **Fase 0 (decisioni): conclusa il 18/12/2026.**
- Fase 1: da iniziare.
- Riferimento congelato: `D:\GDRIVE\H\APP OWLBEAR RODEO\obr-tavolo\` = GitHub `mjf76/obr-tavolo` @ `0a25f53` (verificato: identico a parte fine riga CRLF e `public/icon.svg`; manca solo `.github/`).
- Il VTT attuale resta online su `mjf76.github.io/obr-tavolo/vtt/` come **piano B** al tavolo finché Tavolo non lo sostituisce.

## Decisioni (Fase 0)

| # | Tema | Decisione |
|---|---|---|
| 1 | Cartella | Codice in `D:\DEV\tavolo` (fuori da Google Drive). In GDRIVE restano dati (`dati/`) e pacchetti `.tavolo.zip`. |
| 2 | Repository | Nuovo repo **`mjf76/tavolo`**, pubblicato su `mjf76.github.io/tavolo/` (GitHub Pages via Actions). `obr-tavolo` resta intatto. |
| 3 | Stack | **Vite + TypeScript + React**. Mappa, fog e luci su **Canvas** puro (prestazioni su Fire TV/Silk); React per pannelli e schede. PeerJS e JSZip come dipendenze npm nel bundle (niente CDN, così funziona anche in LAN offline). Test con `node --experimental-strip-types`. |
| 4 | Regole | **SRD 5.2.1 EN + ITA nel repo** in JSON (CC-BY-4.0, attribuzione visibile nell'app), una voce per id con testo `en`/`it`. Contenuti fuori SRD (bestiario MM2024 ITA, manuali) in **pacchetti regole** JSON separati, caricati dal DM (IndexedDB o dentro il `.tavolo.zip`), **mai nel repo**. Gerarchia: manuale > SRD > glossario/CSV. |

## Vincoli fissi (dal prompt di avvio)

1. Regole analogiche: dadi, PF e iniziativa possono restare a mano; dadi fisici inseribili a mano, virtuali opzionali. Il database serve a consultare.
2. Contenuti non SRD solo per uso privato, in file separati.
3. Rete: PeerJS via internet come oggi, dietro un **livello di trasporto astratto** (poi server locale LAN).
4. I `.tavolo.zip` esistenti (es. DL0 Saltmarsh) devono aprirsi; se il formato cambia, convertitore.
5. Hardware: DM su Android, Tavolo su Fire TV (Silk) o PC, giocatori da telefono con un unico link.
6. File: niente modifiche/cancellazioni a file esistenti senza conferma; `obr-tavolo/` congelato; in GDRIVE si sposta in `D:\GDRIVE\_CESTINO` invece di cancellare.
7. Per ogni funzione si dichiara se è provata **dal vivo** o solo in test/simulazione.

## Architettura prevista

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
| 1 | Porting di Tavolo VTT in struttura modulare, con test | DL0 Saltmarsh si gioca come oggi | da fare |
| 2 | Geometria unificata (muri, porte, visione, UVTT/DD2VTT), luci e buio | le 9 mappe DL1 in `dati/mappe/DL1/` | da fare |
| 3 | Telefono giocatore a schede: Personaggio / Inventario / Mappa / Dadi | le 5 schede in `dati/pg/` | da fare |
| 4 | Database regole EN/ITA, ricerca istantanea, link da scheda e stat block | consultazione al tavolo | da fare |
| 5 | DM: stat block dal bestiario ITA, PF mostri, mostra/nascondi, anteprima TV | DM solo da telefono | da fare |
| 6 | Stanze concatenate, handout, atmosfere | — | da fare |
| 7 | (Opzionale) server locale LAN sul mini PC | gioco offline | da fare |

Prova di riferimento finale: pacchetto completo per la prima parte di **DL1 Dragons of Despair**.

## Verifiche

| Funzione | Test automatici | Harness multi-client | Dal vivo |
|---|---|---|---|
| (nessuna ancora) | | | |

## Limiti noti / da fare

- La CLI `gh` non è installata: il repo vuoto `mjf76/tavolo` va creato su GitHub a mano (senza README), poi `git remote add origin` + push.
- Pacchetti di prova (sola lettura, mai modificati):
  - **DL0**: `D:\GDRIVE\H\DND -Campagna Dragonlance\4_CAMPAGNA\DL0_Saltmarsh\TAVOLO_VTT\DL0_Saltmarsh.tavolo.zip` (85 MB, formato v1: 5 PG, 15 mappe, 20 voci di libreria) + `tavolo_config.json`.
  - **DL1**: `...\4_CAMPAGNA\DL1\TAVOLO_VTT\DL1_Sessione_01_v3.tavolo.zip` (140 MB, v1 con `atmosfere`, `versioni` di mappa e file `audio`/`video` per mappa).
  - Struttura v1: `campagna.json` + `mappe/<id>/{full,light,video,audio}` e `mappe/<id>/v/<idVersione>/…`.
- Serve la fonte dell'SRD 5.2.1 ITA (PDF o testo) per la Fase 4.
