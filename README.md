# Jalan — Singapore driving theory practice

Live site: <https://yoyongler.github.io/jalan/>

A free, friendly practice site for Singapore's Basic Theory Test (BTT) and Final
Theory Test (FTT), built from the 799 question appearances in the BTT and FTT
screenshots (688 unique questions after de-duplication).

## Run it

Open `index.html` in a browser, or serve the folder:

```sh
python -m http.server 8000
```

Then visit <http://localhost:8000>.

No build step and no accounts. Everything (bookmarks, mistakes, stats, attempts
and in-progress sessions) stays in the browser's `localStorage`.

## What's inside

- `index.html`, `styles.css`, `app.js` — the site (single-page, vanilla HTML/CSS/JS)
- `about.html` — About, sources, privacy and disclaimer page
- `manifest.webmanifest`, `sw.js`, `assets/icon-*.png` — installable PWA with offline cache and stale-while-revalidate shell updates
- `assets/fonts/` — self-hosted Atkinson Hyperlegible and Bricolage Grotesque (with OFL licences)
- `data/meta.js` — small runtime metadata so the home page renders without loading the full question bank
- `data/questions.json` — canonical question bank, topics and papers (see `data/README.md`)
- `data/questions.js` — slim runtime question bank loaded on demand for quizzes; also works from `file://`
- `data/tests/` — one JSON file per test paper, referencing canonical question IDs
- `data/images/` — WebP cropped illustrations and image answer options

## Features

- **Study and Mock Test for every paper** — 6 BTT papers and 10 FTT papers.
  Study mode gives instant feedback; Mock Test hides answers until submit, has a
  countdown (one minute per question, matching the 50-question / 50-minute SPF
  format), lets you skip and flag questions, asks for confirmation before
  submitting, and marks unanswered questions as incorrect. Tests auto-submit when
  time runs out.
- **Mixed practice** — uses the active BTT or FTT tab, with an **All Papers**
  toggle to mix both; choose 10, 20 or all 688 questions, sampled without
  duplicates.
- **Practice by Topic** — 10 topic tags, with your weakest attempted topics shown
  first and per-topic accuracy once you have answered questions.
- **Quick modes** — Signs & Diagrams (questions with an illustration) and Unseen
  Questions.
- **Image answer options** — sign/arm-signal choices use a larger three-up grid.
- **Topic cards** — coverage bars with `X of Y tried, Z% correct`; only the
  weakest two topics with at least 5 questions tried get the amber highlight.
- **Mistake bank** — wrong answers (including blanks) collect across every paper
  and mode. A question leaves the bank after two correct answers in a row.
- **Bookmarks / flags** — bookmark any question in study mode or flag it during a
  mock test, then practise just your bookmarks.
- **Question palette** — clickable tiles in the quiz show answered, correct,
  incorrect, flagged and current states; jump to any visited question in study
  mode or any question in a mock test. On mobile the palette collapses behind a
  Question Map toggle.
- **Results and review** — pass verdict (90% pass mark), per-question map,
  filters for all / incorrect / unanswered / flagged questions, paged review
  rows with a sticky filter bar, expand all, paper + question context, and a
  "Practise This Question" link for single question retry. Paper attempts are
  tracked with best score, attempt count, last score and date.
- **Per-paper saved progress** — each paper and mode has its own saved session,
  so starting another paper does not overwrite the first. Paper rows show Resume
  when progress is waiting; the home card resumes the most recent session.
- **Home dashboard** — accuracy summary, Practise Mistakes, Bookmarks, Signs &
  Diagrams and Unseen Questions.
- **Official resources** — direct links to the latest Traffic Police BTT and FTT
  handbooks (PDF) and the official SPF online practice-set page.
- **Theme** — dark by default, with a labelled Dark / Light / System menu in
  the header.
- **Returning-user home** — the hero compacts once you have progress or stats so
  Resume and paper rows appear sooner; the last BTT/FTT tab is remembered.
- **Shareable hash routes** — `#/`, `#/papers/ftt`, `#/paper/BTT-1/12`,
  `#/mock/BTT-1/2`, `#/mixed/all/20/1`, `#/topic/signs-signals/1`,
  `#/set/pictures/1`, `#/mistakes/1`, `#/bookmarks/1`, `#/question/BTT-1-Q02`,
  `#/review/1`, `#/results`. Browser Back/Forward works and progress survives a
  refresh. Unknown routes fall back to home.
- **Keyboard play** — `A` / `B` / `C` (or `1` / `2` / `3`) answer, `Enter` or
  `→` next, `←` back, `S` or `N` skip an unanswered question, `F` bookmark/flag,
  and `?` opens the shortcut list.
- **Accessibility & mobile** — skip link, live region for feedback, focus moved
  to the new question heading, visible focus rings, explicit image dimensions,
  44px touch targets, safe-area insets, collapsed mobile score panel, reduced
  motion support, no horizontal overflow down to 320px.
- **Installable & offline** — web app manifest, app icons and a service worker
  that caches the app shell plus visited illustrations for offline practice.
- **Your Data** — export/import progress as JSON, clear mistakes and bookmarks,
  or clear all progress from the footer dialog.
- **Report a problem** — question-level report dialog; copies details to the
  clipboard and, when hosted on GitHub Pages, opens a prefilled GitHub issue.
- **Self-hosted fonts** — no third-party font requests; works offline.
- **About & Privacy** — static `about.html` covering sources, privacy, data
  storage, disclaimer, and links to official SPF resources.
- **Motion** — WAAPI question swaps, answer feedback, dialog open/close,
  results count-up, smooth review expand/collapse and staggered reveals, plus a
  bookmark toast. Respects `prefers-reduced-motion`; in-app scrolling stays
  instant for quick navigation.
- **Performance** — home renders from compact metadata while the full question
  bank loads on demand; WebP images; preloaded fonts and hero image; next-question
  media prefetch; stale-while-revalidate service worker for near-instant repeat visits.

## Storage keys

`localStorage` is versioned so the shape is clear:

| Key | Holds |
| --- | --- |
| `jalan.theme` | `dark` (default fallback), `light`, or `system` |
| `jalan.tab` | Last selected BTT / FTT home tab |
| `jalan.sessions.v2` | In-progress sessions, keyed per paper, mode, or practice set |
| `jalan.stats.v1` | Per-question seen / correct counts |
| `jalan.mistakes.v1` | Mistake bank with miss count and correct streak |
| `jalan.bookmarks.v1` | Bookmarked / flagged question IDs with timestamps |
| `jalan.attempts.v1` | Attempt history per paper (best, last, count, date) |
| `jalan.best.v1` | Best score per paper |
| `jalan.result.v1` | Last results snapshot (for the `#/results` deep link) |

## Deploying

The site is published on GitHub Pages at <https://yoyongler.github.io/jalan/>
by `.github/workflows/pages.yml` (GitHub Actions). Hash routes need no server
rewrite rules. On Cloudflare Pages or Netlify, leave the build command empty
and publish the repository root.

## Licensing & content

Question text and sign illustrations were extracted from a personal collection
of official BTT/FTT question screenshots. They are included here as a study aid
and are not affiliated with the Singapore Police Force or Traffic Police. Review
the content-rights position before redistributing or monetising the question
bank; the self-hosted fonts are under the SIL Open Font License (see
`assets/fonts/OFL-*.txt`).

## Notes

- BTT Test 1 contains 49 questions (Q01 is not in the source screenshots).
- Repeated screenshots are collapsed into one canonical question (799 paper
  appearances → 688 unique questions); papers reference canonical IDs, so mixed
  practice and mistake tracking never duplicate a question.
- Question text is reproduced as it appears in the source screenshots, including
  original typos; blank lines are shown as `_____`. No descriptive alt text is
  authored for sign/illustration questions so the site cannot give away answers.
- Not affiliated with the Singapore Traffic Police or any driving test centre.
