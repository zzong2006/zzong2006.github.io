# Note navigation

The local transformer renders one folder at a time using the public
`explorerIndex.json` and `explorerDates.json`. The stock tree is disabled.
Folder buttons browse without leaving the article. The current folder title
links to its full listing. The target button returns to the article's folder.

Recent note slugs (up to 30) and the collapsed state stay in sessionStorage
for this tab. Scroll offsets are held in memory during Quartz navigation.
The explorer does not send reading history to a server.

## 먼저 읽기

Each folder shows up to two recommendations with a short reading tip.
Other notes stay in title order. Traffic and link counts have no weight.

- For an editorial pick, add the slug, reason and two example passages to
  `../explorer-dates-index/reading-list.js`. The emitter checks the current
  text against those passages. List prerequisites first for tie breaking.
- On deployment, `scripts/note-quality.mjs` reads the public content index.
  Gemini receives the title and text of one published note at a time.
  The queue prioritizes positive feedback, then recent edits. The judge
  checks clarity, a concrete example and practical insight. Each gets 0–2.
  Admission requires at least 5/6, a self-contained explanation, no major
  issue and two distinct passages found in the text. An AI label identifies automatic picks. A reading question can be
  edited in `../note-feedback/quality.js` for a specific revision without
  changing its score or bypassing the evidence checks. Empty notes and notes over 32,000 characters require manual review.
- A click sends a vote immediately. Selecting the other button changes it.
  The browser stores the last successful choice and number of changes for
  each note revision. Initial events keep their original up/down paths.
  Switch events include the change number and new choice, so switching
  back in one session uses a distinct path. No reader ID is added.
- The counter is aggregate. For each starting choice, subtract the number
  that switched once, add back those that switched twice, and so on.
  The dashboard shows raw events. Recommendations use the adjusted totals
  when the revision is next checked. Caching, blocked events and session
  deduplication can affect the estimates. Clearing browser data or using
  another device loses the prior choice.
- A manual pick starts at 6. Qualified scores receive a capped adjustment of
  `(up - down) / (up + down + 6)`. A note drops from the shortlist when at
  least three negative votes outnumber positive votes by at least two to one.
  A removed recommendation remains in the normal folder listing.

The Pages workflow refreshes up to 16 revisions on a push and 200 on
the daily schedule, favoring active recommendations and rotating older
checks. Counts may be cached by GoatCounter. Unchanged evaluations and
counts live in the Actions cache. Each run attempts up to eight new reviews,
with a daily limit of 16 while the cache is available. Cache eviction causes
the queue to restart. Increment the cache key version if the rubric changes.
Malformed results retry after a delay of one to seven days. Three such failures or a service error stop the batch. On API failure, existing results remain available. The basic Quartz build
works without secrets and uses only editorial picks.

Run `node --test plugins/note-feedback/quality.test.js` for offline checks.
