# CINDERFALL — FPS Arcade Procedurale

**CINDERFALL** è un FPS arcade 3D completo per browser desktop e smartphone, aggiornato alla **Build 2.1**.
Due modalità in un unico gioco: la **Campagna Procedurale** a livelli (quattro temi ciclici, boss periodici, portali d'uscita e salvataggio automatico) e la classica **Arena Infinita** a ondate.
Tutti gli asset 3D sono modellati ed esportati con **Blender 5.3**, il rendering gira su **Three.js (WebGL2)** con post-processing, ombre dinamiche, bloom e shader procedurali. Nessuna texture o traccia audio esterna: cielo, materiali, particelle, musica e SFX sono generati a runtime.

![CINDERFALL — Campagna Procedurale](docs/screenshots/gameplay.jpg)

| Impostazioni complete | Editor HUD / controlli |
| --- | --- |
| ![Impostazioni](docs/screenshots/settings.jpg) | ![Editor HUD](docs/screenshots/layout-editor.jpg) |
| **Tutorial interattivo** | **Cripta Glaciale** |
| ![Tutorial](docs/screenshots/tutorial.jpg) | ![Cripta Glaciale](docs/screenshots/theme-frost.jpg) |
| **Rovine di Giada** | **Cittadella del Vuoto — Boss** |
| ![Rovine di Giada](docs/screenshots/theme-verdant.jpg) | ![Boss](docs/screenshots/boss.jpg) |
| **SR-7 Sniper — ottica 4.5×** | **Risultati settore** |
| ![Scope](docs/screenshots/sniper.jpg) | ![Livello completato](docs/screenshots/levelcomplete.jpg) |
| **Arena Infinita** | **Game over (checkpoint salvato)** |
| ![Arena](docs/screenshots/arena.jpg) | ![Game over](docs/screenshots/gameover.jpg) |
| **Menu principale** | **Pausa** |
| ![Menu](docs/screenshots/menu.jpg) | ![Pausa](docs/screenshots/pause.jpg) |
| **Mobile — Campagna (7 controlli)** | **Mobile — Cecchino** |
| ![Mobile gameplay](docs/screenshots/mobile-gameplay.png) | ![Mobile scope](docs/screenshots/mobile-scope.png) |
| **Mobile — Editor HUD** | **Mobile — Impostazioni** |
| ![Mobile layout](docs/screenshots/mobile-layout.png) | ![Mobile settings](docs/screenshots/mobile-settings.png) |

*Tutte le immagini in [`docs/screenshots/`](docs/screenshots) (incluso [`mobile-menu.png`](docs/screenshots/mobile-menu.png)).*

---

## Novità Build 2.1 — Gameplay, UX e qualità

### 1. Controlli e shooting senza conflitti
- **Mobile con Touch Events nativi**: ogni dito è tracciato per `identifier` e associato a un canale indipendente (joystick, look, fuoco, mira, salto, ricarica, scatto, cambio arma). Non si usa più il pointer capture per i controlli di gioco: aggiungere o sollevare un dito **non può più cancellare** lo sparo o la rotazione.
  - Tieni premuto **FUOCO** con un dito e trascina un secondo dito sull'area di visuale: lo sparo continua e la camera ruota.
  - Sollevare il dito del look non interrompe il fuoco; sollevare il dito del fuoco ferma solo il fuoco.
  - Fino a **4 dita simultanee** testate: stick + look + mira + fuoco.
- **Desktop**: il tasto sinistro (fuoco) e il movimento del mouse (rotazione) sono flussi eventi indipendenti; il fuoco continuo non blocca mai la visuale. Pointer lock con richiesta di movimento **raw** (`unadjustedMovement`) e fallback automatico; reti di sicurezza su `mouseup`, `pointerup`, `blur` e bitmask `buttons` per non lasciare mai il fuoco bloccato.
- **Sensibilità orizzontale e verticale separate**, **accelerazione puntatore disattivabile** (di default il movimento è lineare e grezzo) e **inversione asse Y**, con modello di risposta puro e testato (`computeLookDelta`).

### 2. HUD e controlli completamente personalizzabili
- **Editor HUD WYSIWYG** (da Impostazioni → *Personalizza HUD*, oppure Pausa → *HUD*): si trascinano direttamente i controlli reali sullo schermo, con mouse o dito.
- **7 controlli indipendenti**: FUOCO, MIRA, SCATTO, CAMBIA ARMA, SALTO, RICARICA e JOYSTICK. Per ognuno: posizione libera, dimensione (0.6×–1.6×), trasparenza (25%–100%) e possibilità di **nasconderlo**.
- **Preset**: Default, Claw, Minimal e Custom (automatico a ogni modifica). **Ripristina** riporta al layout Default.
- **Salvataggio automatico** in `localStorage` (`cinderfall.layout.v1`); le posizioni sono normalizzate sull'area sicura (safe area), quindi lo stesso layout si adatta a qualsiasi schermo, notch e orientamento. I controlli non possono mai uscire dall'area sicura né essere trascinati sotto le barre dell'editor.

### 3. Responsive e Mobile Experience
- Layout verificato automaticamente su **568×320, 667×375, 915×412, 1024×768, 390×844 e 768×1024**: nessun pulsante tagliato, sovrapposto o fuori schermo.
- HUD touch adattivo: su tablet e schermi alti i blocchi salute/arma restano nelle zone superiori, mai sotto i pollici.
- **Portrait nei menu**: il menu è completamente usabile in verticale (logo, CTA, impostazioni, footer). In gameplay il portrait mostra la schermata «Ruota il dispositivo» e mette in pausa; ruotando si riprende.
- **Safe area / notch** (`env(safe-area-inset-*)`) rispettata da HUD, editor e controlli; `viewport-fit=cover`.
- **Fullscreen dedicato**: pulsante nell'HUD touch, in menu e in pausa; Fullscreen API standard + WebKit, orientation lock e **fallback pseudo-fullscreen** quando l'API viene rifiutata o non esiste.
- **Protezione zoom/scroll/selezione/menu contestuali** solo durante il gameplay (`html.is-playing`): wheel, doppio tap/click, pinch, gesture Safari, `Ctrl+wheel`, `contextmenu`, `selectstart`, `dragstart`. In menu, pausa, game over e impostazioni i gesti nativi e lo zoom di accessibilità restano attivi (viewport meta rilassato).

### 4. Funzionalità da FPS professionale
- **Menu Impostazioni completo** (da menu e pausa): Controlli, Grafica, Audio, Mirino & HUD.
- **Mirino personalizzabile**: 4 forme (Croce, Punto, Cerchio, Chevron), 6 colori rapidi + selettore colore libero, dimensione (0.6×–1.8×) e opacità, con anteprima live.
- **Hit confirmation e danno inflitto**: hitmarker potenziato (normale / critico / eliminazione con anello), **numeri danno fluttuanti** proiettati dal punto d'impatto, contatori colpi/critici/danno.
- **Kill feed** con arma, nemico, badge CRIT, moltiplicatore combo e punteggio.
- **Statistiche partita**: colpi sparati, colpi a segno, precisione, danno inflitto, eliminazioni, critici, combo massima e tempo.
- **Schermata risultati** (livello completato e game over) con precisione, eliminazioni, critici/combo e tempo di completamento.
- **Animazioni di eliminazione**: pop, rotazione e dissolvenza in cenere dei nemici + esplosione, detriti e onda d'urto.
- **Audio procedurale spazializzato** (pan e attenuazione rispetto a posizione e orientamento del giocatore) con SFX differenziati per le tre armi, ricarica, otturatore, nemici, impatti, UI, fanfara di livello completato.
- **Vibrazione aptica** su mobile quando supportata (`navigator.vibrate`), con pattern distinti per sparo, colpo, eliminazione, danno, scatto e livello completato, disattivabile dalle impostazioni.
- **Pausa, ripresa e riavvio immediato** (anche durante il tutorial), pausa automatica su cambio scheda, sospensione, perdita di pointer lock e portrait.
- **Tutorial interattivo iniziale**: 7 passi guidati (movimento, visuale, fuoco su un bersaglio, cambio arma, mira, ricarica, scatto) che avanzano solo eseguendo davvero l'azione, con anello di evidenziazione sul controllo, varianti desktop e touch, pulsante SALTA e possibilità di rigiocarlo da Impostazioni.
- **Transizioni curate** tra menu, livelli e modalità (veil animato con titolo del settore) e animazioni d'ingresso di pannelli e HUD.

### 5. Qualità e rifinitura
- **Qualità grafiche selezionabili**: `AUTO` (adattiva, default), `LOW`, `MEDIUM`, `HIGH`, `ULTRA` — cambiano DPR, ombre, bloom, densità effetti e frequenza di aggiornamento ombre.
- **Salvataggio persistente** di progressi campagna, record Arena, impostazioni (`cinderfall.settings.v2`, con migrazione automatica da v1) e layout HUD (`cinderfall.layout.v1`).
- **Gestione offline/sospensione**: eventi `offline`/`online` con banner e stato di rete (il gioco resta pienamente funzionante in locale), `visibilitychange`, `pagehide`, `beforeunload`, Page Lifecycle `freeze`/`resume`, con rilascio degli input e sospensione dell'audio.
- **Audio mix**: volumi separati per generale, musica ed effetti.

---

## Modalità di gioco (invariate e compatibili)

### Campagna Procedurale
- **Livelli generati proceduralmente** con seed deterministico: griglia 15×15 (17×17 nei livelli boss), stanze di partenza/uscita, camere di combattimento, sale opzionali, corridoi MST + anelli extra, **coperture tattiche** validate con BFS.
- **Quattro temi ciclici**: Fonderia d'Ossidiana (ember), Cripta Glaciale (frost), Rovine di Giada (verdant), Cittadella del Vuoto (void). Ogni tema cambia cielo, luci, nebbia, materiali, portale, bracieri e VFX.
- **Boss ogni 4 livelli** (livello ≥ 4 e multiplo di 4): **Colosso Alfa** con barra salute dedicata.
- **Portale d'uscita** attivato dopo aver eliminato tutti i gruppi di nemici; obiettivo HUD con freccia e distanza.
- **Autosave e checkpoint**: livello, seed, punteggio totale, kill, boss sconfitti e record per settore. Alla morte si riprende dal checkpoint del livello; ricaricando la pagina il menu propone **CONTINUA · LIV. XX**.
- **Bonus settore** (`300 × livello`) e riepilogo con nuovo record, precisione, critici/combo e tempo.

### Arena Infinita
- Ondate illimitate con scaling crescente (testato fino a ondata 40), Colosso Alfa alle ondate multiple di 5, bonus di fine ondata, cura e ricarica della Shotgun, record persistenti.

### Tre armi, tre stili (tutte sbloccate)
| Arma | Modello | Danno | Cadenza | Caricatore | Note |
| --- | --- | --- | --- | --- | --- |
| **AR-9 Assault Rifle** | `weapon_assault.glb` | 16 | 0.086 s (auto) | 32 | Ricarica 1.05 s, rinculo contenuto, fuoco continuo. |
| **SG-12 Shotgun** | `weapon_shotgun.glb` | 8 × 13 | 0.6 s | 6 | 8 pallettoni, falloff 8→28 m, rigenera 1 colpo ogni 2.85 s, auto-switch all'Assault se esaurita. |
| **SR-7 Sniper Rifle** | `weapon_sniper.glb` | 115 (crit ×2.5) | 1.05 s | 5 | Ottica 4.5× (FOV 26°), perfora 1 nemico extra (75% danno), otturatore animato, ricarica 1.6 s. |

Cambio immediato con `1` `2` `3`, `Q`, rotellina (desktop) o tasto `ARMA` (touch).

---

## Avvio rapido

Requisiti: Node.js 20+ (testato con Node 22) e un browser WebGL2.

```bash
npm install
npm run dev
```

Apri `http://localhost:5173`. Per provarlo da smartphone sulla stessa rete, usa l'indirizzo LAN mostrato da Vite.

```bash
npm run build
npm run preview   # http://localhost:4173
```

Il build è interamente statico (`dist/`), pubblicabile su qualsiasi hosting (Netlify, Vercel, GitHub Pages, Nginx…).

---

## Comandi

### Desktop

| Azione | Tasto |
| --- | --- |
| Movimento | `W` `A` `S` `D` o frecce |
| Mira / rotazione | Mouse (pointer lock raw con fallback) |
| Spara | Tasto sinistro (tieni premuto; puoi ruotare la visuale contemporaneamente) |
| Mira precisa / ottica sniper | Tasto destro (tieni premuto) |
| Scatto evasivo | `Shift` |
| Salto | `Spazio` |
| Assault / Shotgun / Sniper | `1` / `2` / `3` |
| Cambia arma ciclicamente | `Q` o rotellina |
| Ricarica | `R` |
| Pausa / riprendi | `Esc` |
| Muto audio | `M` |
| Avvia campagna / livello successivo / ricomincia | `Invio` |
| Mostra/nascondi FPS | `F3` o `?debug=1` (oppure Impostazioni → Mostra contatore FPS) |

### Touch (smartphone/tablet in landscape)

- **Stick sinistro**: movimento (dead zone e knob analogico scalabile).
- **Trascina sull'area di visuale**: mira, anche con un altro dito su FUOCO/MIRA.
- **FUOCO**: spara finché premuto (indipendente dalle altre dita).
- **MIRA**: mira precisa / ottica sniper 4.5×.
- **SCATTO**, **SALTO**, **RICARICA**: azioni rapide.
- **ARMA**: alterna Assault → Shotgun → Sniper (l'etichetta mostra l'arma successiva).
- **Fullscreen** (in alto a destra), **Audio**, **Pausa**.
- Tutti i controlli sono riposizionabili, ridimensionabili, resi trasparenti o nascosti dall'editor HUD.

---

## Direzione artistica

- **Quattro ambientazioni**: Fonderia d'Ossidiana, Cripta Glaciale, Rovine di Giada, Cittadella del Vuoto.
- **Kit modulare da Blender**: 20 moduli low-poly istanziati (pavimenti, muri, pilastri, coperture, cristalli, bracieri, rovine, pad, portale).
- **Arena «La Crucible»** e cielo procedurale (nebula, aurore, pianeta con anelli, luna, stelle, mare di nubi ardenti).
- **Armi in prima persona** con sway, bob, rinculo, ricarica, cambio arma, mira e otturatore animato.
- **Post-processing**: linear HDR → UnrealBloom a risoluzione ridotta → shader finale ACES + grading + aberrazione + vignettatura + grana → anti-aliasing luma-aware dedicato.

---

## Pipeline Blender

Sorgenti in `tools/blender/` (script Python deterministici, Blender 5.3) e `.blend` editabili in `tools/blender/source/`.

| Asset | Sorgente | Export | Note |
| --- | --- | --- | --- |
| Arena completa | `arena.py` | `arena.glb` | ~23.500 triangoli, 10 mesh |
| Kit livelli | `level_kit.py` | `level_kit.glb` | 20 moduli, 3.802 triangoli unici (~302 KB) |
| Armi | `weapons.py` | `weapon_assault.glb`, `weapon_shotgun.glb`, `weapon_sniper.glb` | empty `Muzzle` e `BoltHandle` (sniper) |
| Nemici | `enemies.py` | `enemy_stalker.glb`, `enemy_warden.glb`, `enemy_colossus.glb` | gerarchie animate via codice |
| Isole volanti | `sky_islands.py` | `sky_islands.glb` | 6 isole con rovine e cristalli |

```powershell
$b = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
foreach ($s in 'arena.py','level_kit.py','weapons.py','enemies.py','sky_islands.py') {
  & $b --background --factory-startup --python "tools\blender\$s"
}
```

---

## Architettura del progetto

```text
index.html                  Markup: loading, menu, HUD, scope, touch controls, settings, layout editor, tutorial, overlay
src/
  main.ts                   Bootstrap, binding azioni UI (campagna/arena/impostazioni/tutorial/layout), hook debug
  style.css                 Design system, HUD desktop/mobile, crosshair, settings, editor, tutorial, transizioni
  game/
    config.ts               Costanti, 3 armi, nemici, arena, Settings v2, storage keys
    layout.ts               Modello layout touch: 7 controlli, preset, sanitizzazione, geometria responsive
    balance.ts              Ondate, scaling, combo, punteggi, bonus settore
    math.ts                 Utility matematiche, raycast, collisioni
    storage.ts              Persistenza settings (migrazione v1→v2), layout, record, campagna
    assets.ts               Caricamento GLB, texture procedurali, tuning materiali
    collision.ts            CollisionWorld: ArenaCollision / LevelCollision
    World.ts                Cielo, pianeta, luci, arena, portali, bracieri, temi
    Player.ts               Movimento, dash, salto, telecamera, danni, FOV per arma
    Weapons.ts              3 armi: munizioni, ricarica/rigenerazione, spread, viewmodel, scope, bolt
    Enemies.ts              AI, animazioni, spawn, flow field, collisioni, animazione di eliminazione
    Projectiles.ts          Sfere infuocate nemiche con pooling
    Pickups.ts              Cristalli di cura con fisica, magnete, pooling
    Effects.ts              Particelle GPU, travi, onde d'urto, sprite, detriti, bracieri a tema
    AudioEngine.ts          Web Audio: musica adattiva, mix a volumi, SFX spazializzati
    Input.ts                Mouse raw + fallback, Touch Events multi-dito, zoom guard, modello look puro
    LayoutController.ts     Applicazione layout sicuro + editor WYSIWYG (drag, slider, preset, autosave)
    UI.ts                   HUD cachato, crosshair, kill feed, numeri danno, settings, tutorial, transizioni
    Game.ts                 Orchestrazione: loop, campagne/arena, tutorial, statistiche, qualità, lifecycle
    level/
      types.ts, themes.ts, generator.ts, nav.ts, LevelRuntime.ts
tests/                      Vitest: balance, math, storage+campagna+layout, input/look, generatore/nav
tools/blender/              Script e sorgenti Blender
tools/*.mjs                 QA end-to-end, bot, performance, screenshot (Playwright)
public/assets/models/       GLB esportati da Blender
```

### Scelte tecniche chiave

- **Input indipendenti**: canali separati per mouse e per ogni dito (`stickTouchId`, `lookTouchId`, `fireTouchId`, `aimTouchId`, `tapTouches`); `firing`/`aiming` sono la combinazione dei rispettivi canali. Nessun input può sovrascrivere o cancellare un altro.
- **Layout normalizzato**: ogni controllo salva centro `(x, y)` in 0..1 nell'area sicura, scala, opacità e visibilità; il controller calcola dimensioni responsive (clamp tra telefoni piccoli e tablet) e posizioni in pixel, ricalcolandole a ogni resize/rotazione.
- **Hit detection** a hitscan con `CollisionWorld.raycast` e perforazione sniper; numeri danno proiettati in viewport.
- **Generatore**: stanze + MST + loop, coperture rule-based validate BFS, flow field multi-sorgente, raycast DDA.
- **Zero dipendenze runtime oltre Three.js**; texture, audio e shader generati a runtime.

---

## Prestazioni e qualità

`AUTO` resta il default: rileva la GPU, sceglie il preset e riduce dinamicamente la risoluzione (e infine il bloom) se gli FPS medi scendono sotto 50. `LOW`, `MEDIUM`, `HIGH` e `ULTRA` forzano il preset scelto.

### Misure reali (Chromium headless, Windows)

Ambiente: **Intel UHD Graphics (ANGLE D3D11)**, viewport 1600×900, DPR 1, preset `AUTO` (Medium, DPR ~0.80, adaptiveStep 1). `npm run qa:perf`:

| Scenario | RAF medio | Mediana frame | P95 |
| --- | --- | --- | --- |
| Arena, 8 nemici attivi, senza fuoco | 64.6 fps | 13.9 ms | 20.9 ms |
| Arena, Assault in fuoco continuo | 58.7 fps | 14.0 ms | 21.2 ms |
| Arena, Shotgun in fuoco | 63.0 fps | 14.0 ms | 20.9 ms |
| Arena, Sniper in ottica (FOV 26°) | 65.6 fps | 13.9 ms | 21.0 ms |
| Campagna Liv. 1 (Ember), Assault in fuoco | 79.6 fps | 13.8 ms | 14.3 ms |
| Campagna Liv. 4 (Vuoto, boss), Assault in fuoco | 79.0 fps | 13.8 ms | 14.1 ms |

- **Bot campagna** (`npm run qa:bot`, 1440×810): livelli 1→4 completati incluso il **Colosso Alfa** in 70,8 s, 0 morti, 0 errori console, 14.565 punti, 1 boss sconfitto, tutte e 3 le armi usate.
- **Emulazione mobile** (915×412, DPR 2.5, touch, `AUTO` → Medium): campione RAF ~145 fps sul medesimo hardware; layout verificato da 568×320 a 1024×768.

> I valori dipendono da GPU, CPU, refresh e carico del sistema.

---

## Test e QA

```bash
npm run verify            # typecheck + 46 test unitari + build
npm test                  # Vitest (5 file: balance, math, storage/layout, input/look, level/nav)
```

Avvia prima il server (`npm run dev`), poi in un altro terminale:

```bash
npm run test:e2e          # 138 controlli desktop
npm run test:e2e:mobile   # 94 controlli mobile/touch + audit 667x375, 568x320, tablet, portrait
npm run qa:bot            # bot campagna 1→4 + boss (BOT_MODE=arena per l'Arena, BOT_MS per la durata)
npm run qa:perf           # RAF/fps: Arena (3 armi + scope) e Campagna (Liv. 1 e 4)
npm run qa:shots          # screenshot in .shots/
npm run qa:gallery        # rigenera docs/screenshots/
```

Copertura principale:
- **Unitari (46)**: generatore/nav (24 livelli × 4 seed), ondate/scaling/combo/punteggi, storage settings v2 + migrazione v1 + clamp, layout HUD (preset, sanitizzazione, persistenza, geometria responsive), modello look (sensibilità separate, inversione Y, accelerazione, mira), armi/temi/boss.
- **E2E desktop (138)**: menu accessibile e zoom nativo fuori dal gioco; impostazioni complete (sensibilità, accelerazione, invert Y, volumi, qualità Auto/Low/Medium/High/Ultra, mirino con anteprima); editor HUD (drag, slider, nascondi, preset, reset, autosave, persistenza al reload); tutorial interattivo completo con input reali; campagna (movimento, fuoco, ricarica, numeri danno, kill feed, statistiche/precisione, portale, livello completato, livello successivo, reload, checkpoint, morte/retry, boss); pausa, fullscreen, zoom guard, offline/online, sospensione; Arena (fuoco continuo + rotazione camera, 3 armi, ottica, perforazione, salto, scatto, game over/record/retry, ondata 2).
- **E2E mobile (94)**: tutorial touch completo con gesti reali; **FUOCO tenuto + look drag con secondo dito**; indipendenza del rilascio dei singoli touch; **3 dita** stick + look + fuoco; MIRA + FUOCO in contemporanea; SALTO, RICARICA, ARMA, SCATTO; impostazioni, qualità e mirino; editor HUD con drag touch, slider, preset, reset e autosave; fullscreen nativo e pseudo-fullscreen; zoom/scroll/selezione/menu contestuali bloccati solo in gioco; vibrazione aptica; pausa, sospensione, offline, game over/retry; audit layout 915×412, 667×375, 568×320, 1024×768; portrait menu usabile e guard solo in gameplay.

Gli script cercano Chrome in `C:\Program Files\Google\Chrome\Application\chrome.exe`; imposta `CHROME_PATH` per un percorso diverso. Base URL `http://127.0.0.1:5173`.

---

## Note e compatibilità

- Richiede **WebGL2** (Three.js r187). Browser consigliati: Chrome/Edge recenti, Firefox, Safari 16+.
- Su iOS il fullscreen e il landscape lock possono essere ignorati: il gioco usa il fallback pseudo-fullscreen; la vibrazione aptica non è disponibile (nessun errore).
- L'audio parte al primo gesto dell'utente (policy di autoplay).
- Il pointer lock viene richiesto all'avvio di una run (nel tutorial desktop si usa il fallback senza lock per lasciare cliccabile il pulsante SALTA).
- Storage: `cinderfall.settings.v2`, `cinderfall.layout.v1`, `cinderfall.campaign.v1`, `cinderfall.records.v1`; le vecchie impostazioni `cinderfall.settings.v1` vengono migrate automaticamente.
- La lingua dell'interfaccia è l'italiano.

## Crediti e licenze

- **Codice, game design, UI, shader, asset 3D**: realizzati per questo progetto.
- **Three.js** — MIT License.
- **Oxanium** e **Rajdhani** (Google Fonts via `@fontsource`) — SIL Open Font License 1.1.
- **Blender** — strumento di modellazione/esportazione (GPL); i file `.blend`/`.glb` generati sono arte originale del progetto.
- **Playwright / Vite / Vitest / TypeScript** — strumenti di sviluppo (licenze rispettive).
