# RS01 — granica autosave

Lokalny dowód dla RS01 / M1-06. Testy używają zegara Vitest i repozytorium IndexedDB testowego; nie mierzą czasu ściennego ani wydajności. Zapis jest potwierdzony dopiero po zakończeniu transakcji.

- **Data:** 2026-12-18
- **Środowisko:** Node 22; pnpm 9; Vitest 5.1.2
- **Dane:** syntetyczne projekty, bez kont i usług zewnętrznych
- **Testy:** `apps/web/src/storage/storage.test.ts` — RS01 autosave boundary

## Wyniki

- Domyślna bezczynność: brak zapisu w 499 ms, commit dokładnie po 500 ms. Nowa edycja po 400 ms przesuwa termin o kolejne 500 ms; zapisuje się najnowszy dokument.
- Ciągła edycja: edycje co 400 ms kończą się w 4 800 ms. Zapis próbuje się w 5 000 ms, przed terminem debounce 5 300 ms. Później nie występuje drugi zapis.
- Wolny commit: V2 zaczyna zapis po 500 ms. Edycje do V5 podczas trwania commitu pozostają brudne. Zakończenie zapisu V2 nie oznacza V5 jako czystego; pojedynczy zapis w kolejce używa najnowszego V5 i bazowej rewizji 2. Dopiero jego ukończenie ustawia stan czysty przy rewizji 3.
- Błąd i konflikt: błąd limitu miejsca oraz konflikt drugiej karty zachowują lokalny dokument jako brudny; ręczna ponowna próba po błędzie zapisuje dokument.
- Jawny zapis pozostaje natychmiastowy. Przy wyłączonym autosave przycisk „Zapisz” utrwala zmianę i historię.

## Powtórzenie i checki

Z korzenia repozytorium:

```sh
pnpm run typecheck
pnpm --filter web exec vitest run src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx
pnpm --filter web run build
```

Weryfikacja z 2026-12-18: typecheck PASS; build PASS (ostrzeżenie Vite o chunku powyżej 500 kB); 54 testy web PASS. Vitest wypisał ostrzeżenia React `act(...)` w testach edytora, ale nie zakończyły one testów błędem. Osobne przebiegi Chromium M1-12, RS03 i RS04 PASS; szczegóły są w ich raportach. M1-12 pozostaje otwarte do bramki K11/CI lub zatwierdzonego odstępstwa.
