# RS16 — Awaria widoku

**Baza kodu:** `2fd49c6`. Ponowna weryfikacja 2026-12-19 na gałęzi `t3/finish-rs17-verify-rs14-16` (kod RS16 plus zmiany RS17), Chromium 140.0.7339.16, Playwright 1.55.0.
**Wynik:** błędy panelu (warstwy/biblioteka), inspektora, renderera i całej powłoki są izolowane przez granice błędów React. Wyjątek inspektora nie psuje płótna, warstw ani niezapisanych zmian, a fallback poza uszkodzonym panelem pobiera najnowszą poprawną kopię odzyskiwania (`layouthero-recovery` v1, rewizja 3 z `Frame 1` i `Tekst 1`). Druga awaria otwiera tryb bezpieczny bez pętli restartów (bez przeładowania karty); wyjście z trybu bezpiecznego czyści liczniki i wstrzykniętą awarię.

## Co zmieniono

- `apps/web/src/components/ViewErrorBoundary.tsx` (nowy): klasowa granica błędów z `scope` (`shell` | `panel` | `inspector` | `renderer`), `label`, `onDownloadRecovery`, `onSafeMode`, `onExitSafeMode`, `resetKey`. `componentDidCatch` zapisuje licznik awarii w `sessionStorage`; przy 1. awarii pokazuje fallback z przyciskami `Pobierz kopię odzyskiwania` (albo linkiem do `/projects`, gdy nie ma sesji edytora) i `Spróbuj ponownie`; od 2. awarii renderuje fallback trybu bezpiecznego z `Wyłącz tryb bezpieczny`. Brak automatycznego `location.reload` — brak pętli restartów. `ViewFaultProbe` to deterministyczny punkt wstrzykiwania awarii czytający `sessionStorage["layouthero:view-fault"]` (nic nie rzuca, dopóki test go nie ustawi).
- `apps/web/src/components/viewSafeMode.ts` (nowy): liczniki awarii per scope w `sessionStorage` (`layouthero:view-failures`), próg trybu bezpiecznego 2, `isSafeMode`, `hasAnySafeMode`, `clearViewFailures`.
- `apps/web/src/components/viewFaultInjection.ts` (nowy): `readViewFault`, `setViewFault` dla dowodu i testów.
- `apps/web/src/editor/recoveryDownload.ts` (nowy): przeniesiona z `ProjectDesign.tsx` funkcja `downloadRecovery(session, projectId)` (ten sam format i sprzątanie URL obiektowego); używana zarówno przez pasek zapisu, jak i fallbacki granic.
- `apps/web/src/routes/ProjectDesign.tsx`: przekazuje `onDownloadRecovery={() => downloadRecovery(session, project.opened.projectId)}` do `Design`; usunięta lokalna kopia funkcji.
- `apps/web/src/routes/Design.tsx`: granice wokół panelu lewego (warstwy/biblioteka), inspektora (panel i drawer), biblioteki w drawerze i renderera (`CanvasViewport`). W trybie bezpiecznym: baner `data-testid="safe-mode-banner"`, ukryta zakładka `Library`, wyłączona biblioteka w drawerze; dokument, warstwy, edycja i pobieranie kopii działają dalej.
- `apps/web/src/App.tsx`: granica `shell` wokół `AppContent` oraz `ViewFaultProbe scope="shell"`. Fallback powłoki jest poza uszkodzonym Shell i ma link do `/projects`, gdzie dostępny jest eksport odzyskiwania z IndexedDB.
- `apps/web/src/components/viewFailure.test.tsx` (nowy): 7 testów jednostkowych.
- `docs/production-plan/evidence/RS16/playwright.mjs` (nowy): scenariusz Chromium z wstrzykniętymi awariami.

## Odbiór — wymuś wyjątek inspektora i pobierz najnowszą poprawną kopię

Dowód z [rs16-report.json](./rs16-report.json) (Chromium 140.0.7339.16, Playwright 1.55.0, ponowny bieg 2026-12-19, `ok: true`, 5/5). Projekt `5633bab9-8182-4a6e-8883-21f956c166d1`:

1. Projekt `RS16 View Error`, ramka `Frame 1` zapisana (rewizja 2). Wstrzyknięty `QuotaExceededError` w `IDBObjectStore.put` i dodany `Tekst 1` dają niezapisaną rewizję 3 (`Zapisz` → alert braku miejsca).
2. `inspector-exception-isolated-and-recovery-downloaded` — `sessionStorage["layouthero:view-fault"]="inspector"`, wybór `Frame 1` w warstwach wywołuje wyjątek inspektora. Fallback `data-testid="view-error-inspector"` (`data-safe-mode="false"`) pokazuje „Widok „Inspektor” napotkał błąd.”; płótno (`Design canvas`) nadal widoczne, warstwy `Frame 1` i `Tekst 1` obecne, `Revision 3` bez zmian. Klik `Pobierz kopię odzyskiwania` pobiera plik; [rs16-recovery-export.json](./rs16-recovery-export.json) ma `bundleType: "layouthero-recovery"`, `bundleVersion: 1`, `baseRevision: 2`, `activeSnapshot.source: "unsaved"`, rewizję dokumentu 3 i węzły `Frame 1`, `Tekst 1`; fallback pokazuje status „Pobrano kopię odzyskiwania z bieżącego stanu edytora.” Zrzut: [rs16-inspector-fallback.png](./rs16-inspector-fallback.png).
3. `renderer-exception-isolated` — w osobnej karcie `layouthero:view-fault="renderer"` i zmiana narzędzia wywołują awarię renderera. Fallback `view-error-renderer` zastępuje tylko obszar płótna; warstwa `Frame 1`, panel Inspektora, pasek zapisu i pobieranie kopii odzyskiwania nadal działają.
4. `shell-exception-isolated-and-recovers` — w osobnej karcie `layouthero:view-fault="shell"` i przeładowanie: fallback `view-error-shell` z tekstem „Widok „Powłoka aplikacji” napotkał błąd.” i linkiem `/projects` do pobrania kopii odzyskiwania. Zrzut: [rs16-shell-fallback.png](./rs16-shell-fallback.png). Po `Spróbuj ponownie` (błąd nadal wstrzyknięty) fallback przechodzi w tryb bezpieczny bez zdarzeń nawigacji (`navigationEventsAfterRetry: 0`); `Wyłącz tryb bezpieczny` przywraca aplikację do płótna.

## Próba negatywna — druga awaria otwiera tryb bez rozszerzeń bez pętli restartów

- Krok Chromium `second-failure-opens-safe-mode-without-restart-loop` — na karcie z awarią inspektora kliknięto `Spróbuj ponownie`, gdy awaria nadal jest aktywna: `view-error-inspector` ma `data-safe-mode="true"`, tekst zawiera „Tryb bezpieczny” i „Nie przeładowano karty, więc nie ma pętli restartów.”; baner `safe-mode-banner` widoczny; zakładka `Library` ma `count 0` (bez rozszerzeń/opcjonalnych paneli); `navigationEventsAfterRetry: 0`; marker `window.__rs16Marker = "still-same-document"` przetrwał; `Revision 3` i `Tekst 1` nadal w pamięci. Zrzut: [rs16-safe-mode.png](./rs16-safe-mode.png).
- Krok `safe-mode-exit-restores-normal-panels` — `Wyłącz tryb bezpieczny` czyści liczniki i wstrzykniętą awarię, przywraca zakładkę `Library` i inspektor bez przeładowania (`navigationEventsAfterRetry: 0`).
- Testy jednostkowe `RS16 view error boundaries` (7 PASS):
  - `isolates an inspector exception and keeps the document and unsaved edits outside the broken panel`;
  - `offers recovery download outside the broken panel and reports success or failure`;
  - `opens safe mode on the second failure without a restart loop` (licznik renderów zatrzymuje się po wejściu w tryb bezpieczny, `onSafeMode("inspector")`, `isSafeMode` i `hasAnySafeMode`);
  - `clears failures and fault injection only on an explicit safe-mode exit`;
  - `keeps failure counters per scope and clears them independently`;
  - `shell fallback points to the projects page for recovery when no session callback exists`;
  - `fault injection is inert unless explicitly enabled for a scope`.

## Komendy i wyniki (2026-12-19)

```sh
pnpm --filter web exec vitest run src/offline/offline.test.tsx src/components/viewFailure.test.tsx
# 2 files passed, 18 tests passed (viewFailure.test.tsx: 7)

timeout 900 node docs/production-plan/evidence/RS16/playwright.mjs
# exit 0 (15.9 s); ok: true, 5/5; error: null
# inspector recovery: baseRevision 2, unsaved revision 3, nodes Frame 1 and Tekst 1
# second failure: navigationEventsAfterRetry 0, libraryTabCount 0, windowMarker still-same-document
```

## Ograniczenia i otwarte bramy

- Wyjątki są wstrzykiwane deterministycznie przez `sessionStorage["layouthero:view-fault"]` (`inspector`/`renderer`/`shell`/`panel`) odczytane w `ViewFaultProbe`; to celowy hook dowodowy/testowy, nieaktywny bez wpisu w `sessionStorage`. Nie testowano przypadkowych awarii spowodowanych uszkodzonymi danymi ani awarii poza renderem React (np. w workerze).
- Konsola Chromium odnotowuje 5 oczekiwanych logów React o przechwyconych błędach wstrzykniętych (`Wstrzyknięta awaria widoku: ...`); lista jest w `rs16-report.json` (`requests.consoleErrors`). Brak nieoczekiwanych błędów strony.
- Etykieta `Revision N` jest częścią `CanvasViewport`; po awarii renderera znika razem z płótnem, a edytor nadal pokazuje pasek zapisu, warstwy i pobieranie kopii. Nie zmieniano tego układu.
- Nie testowano Firefoksa ani WebKit; nie aktualizowano wpisu w GitHub #2.
