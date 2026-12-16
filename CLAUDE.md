# TowerDef — kontekst projektu dla Claude

Ten plik jest pamięcią projektu. Wczytuje się automatycznie w każdej sesji Claude Code
w tym repo, na każdym komputerze. **Aktualizuj go**, gdy zapadnie nowa decyzja albo zmieni się sposób pracy.

## O projekcie
- Wspólny projekt z właścicielem repo (GitHub: Vorphy): **własna gra tower defense z łączeniem klejnotów**, inspirowana ulubioną grą użytkownika, GemCraftem.
- Gra: https://towerdef.jgd.waw.pl (własny serwer, od 16.12.2026; po pushu na `main` aktualizuje się sama w kilka minut, stary adres na GitHub Pages przekierowuje) · Repo: https://github.com/Vorphy/TowerDef
- **Plan i postęp:** `docs/PLAN.md`. Etapy odhaczamy tam. Przed pracą sprawdź, który etap jest następny.

## Stan prac (aktualizuj na koniec każdej sesji)
**Ostatnia sesja: 2026-12-03/04.** Etapy 0–4 zrobione i wdrożone (szkielet, pętla i fale, wieże i pociski, ekwipunek i łączenie z efektami, pomoc i ściąga, wydajność).

**Następny krok: etap 5** (pułapki, ściany i labirynt, wzmacniacze, nowe typy wrogów). Zacznij od zapytania, czy użytkownik ma uwagi po graniu.

**Otwarte sprawy:**
- Użytkownik miał sprawdzić u siebie (prawdziwe GPU) `?bench` i `?bench=20000&grade=25` przy x9 i podać FPS oraz czasy z HUD. Zapytaj o wyniki. Jeśli FPS < 60, najpierw zajmij się ruchem wrogów (`Enemies.move` / `PathMap.locate`), bo to najdroższa część symulacji.
- Balans: czysto czerwony, niebieski i pomarańczowy przegrywają z botem (wymagają mieszania). To świadome, ale do przejrzenia w etapie 9. Bazowe staty g1 i wzrost fal są robocze.
- Drobne: git ostrzega o LF→CRLF. Można dodać `.gitattributes` (`* text=auto eol=lf`).

## Decyzje (nie zmieniać bez pytania)
- **Lekka gra w przeglądarce na GitHub Pages**, nastawiona na bardzo dużo wrogów i pocisków oraz ogromne wartości przy wysokich poziomach wież.
- **Stack:** TypeScript + PixiJS 8 + Vite + Vitest. Go/C++ rozważone i odrzucone (WASM Go za ciężki, C++ za wolny w rozwoju). Ewentualnie później gorąca pętla do WASM.
- **Współczynniki łączenia klejnotów są z GemCrafta** (przez projekt gemforce, MIT, `include/gem_stats.h`). Użytkownik chce się na nich opierać. Bazowe statystyki g1 są nasze, do strojenia.
- **Grafika na razie najprostsza** (kształty i kolory). Motyw i oprawa później (etap 8). Użytkownik rzucił pomysł Star Wars: to cudza marka, więc jeśli kosmos, to **własna** space opera.
- **Kalkulator klejnotów** ma być dodatkiem dostępnym dla gracza: w grze i pod `/calc` (etap 6).
- **Instrukcja gry i ściąga skrótów** są w grze (H / ?). Ściąga jest generowana z `src/render/keys.ts`, więc każdy nowy skrót dopisuj tam.

## Zasady dotyczące cudzej własności
- Mechaniki i wzory są OK. **Nie kopiujemy** grafiki, muzyki, map, nazw, fabuły ani wyglądu GemCrafta czy innych gier i franczyz.
- `reference/` (sklonowane gemforce i ndongmo/Gemcraft-game) jest **tylko lokalnie** i w `.gitignore`. Nie commitować. Gemcraft-game ma fonty i muzykę niewiadomego pochodzenia, więc nie bierzemy z niego zasobów. Na nowym komputerze, jeśli potrzeba:
  `git clone https://github.com/gemforce-team/gemforce reference/gemforce`

## Sposób pracy z użytkownikiem
- Rozmawiamy **po polsku**, zwięźle. Użytkownik testuje grę na towerdef.jgd.waw.pl i daje feedback.
- Pracujemy **etapami z PLAN.md**. Po etapie: testy, build, sprawdzenie zrzutem ekranu, commit, push (wdrożenie idzie automatycznie), krótkie podsumowanie i pytanie o następny etap.
- Commity i push na `main` po każdym etapie lub poprawce są uzgodnione.
- Prośby typu „zapamiętaj, żebyśmy dodali X” trafiają do `docs/PLAN.md` (do właściwego etapu) i, jeśli to decyzja, także tutaj.

## Architektura
- `src/core/` to **czysta logika** bez renderera, testowalna w Node:
  - `gems.ts`: klejnoty, współczynniki łączenia, `combine`
  - `game.ts`: stan gry, akcje gracza (zwracają `string | null` jako błąd dla UI), efekty, symulacja
  - `enemies.ts`, `projectiles.ts`: **SoA** w tablicach typowanych, usuwanie przez swap-remove. Indeksy się przesuwają, więc trwały identyfikator wroga to `id`, a lookup idzie przez `indexOf(id, hint)`.
  - `map.ts`: ścieżka jako łamana, `locate` w O(1). `waves.ts`: fale z wykładniczym wzrostem. `loop.ts`: stały krok 60 Hz, prędkość = więcej kroków.
  - Symulacja jest **deterministyczna** (RNG mulberry32 z ziarna w configu).
  - `grid.ts`: siatka przestrzenna przebudowywana co krok. Celowanie i łańcuch idą przez nią, nigdy pętlą po wszystkich wrogach.
  - Wydajność: wieża trzyma cel (ponowny wybór co `RETARGET_INTERVAL`). Powyżej `MAX_SHOTS_PER_SECOND` pocisk ma `mult` > 1, więc efekty „za trafienie” mnóż przez `mult`.
- `src/render/` to PixiJS i HTML:
  - `view.ts`: wrogowie i pociski przez `ParticleContainer`
  - `hud.ts`, `controls.ts`: panel boczny w HTML
  - `keys.ts`: jedna lista skrótów
  - `help.ts`: okno pomocy
- `src/data/*.json`: mapa, fale, parametry (koszty, mana). **Balans zmieniamy w danych, nie w kodzie.**

## Komendy
- `npm run dev`: serwer deweloperski · `npm test`: testy · `npm run build`: build (tsc + vite)
- `npm run balance`: bot-gracz rozgrywa mapę każdym kolorem na 5 ziarnach losowości i wypisuje wygrane. Używaj po zmianach balansu. Pojedyncza gra bota jest chaotyczna, więc patrz na sumę.
- `npm run bench`: benchmark symulacji (ms na krok), sceny z `src/core/benchScene.ts`. Uruchom przed i po zmianach wydajności.
- Parametry URL do testów: `?demo` (gotowe wieże), `?stress=N` (N wrogów), `?bench=N&towers=T&grade=G` (scena wydajności), `?debug` (Shift+klik zadaje obrażenia). Przy nich pomoc nie otwiera się sama. HUD pokazuje FPS i czas symulacji oraz rysowania.
- Zrzut ekranu bez przeglądarki (Windows): `npx vite preview --port 4173`, potem Edge headless:
  `msedge --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --window-size=1366,768 --virtual-time-budget=6000 --screenshot=plik.png "http://localhost:4173/TowerDef/?demo"`
  Uwaga: headless prawie nie przesuwa czasu gry, więc do podglądu rozgrywki używaj `?demo&stress=N`.

## Pułapki, na które już wpadliśmy
- `display` w CSS nadpisuje atrybut `hidden`. Globalna reguła `[hidden] { display: none !important; }` musi zostać.
- Nasłuchy na `window` przy restarcie gry: każdy komponent ma `destroy()` z `AbortController`.
- GitHub Pages: źródło musi być ustawione na **GitHub Actions** (już jest).
- `rtk` (proxy CLI) czasem nie parsuje wyjścia vitest. Wtedy `rtk proxy npx vitest run`.
- Długie skrypty Pythona w heredoc w Git Bash potrafią się wysypać na cudzysłowach. Wtedy zapisz skrypt do pliku w scratchpadzie i uruchom `python -I plik.py`.
- W headless Edge `performance.now()` stoi w miejscu, więc liczniki ms w HUD pokazują 0. Na zrzutach patrz na FPS.
