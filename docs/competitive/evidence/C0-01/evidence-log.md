# C0-01 — Odświeżenie bezpośrednich konkurentów i dowodów

**Zadanie:** C0-01 „Refresh direct rivals and evidence" (rodzic: M0-01, etap M0).
**Data dostępu do źródeł:** 2026-12-17 (UTC).
**Status:** manifest i dowody źródłowe zakończone; C0-02+ nie ruszane; M1 nietknięte.
**Ograniczenie zadania:** brak zakupów, brak logowania danymi użytkownika, brak prywatnego materiału, brak kopiowania assetów/UI konkurentów, brak zmian trackera, brak commitów/PR/pushów i subagentów.

## Co zostało zrobione

1. Sprawdzono `AGENTS.md`, `PROJECT-TRACKER.md`, `docs/competitive/HANDOFF.md`, `DELIVERY.md`, `backlog.json`, `MARKET-RESEARCH.md`, `BENCHMARKS.md`, `capability-matrix.csv`, ADR-0002, dowody M0/OpenPencil i istniejące dowody N0.
2. Zweryfikowano źródła i daty dla 5 bezpośrednich narzędzi: OpenPencil, pen.dev, Penpot, Figma i Sketch.
3. Zamrożono wersje/buildy: poprzedni benchmark OpenPencil (0.19.0-beta.1, commit e3ce9a9) oraz aktualne stabilne/prerelease/nightly (0.18.0, 0.19.0-beta.1, nightly 20261215).
4. Dodano plan/region/access/OS/licencję dla każdego narzędzia oraz rozdzielono:
   - **zaobserwowane** (poprzedni benchmark OpenPencil, metadane rejestru npm, wyniki HTTP),
   - **deklaracje źródeł** (strony producentów, changelogs, cenniki, licencje),
   - **niedostępne/nieznane** (brak konta/licencji, OS, nieopublikowane buildy).
5. Sprawdzono pokrycie wszystkich 18 wierszy `capability-matrix.csv`: każdy wiersz ma ID źródła S01–S25 albo jest jawnie U/poza zakresem.
6. Uruchomiono sprawdzenia: `date`, toolchain, `npm view`, `curl` HTTP dla 10 stron, weryfikację commita/tagów GitHub i zapisanie wyników w `artifacts/source-checks.txt`.
7. Sprawdzono lokalną instrukcję `competitors`: dotyczy stron porównawczych/alternatyw i SEO, nie wewnętrznego manifestu badawczego C0-01, więc nie stosowało się do tego zadania. Zastosowano reguły dowodowe z `BENCHMARKS.md`, `HANDOFF.md` i `MARKET-RESEARCH.md`.

## Kryterium po kryterium

### C0-01 acceptance: „Pin accessible versions for 5 direct tools, plan/region/access/OS/license; every matrix row has a source or unknown."

| Kryterium | Wynik | Dowód / uwaga |
|---|---|---|
| 5 bezpośrednich narzędzi z przypiętymi wersjami | **TAK (manifest)** | OpenPencil 0.18.0 stabilne / 0.19.0-beta.1 prerelease / nightly; pen.dev CLI 0.3.24 + desktop 2.0.2 z changelogu; Penpot 2.20 (2026-12-03); Figma desktop 126.13.5 Win / 126.12.8 macOS (źródła niezależne); Sketch 2026.4.2 (2026-12-07) |
| Plan | **TAK** | OpenPencil: darmowy MIT + opcjonalny Cloud/self-host; pen.dev: Free/Pro/Ultra/Enterprise; Penpot: Cloud Professional darmowy, self-host Professional darmowy, Enterprise $25/member/mies.; Figma: Starter/Professional/Organization/Enterprise i seaty Full/Dev/Collab; Sketch: Mac-only license vs Standard subscription |
| Region | **TAK** | Globalne dla wszystkich; Figma: EU lokalne hostowanie plików na Organization/Enterprise; Penpot: self-host na własnej infrastrukturze Linux; resztę zapisano jako „brak regionalnej bramki na sprawdzonych stronach" |
| Access | **TAK** | OpenPencil: pobieranie/CLI bez rejestracji, opcjonalny Cloud; pen.dev: darmowe desktop/CLI, konto dla cloud/shared/hosted AI, BYOK; Penpot: darmowe konto cloud / self-host po deployment, MCP OAuth/klucz lub lokalny `npx`; Figma: konto + seat, remote/desktop MCP, limity tool calls; Sketch: licencja/subskrypcja i macOS |
| OS | **TAK** | OpenPencil: macOS/Windows/Linux; pen.dev: macOS/Windows/Linux; Penpot: web lub Linux/Docker self-host, brak natywnej desktop; Figma: macOS/Windows/web/mobile, brak Linux desktop; Sketch: tylko macOS 15+ |
| Licencja | **TAK** | OpenPencil MIT; pen.dev: proprietarna/EULA, npm `UNLICENSED`, format .pen to otwarty JSON (nie to samo co open-source); Penpot MPL-2.0/100% open-source; Figma proprietary/ToS; Sketch commercial, Mac-only/subscription |
| Każdy wiersz macierzy ma źródło albo unknown | **TAK** | `matrixCoverage` w `competitor-manifest.json` pokrywa 18/18 wierszy; 17 z 18 ma ID S01–S25, wiersz 18 jest poza V1 (`U/out-of-scope`); wiersze bez bezpośrednich źródeł mają jawnie `U` |
| Rozróżnienie danych | **TAK** | Każdy wpis dowodowy ma `kind` (`source_declaration`, `registry_metadata`, `observed_prior_benchmark`, `unavailable`) i `level` (E0/E1/E2/U/UNKNOWN) |
| Brak zakupu/logowania/prywatnego materiału | **TAK** | Nie użyto konta, płatności, prywatnych plików ani assetów konkurentów; brak logowania w dowodach |
| Brak zmian trackera/commitów/PR/pushów/subagentów | **TAK** | Zmieniono tylko dodawane pliki C0-01; nie edytowano trackera ani backlogu; nie tworzono commita/PR/pusha/subagentów |
| Uruchomienie odpowiednich sprawdzeń | **TAK** | `npm view`, `curl` 10 stron (wszystkie HTTP 200), weryfikacja commit/tagów, zapis w `artifacts/source-checks.txt` |

## Zaktualizowane przypięcia i rozbieżności źródłowe

### OpenPencil
- Poprzedni benchmark: `@open-pencil/core` / `@open-pencil/scene-graph` / `@open-pencil/cli` **0.19.0-beta.1**, commit `e3ce9a954c9a9057c633bc6d69e6c0fa872152f1`. GitHub tag `v0.19.0-beta.1` wskazuje commit `eaeb1b8`; `e3ce9a9` jest jego potomkiem (fix #2953). Prowienencja pakiet→commit nie została niezależnie uwierzytelniona.
- Aktualne stabilne: **0.18.0**, wydane 2026-12-06, commit `f70c35a`; npm `@open-pencil/cli@0.18.0` opublikowane 2026-12-06T19:16:41.757Z; MIT.
- Prerelease: **0.19.0-beta.1**, 2026-12-14, commit `eaeb1b8`; nightly **0.19.0-nightly.20261215**, commit `f9a9b8b`, npm 2026-12-15T23:48:58.131Z. Strona GitHub nightly pokazuje 2026-11-16 19:45 — rozbieżność zapisana, nieusunięta.
- Zaobserwowane poprzednie pomiary (synthetic, 500 węzłów): p95 layout+geometry **6.893 / 4.215 / 3.532 ms** przy 320/390/768 CSS px; 5k warm p95 **43.802 ms**; browser draw+flush p95 **18.5 ms**, rAF p95 **16.8 ms**. Host: Linux x64, Node 24.24.0, npm 11.21.3, Chromium 158.0.8127.0, software canvas. To jest historyczne E1/E2, nie benchmark aktualnego 0.18.0.
- Obecny host ma Node 22.23.5/npm 10.9.9; benchmark nie został przepuszczony ponownie.

### pen.dev (formerly Pencil)
- CLI: **`@pen.dev/cli@0.3.24`**, opublikowane 2026-12-15T15:07:15.962Z, engines Node `>=22.19.0`, npm license `UNLICENSED`, integrity `sha512-/J0s5C6JlW5TR322Z7LrdDHDyDasrXfVvs2Oal0qITzEVjenQWEDsw8mBmlIOPaBVGeCrs6XfGslnVtL7O9agg==`.
- Desktop: **2.0.2** z changelogu z 2026-12-10 (razem z cli-v0.3.23); CLI 0.3.24 jest nowsze niż wpis w changelogu. Dokładny build/checksumy desktop nie są publikowane.
- Dokumentacja: ostatnia aktualizacja 2026-12-11; CLI wymaga Node 22.19+; MCP z Claude Code/Codex/Gemini CLI/Antigravity/OpenCode/Kiro/Claude Desktop; desktop macOS/Windows/Linux (AppImage/tarball).
- Cennik: Free $0; Pro $16/user/month; Ultra $48/user/month; Enterprise custom. Wszystkie plany mają pełny local-first editor, MCP, sharing i review; płatne plany dodają kredyty AI, generacje obrazów/SVG i więcej równoległych agentów.
- Licencja: proprietarna/EULA; npm `UNLICENSED`. Format `.pen` to dokumentowany otwarty JSON — to nie znaczy open-source aplikacji.
- Brak hands-on: nie zainstalowano, nie zalogowano, nie testowano MCP/offline/performance.

### Penpot
- Wydanie **2.20 „Harder, better, faster, stronger"** z 2026-12-03. Dokładny patch/build nie jest podany na stronie release notes. GitHub `releases/tag/2.20.0` zwraca 404.
- 2.20: MCP wieloplikowy/OAuth, API tokenów, WebGL poza beta, poprawka requestów >100 KB.
- Cennik: Cloud Professional darmowy na zawsze; self-host Professional darmowy, nieograniczeni użytkownicy/zespoły/pliki, Linux + Docker; Enterprise $25/member/month USD, 14-dniowy trial; audit logs/plugins allowlist „coming soon", „starting at x / month".
- MCP: remote `https://<domain>/mcp/stream` (OAuth lub klucz), lokalny `npx @penpot/mcp@stable` na porcie 4401; Node v22 testowany, v20 powinien działać; remote nie ma dostępu do lokalnego filesystemu; karta Przeglądarki musi pozostać aktywna.
- Licencja: MPL-2.0 / 100% open-source według dostawcy (plik LICENSE nie został ponownie przeczytany w tym odświeżeniu).
- Brak hands-on: Docker dostępny, ale nie uruchomiono żadnego kontenera/usługi; brak konta.

### Figma
- Desktop buildy wg niezależnych katalogów wersji: Windows **126.13.5** (2026-12-09), macOS **126.12.8** (2026-12-03). Oficjalna strona release notes (sprawdzona 2026-12-17) nie pokazuje numerów buildów desktop — brak potwierdzenia u vendora.
- MCP: remote zalecany; zapis na canvas wymaga Full seat poza drafts; desktop server wymaga Dev/Full seat na Professional/Education/Organization/Government/Enterprise; Figma for Government tylko desktop. Limity: Starter 20 tool calls/mies., Professional 5,000/dzień, Organization 7,500/dzień, Enterprise 10,000/dzień.
- Cennik: Starter darmowy; Professional miesięczny Full $16 / Dev $12 / Collab $3, roczny Full $55 / Dev $25 / Collab $5; Organization roczny Full $90 / Dev $35 / Collab $5; Enterprise roczny Full $90 / Dev $35 / Collab $5. USD; seat mix, AI credits, addony i podatki wpływają na całkowity koszt.
- Region: globalny; EU localized file hosting na Organization/Enterprise. Desktop: macOS/Windows (Windows Arm beta), web, mobile; brak Linux desktop.
- Licencja: proprietary/ToS, nie open-source.
- Brak hands-on: brak konta/loginu (zakazane zadaniem) i brak instalacji desktop; brak testów MCP write/export/performance.

### Sketch
- **2026.4.2**, wydane 2026-12-07, wymaga macOS Sequoia 15.0.0+. Poprzednie: 2026.4.1 (2026-11-26), Ghent 2026.4 (2026-11-17).
- Plany: Mac-only license (download/offline, stacks, styles, variables, components/variants/overrides, plugins/integrations, free MCP server; brak real-time collaboration/shared Workspace) vs Standard subscription (dodaje współpracę, komentarze, udostępnianie prototypów itd.). Tylko Editors płacą; widzowie/komentujący mogą korzystać w przeglądarce za darmo.
- Cena/waluta: dynamiczne pole licencji; nie zamrożono jednej kwoty. Market research odnotowuje opcję licencji Mac i subskrypcje projektowe.
- Brak hands-on: host Linux, Sketch tylko macOS, brak licencji — twarde blokady; dane U/nie testowane, nie negatyw.

## Pokrycie macierzy

- 18/18 wierszy `capability-matrix.csv` ma wpis w `matrixCoverage`.
- 17 wierszy mają co najmniej jedno ID S01–S25; wiersz 18 (Production website CMS/hosting) jest poza V1 i oznaczony jako `out-of-scope-U`.
- Wiersze bez bezpośrednich źródeł (np. wiersz 13: requirement-state-product graph) mają tylko źródła pośrednie (S17/S20) lub `U`; nie zostały nadinterpretowane.
- Bezpośrednie 5 narzędzi zostało ponownie sprawdzonych; pozostałe wiersze (AI/adjacent) zachowują istniejące E0 z `MARKET-RESEARCH.md` i nie są twierdzone jako hands-on.

## Sprawdzenia wykonane

- `date -u` → `2026-12-17T09:58:58Z`.
- Toolchain: Ubuntu 26.04.1 LTS, Linux 7.0.0-48-generic x86_64, Node v22.23.5, npm 10.9.9, Docker 29.1.3.
- `npm view` dla `@open-pencil/cli` 0.18.0 / 0.19.0-beta.1 / nightly oraz `@pen.dev/cli` 0.3.24: wersje, integrity, shasum, czasy publikacji, licencje, engines — potwierdzone.
- `curl` 10 stron: wszystkie HTTP 200 (text/html; rozmiary 44 KB–2.8 MB).
- GitHub commit `e3ce9a9`: istnieje, parent `eaeb1b8` (tag v0.19.0-beta.1).
- GitHub releases: v0.18.0 Latest 2026-12-06 `f70c35a`; v0.19.0-beta.1 2026-12-14 `eaeb1b8`; nightly `f9a9b8b`.
- `git status`: istniejące modyfikacje/untracked pliki zostawione bez zmian; dodane tylko pliki C0-01.

## Pliki

- [competitor-manifest.json](competitor-manifest.json) — maszynowy manifest: 5 narzędzi, wersje/buildy, plan/region/access/OS/licencja, dowody, pokrycie macierzy, sprawdzenia, ograniczenia, następne ID.
- [artifacts/source-checks.txt](artifacts/source-checks.txt) — surowe wyniku HTTP, npm, commit/tagów i rozbieżności źródłowe.

## Ograniczenia

- C0-01 to odświeżenie manifestu/dowodów źródłowych, nie trial porównawczy; nie ma C0-03 ani C0-04.
- Figma/Sketch hands-on są zablokowane polityką (brak logowania/licencji) i OS/availability; dane to U/nie testowane, nie „nie działa".
- pen.dev desktop 2.0.2 pochodzi z changelogu, nie z in-app About.
- Figma buildy pochodzą z niezależnych katalogów wersji, nie od vendora.
- Penpot 2.20 dokładny patch/build nie jest publikowany na release notes.
- Poprzedni benchmark OpenPencil używa innego toolchainu i commita niż obecny host; nie został przepuszczony.
- Ceny, seaty i limity mogą się zmienić; to deklaracje punktowe z 2026-12-17.
- Nie kopiowano assetów/UI/proprietarnych formatów ani nie dostępno było materiału prywatnego.

## Następne ID i brama

- **C0-02**: zamrożenie 24 synthetic briefów, oracle, hashów, holdout splitu i licencjonowanych fixture’ów.
- **C0-03**: pilot porównawczy po C0-02; dla porównania z native wymagany N0-10.
- **C0-04**: obserwacja dostępnych ścieżek onboarding; niedostępne oznaczyć jako unavailable, nie fail.
- **C0-05**: decyzja właściciela po C0-03/C0-04 i N0-12; **M0-04 pozostaje otwarte**.
- **N0-01…N0-12**: natywne dowody w kolejności zależności; **M1 pozostaje zablokowany**.
- ADR-0002 jest formalnie zapisany w `docs/adr/0002-native-engine-direction.md` i commicie `26ffd92`, ale nie zamyka M0-04 ani C0-05. Ten manifest nie zmienia trackera, nie zatwierdza silnika i nie tworzy commita/PR/pusha.