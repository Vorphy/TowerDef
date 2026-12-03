# TowerDef

Przeglądarkowy tower defense z łączeniem klejnotów. Lekki, nastawiony na tysiące wrogów i pocisków.

**Zagraj:** https://vorphy.github.io/TowerDef/

## Uruchomienie lokalnie

```bash
npm install
npm run dev      # serwer deweloperski z hot reload
npm test         # testy logiki
npm run build    # paczka produkcyjna do dist/
```

## Struktura

- `src/core/` – logika gry (bez renderera, testowalna)
- `src/render/` – rysowanie (PixiJS)
- `docs/PLAN.md` – plan produkcji

## Podziękowania

Współczynniki łączenia klejnotów pochodzą z projektu
[gemforce](https://github.com/gemforce-team/gemforce) (licencja MIT).
