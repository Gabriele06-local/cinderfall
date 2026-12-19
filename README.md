# CINDERFALL — FPS Arcade Procedurale

**CINDERFALL** è un FPS arcade 3D completo per browser desktop e smartphone.
Due modalità in un unico gioco: la **Campagna Procedurale** a livelli (con quattro temi ciclici, boss periodici, portali d'uscita e salvataggio automatico) e la classica **Arena Infinita** a ondate.
Tutti gli asset 3D sono modellati ed esportati con **Blender 5.3**, il rendering gira su **Three.js (WebGL2)** con post-processing, ombre dinamiche, bloom e shader procedurali. Nessuna texture o traccia audio esterna: cielo, materiali, particelle, musica e SFX sono generati a runtime.

![CINDERFALL — Campagna Procedurale](docs/screenshots/gameplay.jpg)

| Campagna — Fonderia d'Ossidiana | Cripta Glaciale |
| --- | --- |
| ![Gameplay](docs/screenshots/gameplay.jpg) | ![Cripta Glaciale](docs/screenshots/theme-frost.jpg) |
| **Rovine di Giada** | **Cittadella del Vuoto — Boss** |
| ![Rovine di Giada](docs/screenshots/theme-verdant.jpg) | ![Boss](docs/screenshots/boss.jpg) |
| **SR-7 Sniper — ottica 4.5×** | **Settore completato** |
| ![Scope](docs/screenshots/sniper.jpg) | ![Livello completato](docs/screenshots/levelcomplete.jpg) |
| **Arena Infinita** | **Game over (checkpoint salvato)** |
| ![Arena](docs/screenshots/arena.jpg) | ![Game over](docs/screenshots/gameover.jpg) |
| **Menu principale** | **Pausa** |
| ![Menu](docs/screenshots/menu.jpg) | ![Pausa](docs/screenshots/pause.jpg) |
| **Mobile — Campagna** | **Mobile — Cecchino** |
| ![Mobile gameplay](docs/screenshots/mobile-gameplay.png) | ![Mobile scope](docs/screenshots/mobile-scope.png) |

*Tutte le immagini in [`docs/screenshots/`](docs/screenshots) (incluso [`mobile-menu.png`](docs/screenshots/mobile-menu.png)).*

---

## Caratteristiche

### Campagna Procedurale (modalità principale)
- **Livelli generati proceduralmente** con seed deterministico: griglia 15×15 (17×17 nei livelli boss), stanze di partenza/uscita, camere di combattimento compatte, sale grandi opzionali, corridoi da albero minimo (MST) + anelli extra, **coperture tattiche** (basse e alte) piazzate con pattern a regole e validate con BFS.
- **Layout sempre giocabili**: connettività completa verificata via BFS (pavimento e navigazione con coperture bloccate), uscita e stanze raggiungibili, spawn lontani dal giocatore e fuori dalle coperture, porta d'uscita libera.
- **Quattro temi ciclici** ogni 4 livelli: **Fonderia d'Ossidiana** (ember), **Cripta Glaciale** (frost), **Rovine di Giada** (verdant), **Cittadella del Vuoto** (void). Ogni tema cambia cielo, luci, nebbia, materiali del kit, portale, bracieri e palette VFX.
- **Boss ogni 4 livelli** (livello ≥ 4 e multiplo di 4): **Colosso Alfa** con barra salute dedicata, annuncio e ricompense maggiorate.
- **Progresso per gruppi di spawn** con difficoltà crescente (HP, velocità, danno scalano con il livello), fino a 3 ondate di rinforzi per settore.
- **Portale d'uscita**: una volta eliminati tutti i nemici il portale si attiva (fascio, anelli, bagliore) e l'obiettivo HUD cambia in «RAGGIUNGI IL PORTALE» con freccia e distanza in metri.
- **Autosave e checkpoint** in `localStorage`: all'inizio di ogni livello vengono salvati livello corrente, seed procedurale, punteggio totale, kill, boss sconfitti e record per settore. Ricaricando la pagina il menu propone **CONTINUA · LIV. XX**; se si cade si riparte dal checkpoint del livello con salute piena.
- **Bonus settore** (`300 × livello`) e schermata di riepilogo con nuovo record, tempo, kill e totale campagna.

### Arena Infinita (modalità classica)
- Ondate illimitate con scaling crescente (composizione testata fino a ondata 40), **Colosso Alfa** alle ondate multiple di 5, bonus di fine ondata, cura e ricarica della Shotgun.
- Record personali persistenti: punteggio più alto, miglior ondata, kill totali, run giocate.

### Tre armi, tre stili
Tutte le armi sono sbloccate dall'inizio, hanno un modello 3D dedicato esportato da Blender (con `Muzzle` e, per lo sniper, `BoltHandle`), animazioni di sway/bob/rinculo/ricarica/cambio/mira e suoni sintetizzati dedicati. Il cambio è immediato con `1` `2` `3`, `Q`, rotellina (desktop) o tasto `ARMA` (touch).

| Arma | Modello | Danno | Cadenza | Caricatore | Note |
| --- | --- | --- | --- | --- | --- |
| **AR-9 Assault Rifle** | `weapon_assault.glb` | 16 | 0.086 s (auto) | 32 | Ricarica 1.05 s, rinculo contenuto, cadenza sostenuta; ideale a ogni distanza. |
| **SG-12 Shotgun** | `weapon_shotgun.glb` | 8 × 13 | 0.6 s | 6 | 8 pallettoni con falloff 8→28 m; rigenera 1 colpo ogni 2.85 s (anche da riposo); auto-switch all'Assault se esaurita. |
| **SR-7 Sniper Rifle** | `weapon_sniper.glb` | 115 (crit ×2.5) | 1.05 s | 5 | Ottica 4.5× (FOV 26°), **perfora 1 nemico extra** (75% danno), rinculo forte, ciclo dell'otturatore animato, ricarica 1.6 s. |

### Combattimento e game feel
- **Mira critica**: colpisci il nucleo luminoso per moltiplicare i danni e ottenere punteggio extra.
- **Combo a tempo**: ogni 2 eliminazioni entro la finestra sale il moltiplicatore (fino a ×8) con barra dedicata.
- **Scatto evasivo** con invulnerabilità temporanea e cooldown, **salto** su desktop.
- **Nemici con pattern leggibili**: *Segugio* (rush e balzi in mischia), *Custode* (fluttua, mantiene le distanze, carica e spara sfere infuocate), *Colosso* (corazzato, schianto ad area con cerchio a terra).
- **Navigazione e collisioni nei livelli**: flow field 4/8-vicini con coperture bloccate, raycast DDA per muri/coperture/pavimento, proiettili e pickup bloccati dalla geometria, attacchi in mischia con line-of-sight.
- Hitmarker (normale / critico / eliminazione), flash e detriti, camera shake, danni direzionali, vignettatura dinamica, traccianti, scintille, onde d'urto, fuoco ai bracieri, braci ambientali e pickup di integrità magnetizzati.
- **Audio interamente procedurale** (Web Audio API): musica synthwave adattiva a strati, jingle di ondata/boss/livello, SFX distinti per le tre armi, nemici, dash, danni, pickup e UI.

### Input desktop e mobile
- **Desktop**: tieni premuto il tasto sinistro per il fuoco continuo **mentre ruoti liberamente la camera** con il mouse (pointer lock, con fallback automatico se il lock viene rifiutato). Tasto destro = mira precisa / ottica sniper. `Shift` scatto, `Spazio` salto, `R` ricarica, `Esc` pausa, `M` muto.
- **Mobile landscape**: stick virtuale a sinistra, trascina a destra per mirare, `FUOCO` (tieni premuto), `MIRA` (mira precisa / ottica sniper), `SCATTO`, `ARMA`, pausa/audio/fullscreen in alto a destra. Il multi-touch è indipendente per ogni dito: joystick + look + mira + fuoco funzionano **contemporaneamente** (fino a 4 dita testate). Touch: mira magnetica assistita leggera.
- **Nessun conflitto tra input**: mouse e touch sono tracciati separatamente; il rilascio di un dito/pulsante non interrompe gli altri.

### Fullscreen dedicato su mobile
- Controller unico con **Fullscreen API standard + prefissi WebKit**, tentativo di landscape lock e gestione di eventi/cambi di dimensione.
- **Fallback pseudo-fullscreen** (`is-pseudo-fullscreen`) su browser che non espongono o rifiutano l'API (es. iPhone Safari): l'interfaccia si adatta comunque a schermo intero.
- Pulsante **sempre raggiungibile in gioco** (icona in alto a destra nell'HUD touch, fuori dalle aree dei controlli), più chip in menu e pausa; etichette e `aria-pressed` si aggiornano tra «SCHERMO INTERO» ed «ESCI FULLSCREEN». Ingresso automatico in fullscreen all'avvio della run quando supportato.

### Zoom del browser: protetto in gioco, accessibile fuori
- Il meta viewport è **rilassato** (nessun `user-scalable=no` o `maximum-scale`): fuori dal gioco, menu, pannelli e manuale restano zoomabili e accessibili.
- Solo durante il gameplay (classi `html.is-playing`, `body.is-playing`, `body.is-scoped`) vengono bloccati wheel/scroll, doppio tap/click, gesture Safari (`gesturestart/change/end`), pinch multi-touch e `Ctrl+wheel`; in pausa, game over, livello completato e menu i gesti tornano nativi.

### Qualità e accessibilità
- **Qualità automatica**: rilevamento GPU, preset Adattivo/Alta/Media/Bassa, risoluzione dinamica, bloom a risoluzione ridotta, ombre aggiornate a 30 Hz su GPU integrate/mobile.
- Caricamento con progresso e suggerimenti, manuale comandi (desktop e touch), pausa, game over con statistiche, schermata livello completato, rotazione portrait per mobile, focus tastiera e attributi ARIA sui controlli.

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
| Mira precisa / ottica sniper | Tasto destro (tieni premuto) |
| Scatto evasivo | `Shift` |
| Salto | `Spazio` |
| Assault / Shotgun / Sniper | `1` / `2` / `3` |
| Cambia arma ciclicamente | `Q` o rotellina |
| Ricarica | `R` |
| Pausa / riprendi | `Esc` |
| Muto audio | `M` |
| Avvia campagna / livello successivo / ricomincia | `Invio` |
| Mostra FPS | `F3` o `?debug=1` |

Se il pointer lock viene rifiutato dall'ambiente (iframe, browser particolari, automazione), il gioco attiva automaticamente un fallback di mira finché il cursore resta sulla finestra.

### Touch (smartphone in landscape)

- **Stick sinistro**: movimento (dead zone e knob analogico).
- **Trascina a destra**: mira (multi-touch indipendente).
- **FUOCO**: spara finché premuto.
- **MIRA**: tieni premuto per mira precisa e ottica sniper (4.5× con overlay e telemetro).
- **SCATTO**: dash con anello di ricarica.
- **ARMA**: alterna Assault → Shotgun → Sniper (l'etichetta mostra l'arma successiva).
- **Fullscreen** (icona in alto a destra), **Audio**, **Pausa**.
- In orientamento verticale appare la schermata «Ruota il dispositivo» e la partita va in pausa.

---

## Modalità di gioco e salvataggi

- **Campagna Procedurale**: premi **GIOCA CAMPAGNA** (o `Invio`). Se esiste un checkpoint il pulsante mostra **CONTINUA · LIV. XX** e la barra sotto indica tema, punteggio totale e boss sconfitti. Ogni settore è indipendente: i seed vengono rigenerati al superamento del livello; il seed corrente e il punteggio di checkpoint vengono salvati in `localStorage` (`cinderfall.campaign.v1`).
- **Morte in campagna**: il punteggio non salvato del livello in corso viene scartato, il checkpoint resta intatto e **RICOMINCIA LIVELLO** ricarica lo stesso seed con salute piena.
- **Arena Infinita**: premi **ARENA INFINITA** dal menu. I record (`cinderfall.records.v1`) vengono aggiornati a fine run.
- **Impostazioni** (`cinderfall.settings.v1`): qualità, audio, sensibilità.

---

## Direzione artistica

- **Quattro ambientazioni**: Fonderia d'Ossidiana (pietra vulcanica, bronzo, bracieri), Cripta Glaciale (ghiaccio azzurro, luce lunare, cristalli), Rovine di Giada (giada, muschio, luce verde), Cittadella del Vuoto (viola, stelle morenti, energia del vuoto).
- **Kit modulare da Blender**: 20 moduli low-poly istanziati (pavimenti in 3 varianti, muri, pilastri, coperture basse/alte, cristalli, bracieri, rovine, pad di partenza/uscita, portale) per costruire qualunque pianta procedurale con poche draw call.
- **Arena «La Crucible»**: piattaforma circolare in pietra con intarsi runici, obelischi con cristalli sospesi, bracieri, archi-portale animati, guglie, isole sospese e relitti.
- **Cielo procedurale**: gradiente crepuscolare, sole, nebula stratificata, aurore, pianeta gigante con anelli, luna minore, stelle twinkle e mare di nubi ardenti.
- **Armi in prima persona**: AR-9, SG-12 e SR-7 modellate con canna, ottica, caricatore, impugnatura e avambraccio corazzato; l'ottica dello sniper nasconde il viewmodel e attiva l'overlay con mirino e telemetro.
- **Post-processing**: linear HDR → UnrealBloom a risoluzione ridotta → shader finale con ACES filmic, color grading split-tone, aberrazione cromatica dinamica, vignettatura e grana → anti-aliasing luma-aware dedicato (9 tap).

Tutte le texture runtime (pietra con noise multi-octave, vene e crepe; sprite glow/flash; texture anelli) sono generate su canvas all'avvio.

---

## Pipeline Blender

Gli asset sorgente sono in `tools/blender/` (script Python deterministici, Blender 5.3) e i `.blend` editabili in `tools/blender/source/`.

| Asset | Sorgente | Export | Note |
| --- | --- | --- | --- |
| Arena completa | `arena.py` → `source/arena.blend` | `arena.glb` | ~23.500 triangoli, 10 mesh (pavimento, trim, glow, scogliera, muri, porte, obelischi, bracieri, shard) |
| Kit livelli | `level_kit.py` → `source/level_kit.blend` | `level_kit.glb` | 20 moduli procedurali, 3.802 triangoli unici (~302 KB), riusati via `InstancedMesh` |
| Armi | `weapons.py` → `source/weapons.blend` | `weapon_assault.glb`, `weapon_shotgun.glb`, `weapon_sniper.glb` | con empty `Muzzle` e `BoltHandle` (sniper) per effetti e animazione otturatore |
| Nemici | `enemies.py` → `source/enemies.blend` | `enemy_stalker.glb`, `enemy_warden.glb`, `enemy_colossus.glb` | gerarchie con `Leg_*`, `Warden_Ring`, `Arm_L`/`Arm_R` |
| Isole volanti | `sky_islands.py` → `source/sky_islands.blend` | `sky_islands.glb` | 6 isole con rovine, cristalli e monoliti |

Rigenerazione (PowerShell, Blender 5.3):

```powershell
$b = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
foreach ($s in 'arena.py','level_kit.py','weapons.py','enemies.py','sky_islands.py') {
  & $b --background --factory-startup --python "tools\blender\$s"
}
```

`tools/blender/common.py` contiene l'helper condiviso (materiali, mesh, join, validazione, export GLB con `export_yup`, salvataggio `.blend`). I materiali vengono rifiniti a runtime in `src/game/assets.ts` (emissivi HDR, texture pietra, environment reflections).

---

## Architettura del progetto

```text
index.html                  Markup: caricamento, menu, HUD, scope overlay, touch controls, overlay
src/
  main.ts                   Bootstrap, binding UI (campagna/arena/fullscreen), hook di debug
  style.css                 Design system, HUD desktop/mobile, scope, fullscreen, zoom guard, animazioni
  game/
    config.ts               Costanti gameplay, 3 armi, nemici, arena, temi, storage keys
    balance.ts              Funzioni pure: ondate, scaling, combo, punteggio, bonus settore
    math.ts                 Utility matematiche + raycast sfere/cilindri + collisioni
    storage.ts              Persistenza impostazioni, record e campagna (checkpoint)
    assets.ts               Caricamento GLB (kit + 3 armi), texture procedurali, tuning materiali
    collision.ts            Interfaccia CollisionWorld: ArenaCollision / LevelCollision
    World.ts                Cielo, pianeta, luci, arena, portali, bracieri, temi (setEnvironment)
    Player.ts               Movimento, dash, salto, telecamera, danni, FOV per arma
    Weapons.ts              3 armi: munizioni, ricarica/rigenerazione, spread, viewmodel, scope, bolt
    Enemies.ts              AI, animazioni, spawn, flow-field steering e collisioni
    Projectiles.ts          Sfere infuocate nemiche con pooling e collisioni
    Pickups.ts              Cristalli di cura con fisica, magnete, pooling e clamp
    Effects.ts              Particelle GPU, travi, onde d'urto, sprite, detriti istanziati, bracieri a tema
    AudioEngine.ts          Sintesi Web Audio: musica adattiva + SFX delle 3 armi + spazializzazione
    Input.ts                Tastiera/mouse con pointer lock e fallback, touch multi-dito, zoom guard
    UI.ts                   Aggiornamenti mirati di HUD, banner, obiettivo, scope, fullscreen, overlay
    Game.ts                 Orchestrazione: loop, campagna/arena, temi, hit detection, quality manager
    level/
      types.ts              Tipi e costanti della griglia (celle, stanze, coperture, spawn)
      themes.ts             Palette e luci dei 4 temi
      generator.ts          Generatore procedurale (stanze, MST+loop, coperture, spawn, seed)
      nav.ts                Flow field, BFS, LOS, raycast DDA, risoluzione collisioni
      LevelRuntime.ts       Geometria istanziata del kit, materiali a tema, FX portale d'uscita
tests/                      Test unitari Vitest (balance, math, storage+campagna+armi, level+nav)
tools/blender/              Script e sorgenti Blender
tools/*.mjs                 QA end-to-end, bot, performance e screenshot (Playwright)
public/assets/models/       GLB esportati da Blender
```

### Scelte tecniche chiave

- **Generatore**: griglia di stanze collegate da corridoi (MST + extra loop), coperture piazzate con pattern (linee, scacchiera, blocchi, angoli) e validazione BFS; seed deterministico da `makeLevelSeed(livello, sale)`.
- **Navigazione**: flow field multi-sorgente ricalcolato sulla cella del giocatore; le coperture sono celle bloccate per il pathfinding ma NON per il giocatore; i nemici usano steering + raycast dei proiettili condiviso.
- **Hit detection** a hitscan con `CollisionWorld.raycast`: sfere multiple per corpo/nucleo, cilindri per l'Arena, DDA su griglia per i livelli; lo sniper raccoglie i candidati ordinati per distanza e ne colpisce fino a `1 + pierce`.
- **Rendering dei livelli**: `LevelRuntime` istanzia i moduli del kit (una `InstancedMesh` per modulo) e applica materiali emissivi derivati dal tema; l'arena completa viene nascosta nei livelli e ripristinata al ritorno in menu/Arena.
- **Pooling** per particelle, traccianti, onde d'urto, sprite flash, detriti (`InstancedMesh`), proiettili, pickup e luci flash: nessuna allocazione a runtime nel combat.
- **Aggiornamenti HUD cachati**: le scritture DOM avvengono solo al cambio di valore.
- **Zero dipendenze runtime oltre Three.js**: niente fisica esterna, niente audio esterno, niente React.
- **Nessun blur CSS durante il gameplay** su touch: gli overlay glass usano blur solo in menu/pausa.

---

## Prestazioni e qualità

Il giocatore non deve scegliere nulla: `AUTO` è il default.

1. **Rilevamento GPU** tramite `WEBGL_debug_renderer_info`:
   - GPU discreta → preset *Alta* (fino a 1.75× DPR, ombre 2048, bloom 0.28, 4 luci braciere).
   - GPU integrata (Intel/AMD iGPU, Apple, Mali/Adreno) → preset *Media*, risoluzione iniziale 0.84×, ombre 1024 aggiornate a 30 Hz.
   - Renderer software → preset *Bassa*, niente bloom, ombre 512.
2. **Risoluzione dinamica**: in `AUTO`, se la media FPS resta sotto 50, la scala interna scende progressivamente e infine disattiva il bloom, solo dopo 1,8 s di misure.
3. **Post-processing leggero**: niente MSAA; target HDR lineare → bloom a 1/2–1/4 di risoluzione → un unico shader finale → anti-aliasing luma-aware dedicato.
4. **Mobile**: 2 luci puntiformi invece di 4, 1 luce flash, 820 particelle, 56 detriti, DPR limitato con scala 0.84×, sfondi opachi al posto del blur, kit istanziato.
5. **Menu**: camera cinematografica orbitante, shader cielo/portali/pianeta, bracieri e braci attivi, zero geometria di livello caricata.

### Misure reali (Chromium headless, Windows)

Ambiente: **Intel UHD Graphics (ANGLE D3D11)**, viewport 1600×900, DPR 1, preset `AUTO` (Media, DPR ~0.80, adaptiveStep 1). Misure con `npm run qa:perf`:

| Scenario | RAF medio | Mediana frame | P95 |
| --- | --- | --- | --- |
| Arena, 8 nemici attivi, senza fuoco | 67.9 fps | 13.9 ms | 20.7 ms |
| Arena, Assault in fuoco continuo | 57.2 fps | 14.1 ms | 21.0 ms |
| Arena, Shotgun in fuoco | 67.1 fps | 14.0 ms | 20.7 ms |
| Arena, Sniper in ottica (FOV 26°) | 66.6 fps | 13.9 ms | 21.1 ms |
| Campagna Liv. 1 (Ember), Assault in fuoco | 80.0 fps | 13.8 ms | 14.2 ms |
| Campagna Liv. 4 (Vuoto, boss), Assault in fuoco | 77.2 fps | 13.8 ms | 14.3 ms |

- **Bot di campagna** (`npm run qa:bot`, 1440×810): livelli 1→4 completati incluso il **Colosso Alfa**, 0 morti, 0 errori console, 17.180 punti, 30 kill, 1 boss sconfitto, tutte e 3 le armi usate; durata 86 s.
- **Emulazione mobile** (915×412, DPR 2.5, touch, `AUTO` → Media): misura RAF ~145 fps sul medesimo hardware; layout verificato anche a 667×375.

> I valori dipendono da GPU, CPU, refresh dello schermo e carico di sistema. Su GPU integrate `AUTO` scende automaticamente fino al target; su GPU discrete il preset Alta sfrutta la risoluzione nativa/retina.

---

## Test e QA

```bash
npm run verify            # typecheck + test unitari + build
npm test                  # 35 test Vitest (balance, math, storage+campagna+armi, generatore/nav)
```

I test end-to-end usano **Playwright Core** con il Chrome di sistema. Avvia prima il server (`npm run dev`, in un altro terminale), poi:

```bash
npm run test:e2e          # 89 controlli desktop
npm run test:e2e:mobile   # 59 controlli mobile/touch + audit layout 667×375
npm run qa:bot            # bot: campagna 1→4 + boss (BOT_MODE=arena per l'Arena, BOT_MS per la durata)
npm run qa:perf           # misura RAF/fps: Arena (3 armi + scope) e Campagna (Liv. 1 e 4)
npm run qa:shots          # screenshot in .shots/ (desktop o mobile: node tools/dev-check.mjs mobile)
npm run qa:gallery        # rigenera le immagini in docs/screenshots/
```

Gli script cercano Chrome in `C:\Program Files\Google\Chrome\Application\chrome.exe`; imposta `CHROME_PATH` per un percorso diverso. I test e2e usano `http://127.0.0.1:5173`.

Copertura dei test:
- **Unitari**: generatore procedurale su 24 livelli × 4 seed (connettività pavimento/navigazione, stanze, coperture valide, muri, spawn, budget, temi); flow field e raycast DDA; composizione ondate, scaling, combo, punteggi e bonus settore; storage di impostazioni, record, campagna (roundtrip, sanitizzazione, reset); roster armi e regole dei temi/boss.
- **E2E desktop**: meta viewport accessibile e zoom nativo fuori dal gioco; avvio campagna, movimento, mouse look; fuoco continuo con rotazione camera; Assault (fuoco, kill, ricarica), Shotgun (pallottoloni, rigenerazione), Sniper (ottica 4.5×/FOV 26°, perforazione di 2 nemici allineati, ricarica); cambio immediato arma e tab HUD; dash; pulizia settore → portale → livello completato → livello successivo con tema cambio e autosave; reload pagina e ripresa da checkpoint; morte → checkpoint → retry; livello 4 boss; pausa, zoom guard attivi solo in gioco, fullscreen da pausa (API o fallback), audio/qualità; Arena Infinita (armi, game over, record, retry, ondata 2, ritorno al menu).
- **E2E mobile**: layout 915×412 e 667×375 senza overflow/overlap; pulsante fullscreen HUD e pausa; toggle fullscreen nativo e **fallback pseudo-fullscreen** con API bloccata; joystick, drag-look, pressione FUOCO, cambio arma via touch, MIRA+FUOCO in contemporanea con ottica sniper, **multi-touch a 3 dita** (stick + look + fuoco), scatto; zoom guard touch (pinch, doppio tap, wheel) attivi in gioco e nativi in menu/pausa; pausa/ripresa; pulizia livello → livello completato → successivo; portrait guard e ripristino; game over/retry; fps.

---

## Note e compatibilità

- Richiede **WebGL2** (Three.js r187). Browser consigliati: Chrome/Edge recenti, Firefox, Safari 16+.
- Su iOS il fullscreen e il landscape lock possono essere ignorati dal browser: il gioco usa il fallback pseudo-fullscreen e resta giocabile in landscape manuale; in portrait appare la schermata di rotazione.
- L'audio parte al primo gesto dell'utente (policy di autoplay): il primo tap/click sblocca anche la musica del menu.
- Il pointer lock viene richiesto al click su GIOCA/RIPRENDI/RICOMINCIA; uscendo con `Esc` la partita va in pausa.
- La campagna salva i checkpoint in `localStorage`; l'Arena salva solo i record. La lingua dell'interfaccia è l'italiano.

## Crediti e licenze

- **Codice, game design, UI, shader, asset 3D**: realizzati per questo progetto.
- **Three.js** — MIT License.
- **Oxanium** e **Rajdhani** (Google Fonts, distribuiti via `@fontsource`) — SIL Open Font License 1.1.
- **Blender** è utilizzato come strumento di modellazione/esportazione (GPL); i file `.blend` e `.glb` generati sono arte originale del progetto.
- **Playwright / Vite / Vitest / TypeScript** — strumenti di sviluppo (licenze rispettive).
