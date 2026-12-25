# Note navigation

The local transformer renders one folder at a time using the public
`explorerIndex.json` and `explorerDates.json`. The stock tree is disabled.
Folder buttons browse without leaving the article. The current folder title
links to its full listing. The target button returns to the article's folder.

Recent note slugs (up to 30) and the collapsed state stay in sessionStorage
for this tab. Scroll offsets are held in memory during Quartz navigation.
The explorer does not send reading history to a server.

## 먼저 읽기

Review the article in context before adding it to
`../explorer-dates-index/reading-list.js`. Check the explanation against a
worked example, look for a limitation or a decision the reader can apply,
and write a specific reason for opening the note. For two related tutorials,
put the prerequisite first. Leave a folder empty when unsure.

The emitter checks that the public note still contains the reviewed examples.
If the text changes, review the note again before updating the evidence.
Evidence strings only invalidate a prior choice. Matching them cannot promote
any other note. Each folder shows at most two reviewed notes, then the
remaining items by name. There are no votes, traffic or backlink scores.
