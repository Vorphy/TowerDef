# Plan produkcji — TowerDef

Tower defense z łączeniem klejnotów. Lekka gra w przeglądarce (github.io), nastawiona na
bardzo dużo wrogów i pocisków oraz ogromne wartości przy wysokich poziomach.

**Stack:** TypeScript · PixiJS 8 (WebGL/WebGPU) · Vite · Vitest · GitHub Actions → GitHub Pages.

**Zasady architektury**
- Logika gry (`src/core`) jest czysta: nie zna renderera i da się ją testować bez przeglądarki.
- Encje (wrogowie, pociski) trzymamy w tablicach typowanych (SoA) z pulami. W trakcie gry nie tworzymy nowych obiektów.
- Symulacja ma stały krok (np. 60 Hz), a rysowanie jest od niej oddzielone. Dzięki temu przyspieszenie x2/x3/x9 nic nie psuje.
- Celowanie i kolizje idą przez siatkę przestrzenną, bez sprawdzania każdego z każdym (O(n²)).
- Liczby to `number` (float64, do ~1e308). Jeśli to nie wystarczy, przechodzimy na `break_infinity.js`.
- Balans (współczynniki, koszty, fale) jest w plikach danych, a nie rozsiany po kodzie.

---

## Etap 0 — Szkielet ✅
- [x] Repo, Vite + TS + PixiJS, publikacja na Pages przez Actions
- [x] Moduł łączenia klejnotów ze współczynnikami gemforce + testy

## Etap 1 — Pętla gry i wrogowie ✅
- [x] Mapa na siatce, wczytywana z JSON (ścieżka, start, cel)
- [x] Pętla ze stałym krokiem i przyspieszeniem x1/x3/x9 oraz pauzą
- [x] Wrogowie w SoA: ruch po ścieżce, HP, pancerz, prędkość
- [x] Fale: definicje w JSON, licznik, przycisk „wezwij falę wcześniej" z bonusem
- [x] Cel (rdzeń) z pulą many. Wróg, który dojdzie do celu, zabiera manę.

**Gotowe, gdy:** fale wrogów przechodzą przez mapę, a mana spada.

Tymczasowo, do etapu 2: kliknięcie zadaje obrażenia obszarowe (debug). `?stress=N` rozstawia N wrogów.

## Etap 2 — Wieże, klejnoty, pociski ✅
- [x] Budowa wieży na polu (koszt w manie)
- [x] Tworzenie klejnotu g1 wybranego koloru i wkładanie go do wieży
- [x] Celowanie: najbliżej celu / najwięcej HP / najmniej HP / najszybszy
- [x] Pociski z puli, obrażenia min–max, trafienia krytyczne
- [x] Mana za zabicie wroga i pasywny przyrost

**Gotowe, gdy:** da się wygrać lub przegrać prostą mapę.

Balans sprawdzony botem: prosty bot z 4–8 wieżami wygrywa 30 fal z niewielkim zapasem.

## Etap 3 — Łączenie i efekty klejnotów ✅
- [x] Ekwipunek (sloty), przeciąganie klejnotów, łączenie dwóch w jeden
- [x] Ulepszanie klejnotu w wieży (łączenie z kopią), zrobione w etapie 2
- [x] Efekty kolorów: krytyk, trucizna, spowolnienie, łańcuch, wysysanie many, zdzieranie pancerza, bloodbound
- [x] Klejnoty mieszane (kilka efektów naraz)
- [x] Panel ze statystykami klejnotu po najechaniu myszą
- [x] **Instrukcja gry:** okno „Jak grać” (zasady: mana jako waluta i życie, wieże, klejnoty, łączenie, fale, odsyłanie wrogów). Pokazywana przy pierwszym uruchomieniu, potem pod przyciskiem „?”.
- [x] **Ściąga skrótów klawiszowych:** nakładka pod klawiszem H / ?, generowana z jednej listy skrótów w kodzie, żeby zawsze była aktualna.

Balans według bota (jeden kolor, 6 wież): żółty, zielony, fioletowy i czarny wygrywają. Czerwony, niebieski i pomarańczowy w czystej postaci przegrywają przy falach 25–30, więc trzeba je mieszać. Do dostrojenia w etapie 9.

## Etap 4 — Skala i wydajność ✅
- [x] Siatka przestrzenna do celowania i łańcucha, plus pamięć celu wieży (ponowny wybór co 0,25 s)
- [x] Rysowanie przez `ParticleContainer`, jedna tekstura dla wrogów i pocisków
- [x] Scena benchmarkowa `?bench=N` i `npm run bench`, licznik FPS oraz czasu symulacji i rysowania w HUD
- [x] Powyżej 10 strzałów/s jeden pocisk niesie kilka strzałów (obrażenia, mana i zdzieranie pancerza ×N)
- [x] Formatowanie dużych liczb (1.2e45, 3.4M)

**Gotowe, gdy:** benchmark utrzymuje 60 FPS na przeciętnym laptopie.

Wyniki symulacji (Node, ms na krok 60 Hz):

| Scena | przed | po |
|---|---|---|
| 10 tys. wrogów, 40 wież g10 | 0,26 | 0,28 |
| 20 tys. wrogów, 60 wież g12 | 0,88 | 1,06 |
| 10 tys. wrogów, 150 wież g20 | 1,83 | 1,04 |
| 20 tys. wrogów, 150 wież g25 | 8,83 | 1,98 |

Przeglądarka (renderer programowy, bez GPU): 10 tys. wrogów i 150 wież, ok. 51 FPS. Dalej najdroższy jest ruch wrogów po ścieżce. Jeśli zabraknie zapasu, to on jest kandydatem do WASM.

## Etap 5 — Zawartość rozgrywki
- [ ] Pułapki na ścieżce (klejnot w pułapce działa inaczej niż w wieży)
- [ ] Ściany i budowanie labiryntu (wyszukiwanie ścieżki A*/BFS po siatce)
- [ ] Wzmacniacze (amplifier) obok wieży: przekazują część statystyk klejnotu
- [ ] Typy wrogów: opancerzony, szybki, z tarczą, latający, boss
- [ ] Rosnąca trudność fal, tryb bez końca

## Etap 6 — Kalkulator klejnotów (dodatek dla gracza)
Dostępny w grze (zakładka/okno) i jako osobna podstrona `/calc`. Korzysta z tego samego `src/core/gems.ts` co gra.
- [ ] **Symulator:** wpisujesz recepturę (np. `((2o+o)+o)+2o` lub drzewko), dostajesz statystyki, koszt w g1 i manie
- [ ] **Porównywarka:** 2–3 receptury obok siebie, wykres wzrostu cechy względem kosztu
- [ ] **Optymalizator:** dla wybranego koloru i cechy (np. leech, kill power) szuka najlepszej receptury o wartości N. Programowanie dynamiczne jak w gemforce, liczone w Web Workerze, żeby nie blokować gry.
- [ ] **Instrukcja krok po kroku:** lista łączeń do wykonania w ekwipunku
- [ ] **„Wykonaj recepturę":** gra sama łączy klejnoty z ekwipunku (jeśli starczy many)
- [ ] Zapis ulubionych receptur, udostępnianie linkiem (receptura w URL)

## Etap 7 — Meta i postęp
- [ ] Mapa świata z wieloma poziomami, odblokowywanie kolejnych
- [ ] Zapis stanu (localStorage + eksport/import do pliku)
- [ ] Drzewko umiejętności / ulepszeń między poziomami
- [ ] Ustawienia trudności, które zmieniają nagrodę

## Etap 8 — Oprawa
- [ ] Wybór motywu (np. własna space opera: kryształy energii zamiast klejnotów, statki zamiast mobów)
- [ ] Grafika (sprite'y, atlas), efekty cząsteczkowe, interfejs
- [ ] Dźwięk i muzyka (własne lub z wolnych licencji: CC0/CC-BY)
- [ ] Własna nazwa gry

## Etap 9 — Balans i wydanie
- [ ] Strojenie współczynników i bazowych statystyk pod własną krzywą trudności
- [ ] Testy z graczami, poprawki
- [ ] Wersja 1.0 na github.io

---

### Zasady dotyczące cudzej własności
- Mechaniki i wzory są w porządku. Nie kopiujemy grafiki, muzyki, map, nazw ani fabuły z GemCrafta ani innych gier.
- Motyw: własny świat. Postacie, nazwy i grafika ze znanych franczyz (np. Star Wars) to cudza własność.
- Repo `reference/` (gemforce, Gemcraft-game) jest tylko lokalnie, w `.gitignore`.
