# KANDOOK — کندوک

**Private SMS Management & Campaign Platform — interactive web prototype (V1.0)**

کندوک؛ سامانه اختصاصی مدیریت پیامک، مخاطبان و کمپین‌های ارتباطی.

KANDOOK is a mobile-first, RTL Persian prototype of a private SMS management product. All records live in the
browser's IndexedDB. There is no backend, no account, no analytics and no upload of contacts or message text.

---

## Run

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # typecheck + production build
npm run preview    # serve the production build
```

Stack: Vite 5, React 18, TypeScript, React Router 6, Tailwind CSS 3, Lucide icons, Vazirmatn (bundled),
IndexedDB (custom wrapper), SheetJS (`xlsx`) for Excel import.

Brand tokens in `tailwind.config.js` match the KANDOOK brand book: Forest `#0B3D32`, Night `#062C26`,
Evergreen `#155447`, Gold `#C6A15B`, Soft Gold `#E1C98E`, Warm `#F5F3EC`, Card `#FFFEFB`, Ink `#182823`,
Muted `#64736D`, Success `#247A52`, Warning `#A86C14`, Error `#B54747`.

---

## Implemented screens

| Screen | Route | Notes |
| --- | --- | --- |
| Home overview | `/` | Summary cards, recent conversations, next campaign, SIM and policy state, quick actions |
| Inbox | `/inbox` | Tabs: all / personal / campaign / sent / uncategorized / archive, search, unread, categories |
| Conversation | `/inbox/:id` | Thread, message statuses, simulated send, details, manual category, archive, delete |
| Compose | `/inbox/new` | Recipient picker, SIM choice, character and segment estimate, validation |
| Contacts | `/contacts` | Search, group/consent/sort filters, duplicate detection, bulk select, CSV/Excel/JSON export |
| Contact editor | `/contacts/new`, `/contacts/:id` | Full contact model, consent, unsubscribe, notes, duplicate warning |
| Import | `/contacts/import` | CSV **and** XLSX, column mapping (incl. consent), per-row validation, duplicate exclusion, preview |
| Campaigns | `/campaigns` | Status filtering, progress, compliance warning |
| Campaign wizard | `/campaigns/new`, `/campaigns/:id/edit` | Eight steps, progress, validation, autosaved draft |
| Campaign detail | `/campaigns/:id` | Summary, queue state, counts, policy gate, auditable event history |
| SIM manager | `/sims` | Two simulated SIMs, selection, assignment, persistent simulation notice |
| Operator compliance | `/compliance` | Server-defined daily limits and sending window; read-only for the user |
| Settings | `/settings` | Local profile, timezone, default SIM, backup/restore, reset, delete |
| Privacy centre | `/privacy` | What is stored, what is never sent, local audit history, deletion |

Layout: compact bottom navigation on mobile, collapsible right sidebar on desktop (RTL throughout).

---

## Working features

- **Persian RTL UI** with Vazirmatn, LTR isolation for phone numbers, IDs and dates; Jalali dates.
- **Local persistence** — every mutation is written to IndexedDB (`kandook-local`); data survives reload.
- **Inbox** — filtering, search across names/numbers/message text, unread counters, per-message statuses
  (دریافت‌شده / در صف / ارسال درخواست‌شده / تحویل تأییدشده / ناموفق), simulated send progression, archive,
  confirmed delete, manual re-categorisation (unknown messages are never auto-labelled as campaigns).
- **Contacts** — create, edit, delete, bulk delete, group management, tags, consent and unsubscribe,
  duplicate detection by normalised number, sort/search/filter, CSV, Excel and JSON export.
  CSV uses UTF-8 with BOM and CRLF; Excel export uses the same Persian column schema as the import.
- **Import** — CSV, XLSX (`xlsx`), column mapping with auto-guess, phone normalisation (`+98`, `0098`,
  Persian digits), invalid/duplicate/existing detection, opt-in row selection, optional consent/unsubscribe
  columns, consent defaults to *pending* when the file has no consent column.
- **Campaign wizard** — eight steps with per-step validation and automatic local draft saving:
  identity → SIM → message (counter, segment estimate, tokens, live preview) → contact source
  (database groups/contacts + manual numbers + CSV/XLSX) → audience review and schedule
  (date, time, interval 2/5/custom, repeating pattern, Asia/Tehran) → pre-launch audit →
  simulated test message → final confirmation.
- **Audience engine** — merges sources, normalises numbers, removes duplicates, excludes unsubscribed
  contacts and contacts without valid consent, reports every count.
- **Compliance gate** — operator rules are set by the central server owner, not by the user, and are read-only
  in the app: MCI prepaid 500/day, MCI postpaid 1,000/day, Irancell prepaid 500/day, Irancell postpaid 5,000/day.
  The daily counter runs 00:00–23:59; sending is allowed only 08:00–20:00. Campaign approval is blocked when the
  audience exceeds the daily limit or the start time is outside 08:00–20:00.
  Source: operator announcement; there is no public documentation page for these limits.
- **Simulated queue** — pending / running / paused / completed / failed with start, pause, resume,
  cancel, per-campaign progress and an append-only event history.
- **Backup** — local JSON export, restore with validation, reset demo data, delete all local data.

## Simulated features (clearly labelled in the UI)

- Reading or writing Android SMS, `SmsManager`, SIM slots, `SMS_DELIVER`, delivery reports: **not implemented**.
- SIM cards, their operator/line type/connection status: **synthetic demo objects**.
- Sending messages (inbox reply, test message, campaign queue): **local simulation only**.
  "Submitted" means queued in the prototype, never delivered by a carrier.
- Campaign statistics and delivery ratios: **simulated**.
- Operator limits: fixed server-side data from the operator announcement (no public source page), shown
  read-only. The 08:00–20:00 window is a privacy policy on top of the 00:00–23:59 daily counter.

## Known limitations

- Web prototype, not the native Android app; it cannot become the default SMS app, cannot access the system
  SMS database, SIM subscriptions or carrier reporting.
- IndexedDB is per-browser and per-device. Clearing site data deletes everything; the JSON backup is plain
  text and not encrypted.
- The first load needs network access; the service worker caches the app shell in production builds only.
  Offline behaviour is not a guarantee of this preview.
- The template is capped at the four documented variables; there is no MMS, no scheduling daemon, no cost
  calculation without a verified tariff, and the queue runs only while the page is open.
- Excel import reads the first worksheet only; complex merged files should be normalised first.
- Demo data is synthetic. Phone numbers use a fictitious `0912 000 0xxx` series.

## Tests executed (Chromium, real dev server)

| # | Test | Result |
| --- | --- | --- |
| 1 | Home, inbox, contacts, campaigns, SIM, compliance, settings, privacy render | Pass |
| 2 | No horizontal overflow at 360, 390, 412 and 1440 px | Pass |
| 3 | Wizard steps 1–8 with validation and progress | Pass |
| 4 | Approval blocked while operator rule is unknown | Pass (block + explanation shown) |
| 5 | Record verified rule → gate opens → test → approval | Pass |
| 6 | Queue start / pause / resume, progress counts | Pass |
| 7 | Send reply: queued → submitted → delivered labels | Pass |
| 8 | Archive conversation, reload, still archived | Pass |
| 9 | Manual category change | Pass |
| 10 | Delete conversation with confirmation | Pass |
| 11 | Contact create + duplicate warning + save | Pass |
| 12 | Group filter and bulk select | Pass |
| 13 | CSV import: mapping, 1 valid, invalid/duplicate/existing excluded | Pass |
| 14 | XLSX import: 2 valid rows imported | Pass |
| 15 | Audience without consent blocks progression | Pass |
| 16 | JSON backup export and restore via UI | Pass |
| 17 | Local persistence after full reload | Pass |
| 18 | No personal data leaves the browser (no backend requests in the network log) | Pass |

Not verified in a browser: downloads on a real mobile device, screen-reader behaviour, large fonts,
and the production service worker (development server does not register it).

## Recommended next steps

1. Kotlin Android client: SMS role/permissions, `SmsManager` with subscription IDs, delivery and sent
   broadcasts, encrypted local database and Android Keystore.
2. Move the fixed operator rules to the production server API so the owner can update them without an app release.
3. Encrypted backups with a user-held passphrase, plus import conflict resolution.
4. Campaign engine with resumable queue, retry policy, per-SIM throttling and real delivery reports.
5. Accessibility and RTL audit on device (TalkBack, enlarged fonts, long names).
6. Optional desktop companion for campaign authoring connected over local network (no cloud storage).
