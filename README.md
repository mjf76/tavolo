# Tavolo

VTT autonomo per giocare **D&D 5.5 (2024) in presenza**: la mappa sulla TV, i giocatori sul telefono, il DM sul suo smartphone. Niente account, niente server: i dispositivi si collegano con un codice di 4 cifre (PeerJS).

Stato: **v0.1.0, Fase 1**. È il porting modulare del Tavolo VTT a file unico (`obr-tavolo/public/vtt/`), con le stesse funzioni e lo stesso formato di pacchetto. Piano e decisioni: [PIANO_TAVOLO.md](PIANO_TAVOLO.md).

## Le quattro viste

| Vista | Dispositivo | Come si entra |
|---|---|---|
| **Preparazione** | PC | pulsante *Preparazione (PC)*: crea e modifica il pacchetto `.tavolo.zip` |
| **DM** | smartphone Android | pulsante *DM* e scegli il pacchetto; il DM ha il codice di 4 cifre |
| **Tavolo** | Fire TV (Silk) o PC sulla TV | `…/?r=t`, codice, poi salva tra i preferiti: le volte dopo si ricollega da sola |
| **Giocatore** | telefono | link `…/?c=1234` mandato dal DM (*Altro → Codici → Condividi*), poi "Chi sei?" |

## Compatibilità con il Tavolo VTT a file unico

- Apre gli stessi pacchetti `.tavolo.zip` (formato v1, nessun convertitore necessario). Verificato su `DL0_Saltmarsh.tavolo.zip` e `DL1_Sessione_01_v3.tavolo.zip`: rilettura e riscrittura identiche byte per byte.
- **Stesso protocollo di rete e stesso prefisso PeerJS**: un DM su Tavolo serve anche TV e telefoni col vecchio VTT, e viceversa. Utile come piano B al tavolo.
- `tools/crea_pacchetto.py` del vecchio repo produce pacchetti che Tavolo apre così come sono.

## Sviluppo

Serve Node.js 22.6 o superiore.

```bash
npm install
npm run dev     # http://127.0.0.1:5180
npm test        # test automatici + harness multi-client in memoria
npm run build   # controllo dei tipi + build in dist/
```

Solo in sviluppo, per le prove senza scegliere file a mano:

- `?dm=/__pack/dl0` o `?dm=/__pack/dl1` apre il pacchetto come DM;
- `?prep=/__pack/dl0` lo apre in Preparazione;
- `/__old/` serve il vecchio VTT, se si avvia con `TAVOLO_OLD_VTT=<percorso di public/vtt/index.html>`;
- in console, `window.__tavolo` dà accesso al motore.

I percorsi dei pacchetti si cambiano con `TAVOLO_DL0` e `TAVOLO_DL1`, sia per `npm run dev` sia per `npm test`. Se mancano, i test sui pacchetti vengono saltati.

## Struttura

```
src/core/      logica pura: tipi del pacchetto, griglia quadrata/esagonale, muri e visione, uvtt, token
src/pack/      lettura/scrittura .tavolo.zip + controllo di integrità
src/net/       trasporto astratto (transport.ts), PeerJS (peer.ts), in memoria per i test (memory.ts), protocollo v1
src/session/   stato condiviso (world.ts), logica del DM (host.ts) e di tavolo/giocatori (client.ts), senza DOM
src/render/    canvas: nebbia, disegno e input della mappa, media
src/audio/     audio del tavolo ed effetti sintetizzati
src/app/       interfaccia React: avvio, Preparazione, DM, Tavolo/Giocatore, scheda token
tests/         test automatici e harness 1 DM + TV + 2 giocatori
```

## Pubblicazione

Ogni push su `main` avvia `.github/workflows/deploy.yml`: test, build e pubblicazione su GitHub Pages. Una sola volta: su GitHub → Settings → Pages → Source: **GitHub Actions**.

## Contenuti

Il repository non contiene mappe, token, bestiari né testi di manuali. I contenuti di gioco stanno nei pacchetti, che restano privati. Il database di regole (Fase 4) userà l'SRD 5.2.1 (CC-BY-4.0, con attribuzione); i contenuti non SRD resteranno in file separati, fuori dal repository.
