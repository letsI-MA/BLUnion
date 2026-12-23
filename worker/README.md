# BLUnion Live-Sync Worker (Phase 1)

Cloudflare-Worker-Backend für das Live-Sync-Feature des BLUnion-Plugins. Ersetzt für den
Alltagsfall "ich bin mit anderen Blue Mages in einer Party" den manuellen `BLU:`-Code-Austausch
(siehe `ManualCodeSyncProvider.cs`): das Plugin veröffentlicht den eigenen Spell-Status hier
automatisch und ruft die Profile anderer Blue-Mage-Party-Mitglieder ebenso automatisch ab.

Bewusst **eigenständig** vom .NET-Plugin-Code (eigener `package.json`/`tsconfig.json`) - kein
Build-Schritt des Plugins hängt hiervon ab, und umgekehrt.

**Phase 2 (aktuell):** öffentlicher Gruppenfinder (`GET /profiles/browse`, siehe unten) -
erweitert dasselbe Profil um `visibility`/`availabilityTags`/`note`/`wantedPlayerCount`/
`targetSpellIds`. Es gibt
**kein separates Gruppenfinder-Profil und keinen eigenständigen Login** - Sichtbarkeit im
Gruppenfinder setzt zwingend voraus, dass für den Charakter bereits ein Live-Sync-Profil (Phase 1,
mit `editToken`) existiert.

**Noch nicht Teil dieses Workers:** Website-Integration, Discord-Bot.

## Datenmodell

Ein Profil (KV-Value, JSON) sieht so aus:

```json
{
  "characterName": "Beispielname",
  "world": "Gilgamesh",
  "dataCenter": "Aether",
  "spellBitmaskBase64": "…16-Byte-Bitmaske, Base64 URL-safe ohne Padding…",
  "editTokenHash": "…SHA-256-Hex, NIE der Klartext-Token…",
  "visibility": "unlisted",
  "availabilityTags": ["evening", "weekend"],
  "note": "Suche noch 3 Spells, gerne auch mehrfach am Abend",
  "wantedPlayerCount": 0,
  "targetSpellIds": [11383, 11384],
  "createdAt": "2026-08-20T12:00:00.000Z",
  "updatedAt": "2026-08-20T12:00:00.000Z"
}
```

KV-Key: `profile:<world>:<characterName>` (beide Teile lowercased). `spellBitmaskBase64` nutzt
exakt dasselbe Bit-Mapping wie der bestehende `BLU:`-Sync-Code (`SpellDataService.OrderedSpellIds`,
aufsteigend nach Spell-Id), nur ohne das dortige Namens-Präfixbyte - der Name steht hier schon im
KV-Key bzw. im `characterName`-Feld.

`visibility` ist `"unlisted"` (Default, auch für alle vor Phase 2 angelegten Profile - siehe
Rückwärtskompatibilität unten) oder `"listed"` (im Gruppenfinder sichtbar). `availabilityTags`
sind 0-5 Werte aus `morning`/`afternoon`/`evening`/`weekend`/`flexible` (intern englisch, siehe
Übersetzung im Plugin über `UiStrings`). `note` ist serverseitig auf 60 Zeichen gekappt.
`wantedPlayerCount` ist eine ganze Zahl 0-8 (`0` = "egal wie viele"). `targetSpellIds` sind die
Spells, die dieser Solo-Spieler farmen möchte - ein Array aus höchstens 30 bekannten Spell-IDs
(leeres Array = keine Angabe), exakt dieselbe Regel wie bei Gruppen-Listungen (siehe unten).

Profile laufen derzeit nicht ab (`PROFILE_TTL_SECONDS = undefined` in `src/index.ts`). Ausnahme:
Profile der Website (`ttlHours: 24`, siehe unten). Ein Gruppenfinder-
Eintrag wird 90 Tage nach dem letzten Update vom täglichen Cron auf `unlisted` gesetzt
(`unlistStaleProfiles`), das Profil bleibt dabei bestehen.

**KV-Metadata:** Jeder `profile:`- und `group:`-Key trägt zusätzlich die KV-Metadata
`{ "visibility": "listed" | "unlisted", "dataCenter": "<lowercase>" }` (alle Schreibvorgänge laufen
über `putProfileRecord`/`putGroupRecord` in `src/index.ts`). Die Browse-Endpunkte filtern damit
schon im `list()`-Ergebnis und lesen per `get()` nur noch passende Einträge statt jedes einzelnen.
Keys ohne Metadata (vor der Umstellung geschrieben) werden weiter per `get()` geprüft; der tägliche
Cron trägt ihre Metadata schrittweise nach (`backfillKvMetadata`, höchstens
`KV_METADATA_BACKFILL_MAX_KEYS_PER_RUN` = 100 Keys pro Lauf, Wert und Ablaufzeitpunkt bleiben
unverändert, idempotent).

## Endpunkte

| Methode | Pfad | Auth | Zweck |
|---|---|---|---|
| `PUT` | `/profile/:world/:characterName` | `editToken` im Body (außer beim allerersten Anlegen) | Profil anlegen/aktualisieren |
| `GET` | `/profile/:world/:characterName` | keine | Profil abrufen (öffentlich lesbar, siehe Aufgabenstellung) |
| `DELETE` | `/profile/:world/:characterName` | Header `X-Edit-Token` | Profil löschen |
| `GET` | `/profiles/browse?dataCenter=<DC>` | keine | Gruppenfinder: alle `listed`-Profile auf diesem Data Center |
| `POST` | `/presence/:world/:characterName` | Header `X-Edit-Token` | Online-Status `{ state: "online" \| "offline" }` setzen - nur mit `sharePresence: true` am Profil, sonst `403` |
| `POST` | `/discord/interactions` | Ed25519-Signatur (Discord-Header, siehe [DISCORD_INTEGRATION.md](../DISCORD_INTEGRATION.md)) | Discord-Slash-Command `/blunion browse` (Phase 1, rein lesend) |

`:world` und `:characterName` müssen URI-komponenten-kodiert werden (Charakternamen enthalten
oft Leerzeichen/Apostrophe).

`visibility`/`availabilityTags`/`note`/`wantedPlayerCount`/`targetSpellIds` sind im `PUT`-Body
allesamt optional - fehlt eines, bleibt der bisherige gespeicherte Wert unverändert (bzw. der
jeweilige Default bei einem neuen Profil). Ein reiner Spell-Status-Push (Phase 1, kennt diese
Felder nicht) leert die Gruppenfinder-Angaben dadurch nicht versehentlich. Ein tatsächlich
übergebener, aber ungültiger Wert (z.B. ein nicht erlaubter `availabilityTags`-Eintrag oder eine
unbekannte Spell-ID in `targetSpellIds`) führt zu `400`.

`GET /profiles/browse` liefert je Treffer `{ characterName, world, spellBitmaskBase64,
availabilityTags, note, wantedPlayerCount, targetSpellIds, updatedAt }` - nie `dataCenter` (redundant, der
Aufrufer hat es selbst übergeben) und nie `editTokenHash`. Iteriert aktuell über ALLE
`profile:`-Keys und filtert in-memory (siehe Kommentar bei `handleBrowse` in `src/index.ts`) -
bei sehr vielen Profilen (>1000) sollte das durch einen echten Data-Center-Index ersetzt werden;
für die bei Phase 2 zu erwartende Nutzerzahl ist das bewusst noch keine verfrühte Optimierung.

## Online-Status (Presence)

Nur für Profile mit `sharePresence: true` (per `PUT /profile` setzbar, Default `false`). Die Daten
liegen in der D1-Datenbank `PRESENCE` (Tabelle `presence`, siehe `migrations/0001_presence.sql`) statt
in KV - wegen der KV-Schreiblimits. Signale kommen ausschließlich vom Plugin des Spielers (Login,
Logout, stündliches Lebenszeichen), die Website sendet keine.

- `GET /profiles/browse` gibt für gelistete Profile mit Zustimmung zusätzlich `online` (Signal
  "online" und jünger als 75 Minuten) und `lastSeen` (auf 15 Minuten abgerundet, `null` ohne Signal)
  aus - geholt mit EINER D1-Abfrage pro Data Center. Profile ohne Zustimmung haben diese Felder nicht.
- `sharePresence: false`, `DELETE /profile` und `DELETE /admin/profile` löschen die Zeile.
- Der tägliche Cron entfernt Zeilen ohne (zustimmendes) Profil und Zeilen ohne Signal seit 30 Tagen.
- `/blunion browse type:players` markiert Online-Spieler mit 🟢.
- `PRESENCE_ENABLED = "false"` (wrangler.toml): `POST /presence` antwortet `403`, das Browse enthält
  keine Presence-Felder.

## Gruppen-Listungen (Phase 2)

Zusätzlich zu einzelnen Profilen lassen sich auch **Gruppen** im Gruppenfinder veröffentlichen -
z.B. eine bereits bestehende Party, die gemeinsam auf Spell-Jagd geht. Eine Gruppen-Listung
speichert dabei bewusst **NUR Referenzen** auf bereits existierende Einzelprofile (`world` +
`characterName` je Mitglied), **KEINE eigene Kopie** der jeweiligen Spell-Bitmaske - die wird
erst beim Browse-Request live aus den vorhandenen `profile:`-Einträgen nachgeladen und
kombiniert. Ändert sich der Spell-Status eines Mitglieds (normaler Live-Sync-Push, siehe oben),
taucht das automatisch in jeder Gruppen-Listung auf, die dieses Mitglied referenziert - ohne dass
die Gruppen-Listung selbst angefasst werden muss.

Eine Gruppen-Listung (KV-Value, JSON, KV-Key `group:<groupId>`) sieht so aus:

```json
{
  "groupId": "3fa1c9d2-…",
  "members": [
    { "world": "Gilgamesh", "characterName": "Beispielname" },
    { "world": "Gilgamesh", "characterName": "Zweite Person" }
  ],
  "editTokenHash": "…SHA-256-Hex, NIE der Klartext-Token…",
  "visibility": "listed",
  "availabilityTags": ["evening"],
  "note": "Party sucht 2 weitere für Nachtjagd",
  "wantedPlayerCount": 4,
  "targetSpellIds": [11383, 11384],
  "dataCenter": "Aether",
  "createdAt": "2026-08-21T18:00:00.000Z",
  "updatedAt": "2026-08-21T18:00:00.000Z"
}
```

`groupId` ist ein vom Client beim Erstellen generierter, zufälliger String (z.B.
`crypto.randomUUID()` im C#-Client) - anders als bei `world`+`characterName` gibt es hier keinen
natürlichen Schlüssel, der Key wird deshalb auch NICHT lowercased. `members` enthält 1-8 Einträge.
`dataCenter` wird - wie bei Einzelprofilen - server-seitig aus dem `world` des **ersten**
Mitglieds hergeleitet, nicht vom Client übergeben. `visibility`/`availabilityTags`/`note`/
`wantedPlayerCount` folgen exakt denselben Regeln wie bei Einzelprofilen (siehe oben).
`targetSpellIds` sind die Spells, die die Gruppe gemeinsam farmen möchte - ein Array aus höchstens
30 IDs, jede muss einer tatsächlich bekannten Blue-Mage-Spell-ID entsprechen (fest hinterlegt in
`src/spellIds.ts`, siehe dort für die Regenerierung bei neuen Spells), sonst `400`.

| Methode | Pfad | Auth | Zweck |
|---|---|---|---|
| `PUT` | `/group/:groupId` | `editToken` im Body (außer beim allerersten Anlegen) | Gruppen-Listung anlegen/aktualisieren |
| `DELETE` | `/group/:groupId` | Header `X-Edit-Token` | Gruppen-Listung löschen |
| `GET` | `/groups/browse?dataCenter=<DC>` | keine | Gruppen-Gruppenfinder: alle `listed`-Gruppen auf diesem Data Center |

`PUT`-Body: `{ members: [{world, characterName}, …], visibility?, availabilityTags?, note?,
wantedPlayerCount?, targetSpellIds?, editToken? }` - `members` ist Pflicht, der Rest optional
(gleiches "fehlt = bisheriger Wert bleibt"-Verhalten wie beim Einzelprofil-`PUT`). Jedes
`members[].world` muss einer bekannten FFXIV-World entsprechen, sonst `400`.

**Edit-Token-Besitzmodell (wichtig):** der `editToken` einer Gruppen-Listung identifiziert
**ausschließlich deren Ersteller/Veröffentlicher** - **nicht** die referenzierten Mitglieder. Wer
die Gruppe per `PUT` anlegt, ist der einzige, der sie später ändern/löschen kann; die Mitglieder
selbst haben darüber keinen eigenen Zugriff (kein geteilter Zugriff für alle). Das ist eine
bewusste Design-Entscheidung, kein Bug.

`DELETE /group/:groupId` löscht **ausschließlich** den `group:`-Eintrag selbst (Mitgliederliste/
Tags/Notiz) - rührt **nie** an den referenzierten `profile:`-Einträgen der Mitglieder, die bleiben
davon unabhängig bestehen. Das ist der ganze Punkt des Referenz-statt-Kopie-Ansatzes.

**Discord-Karten (Phase 1.5):** jedes `PUT`/`DELETE` auf `/group/:groupId` pflegt im Hintergrund
zusätzlich eine persistente Karte in einem von vier region-spezifischen Discord-Kanälen mit (siehe
[DISCORD_INTEGRATION.md](../DISCORD_INTEGRATION.md)) - rein additiv, ohne Einfluss auf die
Response/den Erfolg dieser Endpunkte, auch bei einem Discord-Ausfall. Ein täglicher Cron Trigger
räumt zusätzlich Karten von Gruppen auf, die still per TTL abgelaufen sind.

`GET /groups/browse` liefert je Treffer `{ groupId, members: [{world, characterName,
spellBitmaskBase64}], availabilityTags, note, wantedPlayerCount, targetSpellIds }` (kein
`dataCenter`/`visibility`/`editTokenHash`, analog zu `GET /profiles/browse`). `spellBitmaskBase64`
ist dabei
je Mitglied `null`, falls für dieses Mitglied kein (mehr) gültiges Einzelprofil existiert
(gelöscht/abgelaufen/nie gepusht) - das Mitglied wird trotzdem aufgelistet, nur ohne Bitmaske,
statt die ganze Gruppen-Listung aus dem Ergebnis zu verwerfen. Macht pro Gruppen-Treffer
zusätzlich `N` Einzelprofil-Lookups (`N` = Mitgliederzahl) und verschärft damit die oben
beschriebene Browse-Skalierungsgrenze zusätzlich - bewusst nicht optimiert, siehe Kommentar bei
`handleGroupsBrowse` in `src/index.ts`.

Anders als Einzelprofile läuft eine Gruppen-Listung nach 90 Tagen (`GROUP_TTL_SECONDS`) automatisch
ab (`ttlHours` im `PUT`-Body funktioniert genauso wie beim Einzelprofil-`PUT`, siehe unten). Im
Unterschied zu Einzelprofilen gibt es für die Gruppen-Listung selbst (Mitgliederliste/Tags/Notiz)
aber **keinen automatischen Refresh-Trigger** wie den Spell-Diff-Push aus Phase 1 - ohne ein
erneutes `PUT` innerhalb der TTL verschwindet die Gruppen-Listung also automatisch aus dem
Gruppenfinder, auch wenn die referenzierten Einzelprofile der Mitglieder selbst weiterhin aktiv
gepusht werden und bestehen bleiben.

Beim allerersten `PUT` für einen Charakter wird ein neuer `editToken` generiert und **einmalig**
in der Response zurückgegeben (`response.editToken`) - danach existiert er serverseitig nur noch
als Hash. Wer ihn verliert, kann das Profil nicht mehr bearbeiten/löschen und muss einfach ein
neues (mit neuem Token) anlegen - für denselben Charakter erst, nachdem das alte per Admin-Route
gelöscht wurde, denn ohne `ttlHours` läuft es nicht von selbst ab.

`ttlHours` ist ein weiteres optionales `PUT`-Body-Feld (Zahl) - begrenzt die
Lebensdauer auf `ttlHours * 3600` Sekunden, geclampt auf 1-2160 Stunden (max. 90 Tage). Fehlt es
oder ist es ungültig, gilt der Standard (Profile: kein Ablauf, Gruppen: 90 Tage). Gedacht für `docs/index.html` (die Website setzt hier immer `24`, damit dort veröffentlichte
Testprofile nicht dauerhaft herumliegen) - das Plugin schickt dieses Feld nie mit.

## Bekannte Einschränkungen

**KV-Konsistenz (Browse-Liste kann kurz hinterherhinken):** `BLUNION_PROFILES` ist ein
Cloudflare-KV-Namespace, und KV ist ["eventually consistent"](https://developers.cloudflare.com/kv/concepts/how-kv-works/)
("How KV works"): ein Schreibvorgang ist an dem Cloudflare-Standort, an dem geschrieben wurde,
sofort sichtbar, kann aber bis zu 60 Sekunden brauchen, um an ANDEREN Standorten anzukommen. In
der Praxis beobachtet: ca. 30 Sekunden Verzögerung, bis ein frisch veröffentlichtes Profil in
`GET /profiles/browse` an einem anderen Ort auftaucht.

Das ist **kein Bug im Worker-Code**, sondern erwartetes Verhalten der zugrundeliegenden
Speichertechnologie - falls dieses Verhalten künftig (mir, dir, oder Claude Code in einer
späteren Session) komisch vorkommt: bitte HIER nachschauen, bevor Zeit in die Fehlersuche
investiert wird.

Betrifft **nur** die Sichtbarkeit für ANDERE über die Browse-Liste. Das eigene, gerade
veröffentlichte Profil wird im Plugin bzw. auf der Website sofort über die lokale
Erfolgsbestätigung der `PUT`-Response angezeigt (siehe `LiveSyncService.LastKnownOwnProfile`
bzw. `docs/index.html`) - unabhängig von dieser KV-Verzögerung, da das nicht über einen erneuten
Lesevorgang aus KV läuft.

Bewusst **nicht** durch einen Wechsel auf Cloudflare Durable Objects gelöst (dort wäre echte
sofortige Konsistenz möglich) - der Zugewinn rechtfertigt bei der hier erwarteten Nutzerbasis-
Größe nicht die deutlich höhere Infrastruktur-Komplexität.

**Kurzzeit-Caching der Browse-Endpunkte:** `GET /profiles/browse` und `GET /groups/browse` werden
serverseitig für 20 Sekunden gecached (Standard-Workers-Cache-API, `caches.default`, siehe
`withCache` in `src/index.ts`; `/blunion browse` und `/blunion online` in Discord nutzen denselben
Cache-Eintrag) - Grund ist das Plugin, das den Gruppenfinder-Tab automatisch alle
15 Sekunden neu abruft (`UI/MainWindow.cs` `GroupFinderAutoRefreshInterval`); ohne diesen Cache
würde jeder offen gelassene Gruppenfinder-Tab mit der Nutzerzahl skalierend wiederholt über ALLE
KV-Keys iterieren. `PUT`/`DELETE` bleiben davon komplett unberührt (nie gecached) - ein frisch
veröffentlichtes oder gelöschtes Profil kann dadurch aber für bis zu 20 Sekunden noch leicht
veraltet in den Browse-Ergebnissen erscheinen, zusätzlich zur oben beschriebenen KV-Verzögerung.
Bewusster Kompromiss, kein Bug.

**IP-basiertes Rate-Limiting der schreibenden Endpunkte:** `PUT`/`DELETE` auf `/profile` und
`/group` sind über das native Cloudflare-Workers-Rate-Limiting-Binding auf 20 Anfragen pro IP und
Minute begrenzt (`WRITE_RATE_LIMITER` in `wrangler.toml`, siehe `enforceWriteRateLimit` in
`src/index.ts` für die vollständige Begründung der Limit-Wahl). Eine IP, die das Limit
überschreitet, erhält `429 Too Many Requests`. `GET /profile` sowie die beiden Browse-Endpunkte
sind bewusst ausgenommen (rein lesend, Browse zusätzlich schon über das Caching oben geschützt).
Anders als beim KV-Namespace oben ist dafür **kein** separater `wrangler`-Setup-Schritt nötig -
das Binding wird beim Deploy automatisch aus `wrangler.toml` angelegt.

## Lokal testen

```bash
cd worker
npm install
npm run dev
```

`wrangler dev` startet einen lokalen Server (Standard: `http://localhost:8787`) inkl. lokal
simuliertem KV-Namespace - kein Cloudflare-Account nötig. Beispiel-Request:

```bash
curl -X PUT http://localhost:8787/profile/Gilgamesh/Beispielname \
  -H "Content-Type: application/json" \
  -d "{\"spellBitmaskBase64\":\"AAAAAAAAAAAAAAAAAAAAAA\"}"
```

## Deployen

```bash
cd worker
npm install
npx wrangler login          # einmalig, öffnet den Browser für die Cloudflare-Anmeldung
npx wrangler kv namespace create BLUNION_PROFILES
```

Der letzte Befehl gibt eine `id` aus - die in `wrangler.toml` unter `[[kv_namespaces]]` anstelle
von `REPLACE_WITH_KV_NAMESPACE_ID` eintragen.

Für den Online-Status zusätzlich die D1-Datenbank anlegen und die Migration ausführen:

```bash
npx wrangler d1 create blunion-presence
# ausgegebene database_id in wrangler.toml unter [[d1_databases]] (binding = "PRESENCE") eintragen
npx wrangler d1 migrations apply blunion-presence --remote
```

Danach:

```bash
npm run deploy
```

Wrangler gibt am Ende die generierte `*.workers.dev`-URL aus (Format:
`https://blunion-livesync.<dein-subdomain>.workers.dev`, der Name kommt aus `wrangler.toml`).

**Wichtig:** Diese URL anschließend in die Plugin-Konstante `LiveSyncService.WorkerBaseUrl`
(`Services/LiveSyncService.cs`, deutlich als `TODO` markiert) eintragen - ohne das bleibt
Live-Sync im Plugin funktionslos (alle Aufrufe schlagen fehl, das Plugin bleibt aber voll nutzbar,
da Live-Sync rein additiv/opt-in ist).

## Typprüfung ohne echten Cloudflare-Account

```bash
npm run typecheck
```

## Tests

```bash
cd worker
npm install
npm test
```

Läuft über `@cloudflare/vitest-plugin` gegen einen ECHTEN lokalen `workerd`-Prozess (kein reines
JS-Mock) - inklusive echtem, lokal simuliertem KV-Namespace und dem nativen Rate-Limiting-Binding
(siehe `WRITE_RATE_LIMITER` in `wrangler.toml`). `test/crypto.test.ts` deckt `src/crypto.ts` ab
(SHA-256, Edit-Token-Erzeugung, Base64url-Encode/Decode inkl. ungültiger Eingaben),
`test/index.test.ts` alle Endpunkte aus `src/index.ts` inklusive Fehlerfällen (400/403/404/409/429)
und Filterung nach `dataCenter`/`visibility`, nicht nur den Happy Path. `test/helpers.ts` bündelt
die Request-Hilfsfunktionen; siehe dortige Doku zum `_cacheBust`-Query-Parameter, der den
serverseitigen `withCache`-Browse-Cache (siehe oben) für Testzwecke gezielt umgeht - Details siehe
`../TEST_REPORT.md`. Braucht kein `wrangler login`/keinen echten Account, genau wie `npm run dev`.
