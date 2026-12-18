# RS05 — ograniczona historia i przerwana kompakcja

Lokalny dowód dla retencji historii RS05. Kompakcja mierzy pełny rekord JSON w UTF-8, zachowuje wszystkie nazwane punkty i usuwa najstarsze wpisy `past`, a następnie `future`, aż rekord mieści się w limicie. Jeśli same nazwane punkty przekraczają budżet, zapis kończy się `QUOTA_EXCEEDED`; nie usuwa punktu. Rekord historii i dokument są zapisane w tej samej transakcji IndexedDB.

- **Gałąź:** `fix/recovery-ci`
- **Baza:** `11226f6`
- **Dane:** syntetyczne lokalne projekty; bez kont i usług zewnętrznych
- **Artefakty:** [raport Chromium](rs05-report.json), [skrypt odtwarzający](playwright.mjs)

## Wynik Chromium

Wymuszona kompakcja sześciu rewizji przy limicie 3300 B zachowała oba przypięte punkty, najnowszy wpis historii `past` i 70 bajtów PNG. Wartość historii w raporcie ma 3115 B.

Test przerwał transakcję przez `transaction.abort()`. Repozytorium zwróciło `TRANSACTION_ABORTED`; surowe rekordy projektów, historii, checkpointów i zasobów były równe przed i po przerwaniu. Ponowne otwarcie pokazało rewizję 2 i oryginalne bajty PNG. Ponowiony zapis zakończył się poprawnie.

UI wyświetliło oba nazwane punkty. Otwarcie najstarszego jako kopii utworzyło projekt rewizji 1 z węzłem obrazu i assetem o tych samych bajtach co źródłowy PNG. Projekt źródłowy pozostał bez zmian.

Poprzedni błąd w skrypcie był nietrafionym lokatorem: oczekiwał, że bieżący węzeł źródła będzie nazwany `Obraz źródłowy`, choć fixture zmienia jego nazwę na `Edycja 6`. Ten pierwszy lokator sprawdza teraz bieżącą nazwę. Sprawdzenie `Obraz źródłowy` pozostało dla kopii najstarszego punktu, gdzie ta nazwa faktycznie występuje.

## Powtórzenie

```sh
pnpm --filter web run build
node docs/production-plan/evidence/RS05/playwright.mjs
pnpm --filter web exec vitest run src/storage/storage.test.ts
```

Raport zapisuje wersję Chromium i wynik każdego kroku. Można podać własny plik Chromium przez `CHROMIUM_PATH`.

## Zakres

Jest to lokalny dowód RS05, nie zamyka etapu M1-12 ani bramki CI. Dwa zmienione pliki pomiarów parity C1-04 i M1-04 są wcześniejszymi, niezależnymi zmianami i nie należą do tego dowodu.
