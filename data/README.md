# Singapore Driving Theory Test Questions — structured dataset

Extracted from the `Driving Questions` screenshot folder (BTT and FTT papers).

## Files

- `questions.json` — canonical question bank plus test papers and topics (includes `source`/`sources` provenance).
- `meta.js` — compact runtime metadata (`window.JALAN_META`: counts, topics, test paper metadata and question-to-topic map) for fast home-page rendering.
- `questions.js` — slim runtime question bank (`window.JALAN_DATA`) loaded on demand when a quiz opens; strips provenance fields and works from `file://`.
- `tests/btt-1.json` … `tests/btt-6.json`, `tests/ftt-1.json` … `tests/ftt-10.json` — one file per test paper. Each references canonical question IDs.
- `images/` — cropped images:
  - `<ID>.webp` — the illustration/sign shown with a question.
  - `<ID>-<A|B|C>.webp` — image answer options for the "which sign / arm signal" questions.

## Dataset schema

Top-level keys:

| Key | Description |
| --- | --- |
| `title`, `source` | Dataset labels. |
| `counts` | `total` (799 paper appearances), `unique` (688 canonical questions), `BTT` (299), `FTT` (500), `papers` (16). |
| `topics` | `[{ id, label, count }]` — topic tags used for topic practice. |
| `tests` | `[{ id, testType, testNumber, label, questionCount, items: [{ id, questionNumber }] }]` — papers reference canonical question IDs. |
| `questions` | The canonical question bank (688 unique questions). |

Each canonical question:

```json
{
  "id": "BTT-1-Q02",
  "testType": "BTT",
  "testNumber": 1,
  "questionNumber": 2,
  "question": "This sign means that",
  "options": [
    { "label": "A", "text": "You must keep left to allow other vehicles to overtake.", "image": null, "imageWidth": null, "imageHeight": null },
    { "label": "B", "text": "You must turn left.", "image": null, "imageWidth": null, "imageHeight": null },
    { "label": "C", "text": "You must look out for traffic from the right before proceeding straight ahead.", "image": null, "imageWidth": null, "imageHeight": null }
  ],
  "answer": "B",
  "image": "images/BTT-1-Q02.webp",
  "imageWidth": 281,
  "imageHeight": 212,
  "topic": "signs-signals",
  "source": "BTT/BTT Test 1/BTT_E_P1_Q02.jpg",
  "sources": ["BTT/BTT Test 1/BTT_E_P1_Q02.jpg"]
}
```

Notes:

- `questions` is deduplicated: 799 paper appearances collapse to 688 unique questions
  (110 duplicate groups, 111 extra copies). A repeated question shares one canonical ID
  and lists every screenshot it came from in `sources`. `testType`, `testNumber`,
  `questionNumber` and `id` record its first appearance.
- `tests[].items` are what reproduce the 799-question papers (Question 1 is missing from
  BTT Test 1, so that paper has 49 items).
- `answer` is the option label (`A`, `B`, or `C`) of the highlighted "Correct answer" cell.
- `image` is null when the question has no illustration; image paths are relative to this
  `data/` folder and use WebP for fast loading. `imageWidth` / `imageHeight` record the
  pixel dimensions so the site can reserve layout space. Ten duplicate illustration files
  from repeated questions are no longer referenced by the canonical bank.
- For image-option questions, `text` is null and `image` points to the cropped option picture.
- `topic` is one of: `signs-signals`, `rules-right-of-way`, `speed-safety`,
  `parking-stopping`, `vehicle-controls`, `emergencies`, `law-offences`, `expressway`,
  `sharing-road`, `general`. Topics are assigned with keyword rules and are a rough guide,
  not an official syllabus mapping.
- Text is reproduced as it appears in the source screenshots, including original typos
  (e.g. "maximun", "Car \"B'", missing leading "I" in FTT-7 Q47). Blank lines in
  questions are rendered as `_____`.
