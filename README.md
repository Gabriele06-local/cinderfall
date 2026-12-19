# CINDERFALL — Arena Arcade FPS

**CINDERFALL** è un FPS arcade 3D completo, pensato per browser desktop e smartphone.
Un'arena sospesa nel vuoto, un'incursione dopo l'altra, armi energetiche e ondate di creature d'ossidiana e magma.
Tutti gli asset 3D sono modellati ed esportati con **Blender 5.3**, il rendering gira su **Three.js (WebGL2)** con post-processing, ombre dinamiche, bloom e shader procedurali. Nessuna immagine o traccia audio esterna: texture, cielo, portali, particelle, musica e SFX sono generati a runtime.

![CINDERFALL — gameplay](docs/screenshots/gameplay.jpg)

| Menu principale | Boss — Colosso Alpha |
| --- | --- |
| ![Menu](docs/screenshots/menu.jpg) | ![Boss](docs/screenshots/boss.jpg) |
| **Game over** | **Mobile (touch, landscape)** |
| ![Game over](docs/screenshots/gameover.jpg) | ![Mobile](docs/screenshots/mobile-gameplay.png) |

*Altre immagini in [`docs/screenshots/`](docs/screenshots) (menu mobile, pausa).*

---

## Caratteristiche

- **Gameplay arcade immediato**: muoviti, mira, scatta, sopravvivi. Un solo obiettivo: il punteggio più alto.
- **5 ondate + boss Alpha** (e oltre, con difficoltà crescente e scaling testato fino a ondata 40): Segugi, Custodi e Colossi.
- **2 armi distinguibili**:
  - **VX-9 Pulse** — fucile automatico a hitscan, 32 colpi, ricarica automatica/manuale, precisione elevata, ricarica infinita.
  - **BR-6 Breacher** — scattergun a 7 pallettoni, 6 colpi, danno ravvicinato, rigenera un colpo ogni 2,85 s; si ricarica completamente a fine ondata.
- **Mira critica**: colpisci il nucleo luminoso dei nemici per danni x1,7–2,0 e punteggio extra.
- **Combo a tempo**: ogni 2 eliminazioni entro 3,4 s sale il moltiplicatore (fino a x8), con barra dedicata.
- **Scatto evasivo** con invulnerabilità temporanea e cooldown, **salto** su desktop.
- **Nemici con pattern leggibili**:
  - *Segugio* — rusha, balza e attacca in mischia.
  - *Custode* — fluttua, mantiene le distanze, carica e spara sfere infuocate.
  - *Colosso* — lento e corazzato, annuncia lo schianto ad area con un cerchio a terra; il boss Alpha è più grande, più resistente e ha una barra salute dedicata.
- **Pickup di integrità** magnetizzati, drop dai nemici, cura di fine ondata.
- **Game feel**: hitmarker (normale / critico / eliminazione), flash dei nemici, rinculo dell'arma, camera shake, danni direzionali, vignettatura dinamica, flash luminosi, traccianti, scintille, detriti low-poly, onde d'urto, fuoco ai bracieri, braci ambientali.
- **Audio interamente procedurale** (Web Audio API): loop synthwave a 4 layer che si intensifica in combattimento, jingle di ondata/boss, SFX per armi, nemici, dash, danni, pickup, UI.
- **Doppia interfaccia**: HUD desktop mouse+tastiera e HUD touch ridisegnato per smartphone in landscape (joystick virtuale, look drag, tasto fuoco, scatto, cambio arma).
- **Qualità automatica**: rilevamento GPU, preset Adattivo/Alta/Media/Bassa, riduzione dinamica della risoluzione, bloom a mezza risoluzione, ombre aggiornate a 30 Hz su GPU integrate/mobile.
- **Completo**: caricamento, menu principale, manuale comandi, pausa, game over con statistiche, nuovo record, ricomincia, record personali persistenti (`localStorage`), schermata di rotazione per mobile in portrait.

---

## Avvio rapido

Requisiti: Node.js 20+ (testato con Node 22) e un browser WebGL2.

```bash
npm install
npm run dev
```

Apri `http://localhost:5173`. Per provarlo da smartphone sulla stessa rete, usa l'indirizzo LAN mostrato da Vite (`Network: http://192.168.x.x:5173`).

Build di produzione e anteprima:

```bash
npm run build
npm run preview   # http://localhost:4173
```

Il build è interamente statico (`dist/`): può essere pubblicato su qualsiasi hosting (Netlify, Vercel, GitHub Pages, Nginx…). Le altezze e i percorsi sono relativi (`base: './'`).

---

## Comandi

### Desktop

| Azione | Tasto |
| --- | --- |
| Movimento | `W` `A` `S` `D` o frecce |
| Mira | Mouse (pointer lock) |
| Spara | Tasto sinistro (tieni premuto) |
| Mira precisa | Tasto destro (tieni premuto) |
| Scatto evasivo | `Shift` |
| Salto | `Spazio` |
| Cambia arma | `1` / `2` / `Q` / rotellina |
| Ricarica | `R` |
| Pausa / riprendi | `Esc` |
| Muto audio | `M` |
| Avvia / ricomincia | `Invio` |
| Mostra FPS | `F3` o `?debug=1` |

Se il pointer lock viene rifiutato dall'ambiente (iframe, browser particolari), il gioco attiva automaticamente un fallback di mira finché il cursore resta sulla finestra.

### Touch (smartphone in landscape)

- **Stick sinistro**: movimento (con dead zone e knob analogico).
- **Trascina a destra**: mira (multi-touch, fino a 3 dita simultanee).
- **FUOCO**: spara finché premuto; il mirino magnetico assistito facilita la mira su touch.
- **SCATTO**: dash con anello di ricarica.
- **ARMA**: alterna Pulse / Breacher (l'etichetta mostra l'arma successiva).
- **Pausa / Audio** in alto a destra.
- Tasto fullscreen nel menu e ingresso automatico in fullscreen + landscape lock quando supportato.
- In orientamento verticale appare la schermata «Ruota il dispositivo» e la partita va in pausa.

---

## Direzione artistica

- **Palette riconoscibile**: ossidiana blu-notte, bagliore cyan del giocatore, ambra e magma per l'arena e i nemici.
- **Arena «La Crucible»**: piattaforma circolare in pietra con intarsi runici, 4 obelischi con cristalli sospesi, 4 bracieri, 4 archi-portale animati, guglie e cristalli incastonati nella scogliera inferiore, isole sospese e relitti attorno.
- **Cielo procedurale**: gradiente crepuscolare, sole morente, nebula stratificata, aurore, pianeta gigante con anelli, luna minore, campo stelle twinkle e mare di nubi ardenti sotto l'arena.
- **Personaggi low-poly**: modellati come mesh faceted con materiali metallici/emissivi e parti gerarchiche animate via codice (legs del Segugio, anello orbitante del Custode, braccia del Colosso).
- **Armi in prima persona**: modelli dedicati con canna, celle energetiche, organi di mira e avambraccio corazzato; animazioni di sway, bob, rinculo, ricarica, switch e mira.
- **Post-processing**: linear HDR → UnrealBloom a risoluzione ridotta → shader finale con ACES filmic, color grading split-tone, aberrazione cromatica dinamica, vignettatura e grana → anti-aliasing luma-aware dedicato (9 tap, senza warning di compilazione).

Tutte le texture runtime (pietra con noise multi-octave, vene e crepe; sprite glow/flash; texture anelli) sono generate su canvas all'avvio.

---

## Pipeline Blender

Gli asset sorgente sono in `tools/blender/` (script Python deterministici, Blender 5.3) e i `.blend` editabili in `tools/blender/source/`.

| Asset | Sorgente | Export | Note |
| --- | --- | --- | --- |
| Arena completa | `tools/blender/arena.py` → `source/arena.blend` | `public/assets/models/arena.glb` | ~23.500 triangoli, 10 mesh (pavimento, trim, glow, scogliera, muri, 4 porte, obelischi, bracieri, 4 shard animati) |
| Armi | `tools/blender/weapons.py` → `source/weapons.blend` | `weapon_pulse.glb`, `weapon_scatter.glb` | con empty `Muzzle` / `MuzzleSide` per gli effetti |
| Nemici | `tools/blender/enemies.py` → `source/enemies.blend` | `enemy_stalker.glb`, `enemy_warden.glb`, `enemy_colossus.glb` | gerarchie con `Leg_*`, `Warden_Ring`, `Arm_L`/`Arm_R` |
| Isole volanti | `tools/blender/sky_islands.py` → `source/sky_islands.blend` | `sky_islands.glb` | 6 isole con rovine, cristalli e monoliti |

Rigenerazione (PowerShell, Blender 5.3):

```powershell
$b = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
foreach ($s in 'arena.py','weapons.py','enemies.py','sky_islands.py') {
  & $b --background --factory-startup --python "tools\blender\$s"
}
```

`tools/blender/common.py` contiene l'helper condiviso (materiali, mesh, join, validazione, export GLB con `export_yup`, salvataggio `.blend`). I materiali vengono rifiniti a runtime in `src/game/assets.ts` (emissivi HDR, texture pietra, environment reflections).

---

## Architettura del progetto

```text
index.html                  Markup di caricamento, menu, HUD, overlay, controlli touch
src/
  main.ts                   Bootstrap, binding UI, loading, hook di debug
  style.css                 Design system, HUD, menu, animazioni, layout mobile
  game/
    config.ts               Costanti gameplay, armi, nemici, arena, storage keys
    balance.ts              Funzioni pure: ondate, scaling, combo, punteggio
    math.ts                 Utility matematiche + raycast sfere/cilindri + collisioni
    storage.ts              Persistenza impostazioni e record
    assets.ts               Caricamento GLB, texture procedurali, tuning materiali
    World.ts                Cielo, pianeta, luci, arena, portali, bracieri, shader
    Player.ts               Movimento, dash, salto, telecamera, danni, FOV
    Weapons.ts              Logica armi, munizioni, ricarica, spread, viewmodel animato
    Enemies.ts              AI e animazioni di Segugi, Custodi, Colossi; spawn e separazione
    Projectiles.ts          Sfere infuocate nemiche con pooling
    Pickups.ts              Cristalli di cura con fisica, magnete e pooling
    Effects.ts              Sistema particellare GPU, travi, onde d'urto, sprite, detriti instanziati, luci flash
    AudioEngine.ts          Sintesi Web Audio: musica adattiva + SFX + spazializzazione
    Input.ts                Tastiera/mouse con pointer lock e fallback, touch multi-dito
    UI.ts                   Stato e aggiornamenti mirati di HUD, banner, overlay, impostazioni
    Game.ts                 Orchestrazione: loop, ondate, punteggio, hit detection, quality manager
tests/                      Test unitari Vitest (balance, math, storage)
tools/blender/              Script e sorgenti Blender
tools/*.mjs                 QA end-to-end, bot, performance e screenshot (Playwright)
public/assets/models/       GLB esportati da Blender
```

### Scelte tecniche chiave

- **Hit detection** a hitscan con sfere multiple per corpo, nucleo critico e cilindri statici per obelischi/bracieri; falloff danni per il Breacher; aim assist solo su touch.
- **Pooling** per particelle (820/1700), traccianti, onde d'urto, sprite flash, detriti (`InstancedMesh`), proiettili, pickup e luci flash: nessuna allocazione a runtime nel combat.
- **Un solo sistema particellare GPU** additive con attributi dinamici; i detriti sono un unico `InstancedMesh` con fisica, rimbalzo e dissolvenza.
- **Aggiornamenti HUD cachati**: le scritture DOM avvengono solo al cambio di valore.
- **Zero dipendenze runtime oltre Three.js**: niente fisica esterna, niente audio esterno, niente React.
- **Nessun blur CSS durante il gameplay** su touch: gli overlay glass usano blur solo in menu/pausa, evitando costosi compositing sopra il canvas WebGL.

---

## Prestazioni e qualità

Il giocatore non deve scegliere nulla: `AUTO` è il default.

1. **Rilevamento GPU** tramite `WEBGL_debug_renderer_info`:
   - GPU discreta → preset *Alta* (fino a 1.75× DPR, ombre 2048, bloom 0.28, 4 luci braciere).
   - GPU integrata (Intel/AMD iGPU, Apple, Mali/Adreno) → preset *Media*, risoluzione iniziale 0.84×, ombre 1024 aggiornate a 30 Hz.
   - Renderer software → preset *Bassa*, niente bloom, ombre 512.
2. **Risoluzione dinamica**: in `AUTO`, se la media FPS resta sotto 50, la scala interna scende progressivamente (0.84 → 0.72 → 0.63) e infine disattiva il bloom. Le prestazioni non vengono mai ridotte in modo brusco: solo dopo 1,8 s di misure.
3. **Post-processing leggero**: niente MSAA; target HDR lineare → bloom a 1/2–1/4 di risoluzione → un unico shader finale (ACES + grading + vignetta + grana + aberrazione) → anti-aliasing luma-aware dedicato. Rispetto a una catena classica con `OutputPass` separato, FXAA stock e MSAA 4×, il costo per frame è crollato (vedi misure).
4. **Mobile**: 2 luci puntiformi invece di 4, 1 luce flash, 820 particelle, 56 detriti, DPR limitato a 1,12× con scala 0.84×, sfondi opachi al posto del blur, anti-aliasing dedicato.
5. **Menu**: camera cinematografica orbitante, shader cielo/portali/pianeta, bracieri e braci attivi, zero geometria di gioco ridondante.

### Misure reali (Chromium headless, Windows)

Ambiente di test: **Intel UHD Graphics (ANGLE D3D11)**, viewport 1600×900, DPR 1, preset `AUTO` (Media, scala 0.84×).

| Scenario | RAF medio |
| --- | --- |
| Menu | 60 fps |
| Gameplay, 8 nemici attivi (Segugi + Custodi + Colosso), senza fuoco | 59 fps (vsync 60 Hz) |
| Gameplay, 8 nemici attivi + fuoco automatico continuo | 60 fps (vsync 60 Hz) |
| Bottone bot automatico, ondate 1→5 + boss, 110 s | nessun errore, boss eliminato, 47.490 punti |

Emulazione mobile (viewport 915×412, DPR 2,5, touch, preset `AUTO` → Media con DPR 1,12 × 0,84): **oltre 120 fps** sul medesimo hardware (il test e2e misura ~145 fps), layout verificato senza overflow.

> I valori dipendono da GPU, CPU, refresh dello schermo e dal carico del sistema. Su GPU integrate il preset AUTO scende automaticamente fino a raggiungere il target; su GPU discrete il preset Alta sfrutta la risoluzione nativa/retina.

---

## Test e QA

```bash
npm run verify          # typecheck + test unitari + build
npm test                # 20 test Vitest (ondate, punteggio, matematica, storage)
```

I test end-to-end usano **Playwright Core** con il Chrome di sistema. Avvia prima il server (`npm run dev`, in un altro terminale), poi:

```bash
npm run test:e2e          # 31 controlli desktop: menu, input reali, armi, pausa, morte, retry, ondate
npm run test:e2e:mobile   # 27 controlli touch: joystick, drag, fuoco, multi-touch, layout, portrait
npm run qa:bot            # bot che gioca ondate 1→5 e boss; stampa fps, eventi ed errori
npm run qa:perf           # misura RAF/fps in combattimento
npm run qa:shots          # screenshot in .shots/
npm run qa:gallery        # rigenera le immagini in docs/screenshots/
```

Gli script cercano Chrome in `C:\Program Files\Google\Chrome\Application\chrome.exe`; imposta `CHROME_PATH` per un percorso diverso. I test e2e usano `http://127.0.0.1:5173`.

Copertura dei test:
- **Unitari**: composizione ondate 1–15, split tra tipi, boss solo alle ondate multiple di 5, scaling monotono con cap, modalità compatta, moltiplicatore combo, punteggio critico, bonus ondata, ray-sphere/ray-cylinder, collisioni circolari, persistenza e sanitizzazione storage, ciclo qualità.
- **E2E desktop**: avvio con click reale, WASD, mouse look, fuoco con uccisione, ricarica manuale/automatica, switch arma, dash, pausa/ripresa, toggle audio, ciclo qualità, morte → game over → record → retry, clear ondata 1 → ondata 2, ritorno al menu.
- **E2E mobile**: rilevamento touch, fit del menu e dei pannelli, joystick virtuale, drag look, pressione FUOCO, cambio arma, SCATTO, multi-touch contemporaneo, pausa, rotazione portrait/landscape, game over/retry, fps.

---

## Note e compatibilità

- Richiede **WebGL2** (Three.js r187). Browser consigliati: Chrome/Edge recenti, Firefox, Safari 16+.
- Su iOS il fullscreen e il landscape lock possono essere ignorati dal browser: il gioco resta giocabile in landscape manuale; in portrait appare la schermata di rotazione.
- L'audio parte al primo gesto dell'utente (policy di autoplay): il primo tap/click sblocca anche la musica del menu.
- Il pointer lock viene richiesto al click su GIOCA/RIPRENDI/RICOMINCIA; uscendo con `Esc` la partita va in pausa.
- La difficoltà è deterministica per ondata (nessun salvataggio della run in corso): chiudendo la pagina la run termina, mentre record e impostazioni restano salvati.
- La lingua dell'interfaccia è l'italiano.

## Crediti e licenze

- **Codice, game design, UI, shader, asset 3D**: realizzati per questo progetto.
- **Three.js** — MIT License.
- **Oxanium** e **Rajdhani** (Google Fonts, distribuiti via `@fontsource`) — SIL Open Font License 1.1.
- **Blender** è utilizzato come strumento di modellazione/esportazione (GPL); i file `.blend` e `.glb` generati sono arte originale del progetto.
- **Playwright / Vite / Vitest / TypeScript** — strumenti di sviluppo (licenze rispettive).
