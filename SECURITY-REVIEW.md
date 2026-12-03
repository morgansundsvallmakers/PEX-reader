# Säkerhetsgranskning – PEX Reader

Datum: 2026-12-03. Granskad revision: [1f48860596ce937c42aed1fdf903f4bea27a6865](https://github.com/morgansundsvallmakers/pex-reader/commit/1f48860596ce937c42aed1fdf903f4bea27a6865).

## Omfattning och begränsning
Statisk granskning av hela revisionens egen källkod, byggworkflow och beroendeförteckning. Ingen dynamisk nätverkstestning, penetrationstestning, fullständig CVE-skanning, verifiering av distribuerade binärer eller granskning av kontobehörigheter, regionens IT-regler eller faktiska PEX-filers innehåll. Detta är inte ett säkerhetsgodkännande eller en klinisk validering. Inga programändringar har gjorts som del av granskningen.

## Informationsflöde
HTML, JS, CSS, Pyodide och Python-paket levereras från GitHub Pages. Användaren väljer fil genom input eller drag/drop. app.js:81–89 överför ArrayBuffer till lokal worker, inte server. worker.js:52–70 använder virtuellt filsystem och skickar bearbetade rader tillbaka till huvudtråden. reader.py:122–141 läser SQLite skrivskyddat. Export skapas i worker och hämtas via Blob-URL (app.js:106–108). Flera backuper och namn hålls i arbetsminnet. Endast panelbredd sparas uttryckligen i localStorage (app.js:119–150). Ingen IndexedDB, filsystemsbehörighet, analyskod eller serverbaserad databas i den egna granskade koden. GitHub och nätverksinfrastruktur kan se sedvanlig webbtrafik; klientbearbetning betyder inte att webbplatsbesöket är anonymt. Hela valda backupen läses innan extraktion, inte enbart de fält som visas. Klassificera därför hela filen före användning; anta inte att den är fri från personuppgifter eller känsliga konfigurationsuppgifter.

## Befintliga skydd
- SQLite mode=ro och fast SELECT (reader.py:74–141); inget gränssnitt för att ändra originalet.
- DOM-text via textContent (app.js:38–80), inte HTML-injektion.
- Exporterade strängar ges celltypen s (reader.py:148–152), vilket är ett avsett skydd mot formelinjektion; testa i Excel.
- ZIP extraherar en vald databas till fast virtuellt filnamn (reader.py:123–132), inte arkivets sökväg. 512 MiB gräns för deklarerad uppackad databasstorlek.
- Tillfälliga indata tas bort i finally (worker.js:61–63).
- Egna nätverksanrop i worker.js:14–38 hämtar programresurser från samma värd; ingen avsedd överföring av backupinnehåll identifierad.
- Pinned package versions; workflow triggered by push to main or manual dispatch, not untrusted PR events.

## Risker och åtgärder
Prioriteter är kvalitativa och avser konsekvens och åtgärdsbehov, inte CVSS eller bekräftade exploateringar.

| ID | Prioritet | Observation och åtgärd |
|---|---|---|
| S1 | Hög | Distribuerad kod kan ändras vid nästa push; komprometterad leveranskedja kan läsa vald fil. Actions använder rörliga versionstaggar, Pyodide-arkivet saknar uttrycklig hashkontroll, pip-paket saknar hashverifiering (pages.yml:21–57,78–93). Lås Actions till verifierade commit-SHA, verifiera runtime och alla paket med hash, minimera byggbehörigheter per jobb, skydda main och konto med MFA, granska release. Publicera kontrollerad komplett version, överväg IT-förvaltad intern hosting. |
| S2 | Hög | Ingen CSP i index.html. Faktiska HTTP-header har inte verifierats. Inför restriktiv CSP och egressbegränsning som fungerar med WASM, inklusive separat HTTP-policy för worker; dokumentpolicy är inte tillräcklig. CSP skyddar inte mot all betrodd men manipulerad kod. |
| S3 | Hög | Dataintegritet: fasta INNER JOIN kan utelämna protokoll, avgränsning till RAD_OGP, separationsrader utesluts; enhetstolkning och AEC/Noise reduction-logik är inte kliniskt validerad (reader.py:45–70,74–141). Visa tydligt omfattning, saknade värden, okända koder, källfil/version och antal utelämnade rader; jämför med originalsystem. Utrustningsnamnet är användarens etikett, inte verifierad identitet. Gör ursprung obligatoriskt vid flerbackupexport eller varna när det döljs (app.js:79,115). Ingen automatisk matchning. |
| S4 | Medel | Samma origin som övriga projekt på morgansundsvallmakers.github.io; localStorage/IndexedDB delas inom origin, inte isolerade per katalog. Spara endast osensitiva UI-inställningar; överväg separat origin för verksamhetsanvändning. |
| S5 | Medel | SQLite hanterar otillförlitliga databasstrukturer. mode=ro är inte en parser-sandbox. Validera schema och tabelltyper, trusted_schema=OFF, defensiv konfiguration och query_only där tillgängligt; tids- och resursgränser. Håll SQLite/Pyodide uppdaterade. |
| S6 | Medel | Ingen storleksgräns före file.arrayBuffer, ingen begränsning av ackumulerade backuper eller rader, ingen avbrytning; ZIP-gränsen gäller deklarerad storlek. Begränsa indata, faktisk uppackning, antal arkivposter och sammanlagd arbetsmängd. Worker-timeout, omstart, begränsad tabellrendering. |
| S7 | Medel | access-parser, construct och tabulate paketeras men används inte av reader.py. Ta bort dem; behåll openpyxl och et-xmlfile. Behåll versions-/licensmetadata och SBOM utanför paket om den tas bort vid bygge. Skanna faktiska beroenden inklusive SQLite och Python. |
| S8 | Låg–medel | Exportfil städas på lyckad export men inte i finally vid fel. Python connection context manager garanterar inte close. Explicit close, finally, rensa arbetsyta och starta om worker. Ingen garanti om säker radering från RAM, swap eller browser dump. Excel-filer kvar på disk. |
| S9 | Låg | Panelbredd i localStorage är numerisk och begränsad. Spara gärna kolumnval/ordning/sortering, men inga filnamn, sökvägar, utrustningsnamn, behörigheter eller backupdata utan särskild bedömning. |

## Föreslagen testplan (ej utförd)
1. Använd syntetiska icke-känsliga PEX-liknande filer. Inspektera alla nätverksanrop i Edge DevTools vid start, import av flera backuper, filtrering, export, borttagning och omladdning. Kontrollera även worker-trafik, faktiska HTTP-header, storage, cache och eventuella service workers. Verifiera offline efter att runtime laddats.
2. Jämför SHA-256 för originalfil före/efter. Kontrollera att skadad ZIP/SQLite, fel schema, flera databasfiler och överstora filer avvisas kontrollerat. Testa text som ser ut som HTML och Excel-formler; kontrollera att den förblir text i DOM och exporterad XLSX.
3. Testa flera backuper med lika namn/ID, omdöpning, borttagning, urval, sortering och export. Kontrollera att ursprung och värden bevaras, att saknade värden inte blir noll, att inga dolda rader exporteras vid urvalsexport.
4. Validera samtliga parameteromräkningar och täckning mot originalsystem för relevanta utrustningar och PEX-versioner med verksamhetsansvarig. Programmet visar lagrade konfigurationer, inte faktiska exponeringar. Använd inte som ensam grund för ändrade kliniska protokoll.
5. Kontrollera buildartefaktens hash, beroenden, nätverksbegränsningar och GitHub-kontots skydd; granska uppdateringar innan publicering. Dokumentera godkänd version och rutiner för incidenter/återställning.

## Slutsats
Bra grund för lokal skrivskyddad protokollutforskning. Inget avsiktligt backupuppladdningsflöde identifierat i egen kod. Kvarstående risker i leveranskedja, parser, informationsriktighet, delad origin och driftmiljö gör att ett generellt säkerhetsgodkännande inte kan ges. Demonstration med syntetiska/godkända icke-känsliga data är lämpligt; arbetsplatsanvändning med verkliga backuper kräver verksamhetens informationsklassning och IT-bedömning.

## Referenser
- https://www.sqlite.org/security.html
- https://www.sqlite.org/pragma.html
- https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy
- https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API
- https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy
- https://docs.github.com/en/actions/reference/security/secure-use
