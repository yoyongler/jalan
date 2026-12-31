# Jalan

**Free Singapore BTT & FTT driving theory practice.**

Live site: <https://yoyongler.github.io/jalan/>

Jalan is a static, offline-capable web app for practising Singapore's Basic Theory Test (BTT) and Final Theory Test (FTT). It covers all 16 papers (6 BTT, 10 FTT) and 688 unique questions, with instant-feedback study mode, timed mock tests, topic practice, a mistake bank, bookmarks and progress tracking.

Everything runs in the browser with no accounts, no backend, no cookies and no analytics.

## Quick start

Open `index.html` directly, or serve the folder locally:

```sh
python -m http.server 8000
```

Then visit <http://localhost:8000>.

The core app works from `file://`. Service worker offline support and PWA installation require `http://localhost` or HTTPS.

There is no build step and no runtime dependencies.

## Features

### Practice modes

- **Study mode** for every paper — answer each question and get immediate feedback with the correct answer shown when needed.
- **Mock tests** for every paper — answers stay hidden until submission, with a one-minute-per-question countdown (50 minutes for a 50-question paper), skipping, flagging, a submission confirmation and automatic submission when time expires. The pass mark is 90%; unanswered questions count as incorrect.
- **Mixed practice** — sample 10, 20 or all questions from the active BTT/FTT tab, or enable **All Papers** to mix both.
- **Topic practice** — 10 topics; your weakest attempted topics are listed first, and topic cards show coverage (`X of Y tried, Z% correct`) with a coverage bar.
- **Quick sets** — Signs & Diagrams (all 136 illustrated questions) and Unseen Questions (anything not yet answered).
- **Single-question retry** — jump straight to a question from the results review.

### Progress and review

- **Mistake bank** — wrong answers and blanks are collected across all papers and modes. A question clears after two consecutive correct answers.
- **Bookmarks and flags** — bookmark questions in study mode or flag them in mock tests, then practise only those.
- **Question map** — clickable palette tiles show answered, correct, incorrect, flagged and current states. Jump to any visited question in study mode or any question in a mock test.
- **Results and review** — pass/fail verdict, per-question palette, filters for all/incorrect/unanswered/flagged, paged review rows with a sticky filter bar, expand/collapse and direct practice links.
- **Attempt history** — per-paper attempts, best score, last score, count and date.
- **Per-paper saved sessions** — each paper and mode keeps its own in-progress session, so starting another paper never overwrites the first.
- **Home dashboard** — accuracy summary, quick actions for mistakes, bookmarks, signs & diagrams and unseen questions, plus a resume card for the most recent session.

### Experience

- **Dark by default** — labelled Dark / Light / System theme menu; last BTT/FTT tab is remembered.
- **Shareable hash routes** — refresh, deep-link and use browser Back/Forward; see [Routes](#routes).
- **Keyboard play** — see [Keyboard shortcuts](#keyboard-shortcuts).
- **Your Data** — export/import progress as JSON, clear mistakes and bookmarks, or clear all saved progress.
- **Report a problem** — question-level report dialog; copies details to the clipboard and opens a prefilled GitHub issue when hosted on GitHub Pages.
- **Official resources** — direct links to the latest Traffic Police BTT and FTT handbooks (PDF) and the SPF online practice-set page.
- **About & Privacy** — `about.html` documents sources, local storage, privacy and the disclaimer.

### Accessibility, motion and performance

- **Accessible** — skip link, live region announcements, focus moved to the new question heading, visible focus rings, explicit image dimensions, 44px touch targets, safe-area insets, reduced-motion support and no horizontal overflow at 320px.
- **Motion** — WAAPI question transitions, answer feedback, bookmark toast, dialog open/close, results count-up, review expand/collapse and staggered reveals. All motion respects `prefers-reduced-motion`; in-app scrolling stays instant.
- **Fast first load** — the home page renders from compact metadata (`data/meta.js`); the full question bank is loaded on demand only when a quiz opens.
- **Image optimisations** — 199 WebP illustrations and option images, down from 2.85 MB of JPEGs to about 0.9 MB; next-question media is prefetched during idle time.
- **Offline-ready PWA** — manifest, app icons, self-hosted fonts and a service worker. Static media uses cache-first; the app shell uses stale-while-revalidate for near-instant repeat visits.
- **Fonts** — self-hosted Atkinson Hyperlegible and Bricolage Grotesque (SIL OFL); no third-party font requests.

## Routes

| Route | View |
| --- | --- |
| `#/` | Home |
| `#/papers/btt`, `#/papers/ftt` | Home with paper tab selected |
| `#/paper/BTT-1/12` | Study BTT Test 1 at question 12 (question number optional) |
| `#/mock/BTT-1/2` | Mock test BTT Test 1 at question 2 |
| `#/mixed/all/20/1` | Mixed practice, all papers, 20 questions, position 1 |
| `#/topic/signs-signals/1` | Topic practice |
| `#/set/pictures/1`, `#/set/unseen/1` | Signs & Diagrams / Unseen Questions |
| `#/mistakes/1`, `#/bookmarks/1` | Mistake bank / bookmarks practice |
| `#/question/BTT-1-Q02` | Single-question practice |
| `#/review/1` | Retry a missed-question set |
| `#/results` | Last results snapshot |

Unknown routes fall back to home.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `A`, `B`, `C` or `1`, `2`, `3` | Choose an answer |
| `Enter` or `→` | Next question / submit on last question |
| `←` | Previous question |
| `S` or `N` | Skip an unanswered question |
| `F` | Bookmark or flag the current question |
| `?` | Open the shortcut list |

## Data and content

| Metric | Value |
| --- | ---: |
| Papers | 16 (6 BTT, 10 FTT) |
| Question appearances | 799 |
| Unique questions | 688 |
| BTT / FTT appearances | 299 / 500 |
| Illustrated questions | 136 |
| Topic tags | 10 |
| Image assets | 199 WebP files |

Topics: `signs-signals`, `rules-right-of-way`, `speed-safety`, `parking-stopping`, `vehicle-controls`, `emergencies`, `law-offences`, `expressway`, `sharing-road`, `general`.

The question bank was extracted from a personal collection of BTT and FTT question screenshots. Repeated questions are collapsed into canonical IDs: papers reference those IDs, so mixed practice, mistake tracking and review never duplicate a question. Question text is reproduced verbatim, including original typos; blank lines render as `_____`. No descriptive alt text is authored for signs or illustrations, so the site does not give away answers.

BTT Test 1 contains 49 questions because Q01 is absent from the source screenshots; all other papers have 50.

See [`data/README.md`](data/README.md) for the dataset schema and provenance fields.

## Project structure

```
.
├── index.html                  App shell and dialogs
├── about.html                  About, sources, privacy and disclaimer
├── styles.css                  Compiled/minified styles
├── app.js                      Compiled/minified application
├── sw.js                       Service worker (offline + SWR shell cache)
├── manifest.webmanifest        PWA manifest
├── robots.txt, sitemap.xml     Search indexing
├── assets/
│   ├── fonts/                  Self-hosted woff2 fonts + OFL licences
│   ├── icon.svg, icon-*.png    App icons
│   └── og-cover.jpg            Social sharing card
├── data/
│   ├── meta.js                 Lightweight home-page metadata
│   ├── questions.js            Runtime question bank (loaded on demand)
│   ├── questions.json          Canonical dataset with provenance
│   ├── tests/                  Per-paper JSON files
│   ├── images/                 WebP illustrations and image options
│   └── README.md               Dataset documentation
└── .github/workflows/pages.yml GitHub Pages deployment
```

## Local storage

All state is stored locally in `localStorage`:

| Key | Holds |
| --- | --- |
| `jalan.theme` | `dark` (default fallback), `light`, or `system` |
| `jalan.tab` | Last selected BTT / FTT home tab |
| `jalan.sessions.v2` | In-progress sessions keyed per paper, mode or practice set |
| `jalan.stats.v1` | Per-question seen / correct counts |
| `jalan.mistakes.v1` | Mistake bank with miss count and correct streak |
| `jalan.bookmarks.v1` | Bookmarked / flagged question IDs with timestamps |
| `jalan.attempts.v1` | Attempt history per paper |
| `jalan.best.v1` | Best score per paper |
| `jalan.result.v1` | Last results snapshot for the `#/results` deep link |

Clearing browser storage permanently removes saved progress. Use **Your Data → Export Progress** in the footer to back it up.

## Deployment

The site is deployed to GitHub Pages at <https://yoyongler.github.io/jalan/> by [`.github/workflows/pages.yml`](.github/workflows/pages.yml) on pushes to `main`.

To deploy a fork:

1. Enable **Settings → Pages → Source → GitHub Actions**.
2. Push to `main`.

Hash routing needs no server rewrite rules. For Cloudflare Pages or Netlify, leave the build command empty and publish the repository root.

## Development notes

- `app.js` and `styles.css` are committed minified. Readable pre-minified sources are preserved in git history at commit `2d69eb4`.
- Bump `CACHE` in `sw.js` when changing cached shell files (`index.html`, `about.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `data/meta.js`, `data/questions.js` or fonts/icons) so returning visitors receive the new shell.
- `data/questions.json` is the canonical dataset. `data/meta.js` and the runtime `data/questions.js` are generated from it; update all three together when editing question data.
- The app uses modern browser APIs: WAAPI, CSS custom properties, WebP, `IntersectionObserver`, `dialog`, service workers and (where supported) `requestIdleCallback`.
- When adding or changing images, keep `imageWidth` / `imageHeight` metadata accurate so the layout reserves space.

## Content and licensing

Jalan is an independent study aid and is not affiliated with the Singapore Police Force, the Traffic Police, or any driving test centre.

Question text and sign illustrations were extracted from a personal collection of official BTT/FTT question screenshots and are included here as a study aid. No open-source licence has been assigned to the application code or question content; unless a licence is added, all rights are reserved by the repository owner. Review the content-rights position before redistributing or monetising the question bank.

The self-hosted fonts are distributed under the SIL Open Font License; licence texts are in `assets/fonts/OFL-*.txt`.
