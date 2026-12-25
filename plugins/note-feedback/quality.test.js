import { test } from "node:test"
import assert from "node:assert/strict"
import { candidates, queue, rating, recommend } from "./quality.js"
import { tallyVotes } from "./votes.js"
import { isNote, revision } from "./version.js"

const text = "한 문서에서 여러 번 등장한 검색어의 점수는 어느 수준에서 포화된다."
const review = {
  clarity: 2,
  example: 2,
  insight: 2,
  standalone: true,
  problem: false,
  reason: "검색어가 여러 번 나오면 점수가 어떻게 바뀔까?",
  evidence: ["여러 번 등장한 검색어", "어느 수준에서 포화된다."],
}
const note = (slug, up = 0, down = 0) => ({ slug, text, record: { review, up, down } })

test("votes never promote an unassessed stub, unsupported reason or flawed answer", () => {
  for (const patch of [
    { reason: "성능 저하 없이 모든 문제를 해결할까?" },
    { reason: "전략과 결과를 체계적으로 서술함" },
    { problem: true },
    { standalone: false },
    { example: 0 },
    { clarity: 1, insight: 1 },
    { evidence: ["근거가 본문에 없다", review.evidence[1]] },
    { evidence: review.evidence.slice(1) },
    { reason: "<img src=invalid>한글입니다" },
  ]) {
    assert.equal(rating({ ...review, ...patch }, text), undefined)
  }
  assert.deepEqual(
    recommend([
      { slug: "x/a", text, record: { up: 500 } },
      { slug: "x/b", text: "link", record: { review, up: 50 } },
    ]),
    {},
  )
})

test("per-folder cap, negative feedback and independent editorial fallback", () => {
  const manual = { ...note("f/a"), manual: { order: 1, reason: "편집자 검토" } }
  const picks = recommend([
    manual,
    note("f/b", 1),
    note("f/c"),
    note("g/d", 0, 3),
    note("g/e", 0, 2),
  ])
  assert.deepEqual(Object.keys(picks).sort(), ["f/a", "f/b", "g/e"])
  assert.equal(picks["f/a"].order, 2)
  assert.equal(picks["f/b"].order, 1)
  assert.equal(picks["g/e"].order, 1)
  manual.record.down = 3
  assert.deepEqual(recommend([manual]), {})
})

test("new revisions discard both verdicts and votes, and only public notes are queued", () => {
  const page = { slug: "ml/a", content: text, filePath: "ml/a.md" }
  const pages = {
    "ml/a": page,
    "ml/b": { ...page, slug: "ml/b", unlisted: true },
    "ml/c": { ...page, slug: "ml/c", draft: true },
  }
  const cache = { [revision(page.slug, text)]: { review, up: 10 } }
  const meta = { files: {}, recommended: {} }
  assert.equal(queue(candidates(pages, meta, cache)).length, 0)
  page.content += " 새 버전"
  const items = queue(candidates(pages, meta, cache))
  assert.equal(items.length, 1)
  assert.deepEqual(items[0].record, {})
  assert.equal(queue([...items, { ...items[0], slug: "ml/z", record: { up: 1 } }])[0].slug, "ml/z")
  for (const s of ["index", "tags/rl", "resume/index", "ml/index", "private/test", "recent"])
    assert.equal(isNote(s, s + ".md"), false)
})

test("editing a reading tip cannot bypass evidence checks or transfer to revised text", () => {
  const legacy = { ...review, reason: "일반화한 옛 설명" }
  const id = "df40af513d582fb2a7d6"
  assert.equal(rating(legacy, text, id).score, 6)
  assert.equal(rating(legacy, text, "new"), undefined)
  assert.equal(rating(legacy, "링크만 남은 글", id), undefined)
})

test("previous votes remain valid and switches move a vote in either direction", async () => {
  const counts = { up: 1, down: 0 }
  const read = (kind) => counts[kind] ?? 0
  assert.deepEqual(await tallyVotes(read), { up: 1, down: 0 })
  counts["edit-1-down"] = 1
  assert.deepEqual(await tallyVotes(read), { up: 0, down: 1 })
  counts["edit-2-up"] = 1
  assert.deepEqual(await tallyVotes(read), { up: 1, down: 0 })
  counts["edit-3-down"] = 1
  assert.deepEqual(await tallyVotes(read), { up: 0, down: 1 })
})

test("mixed voters count once each and only the final totals affect ranking", async () => {
  const counts = { up: 2, down: 3, "edit-1-down": 2, "edit-1-up": 1, "edit-2-up": 1 }
  const read = (kind) => counts[kind] ?? 0
  const before = await tallyVotes(read)
  assert.deepEqual(before, { up: 2, down: 3 })
  assert(recommend([note("f/a", before.up, before.down)])["f/a"])
  counts["edit-2-down"] = 1
  const after = await tallyVotes(read)
  assert.deepEqual(after, { up: 1, down: 4 })
  assert.deepEqual(recommend([note("f/a", after.up, after.down)]), {})
})

test("inconsistent counts cannot add votes and failed reads never return partial totals", async () => {
  const counts = { up: 1, down: 0, "edit-1-down": 3 }
  assert.deepEqual(await tallyVotes((kind) => counts[kind] ?? 0), { up: 0, down: 1 })
  await assert.rejects(
    tallyVotes((kind) => {
      if (kind === "edit-1-down") throw new Error("unavailable")
      return 1
    }),
    /unavailable/,
  )
})

test("notes with no votes need only the original two counter requests", async () => {
  const reads = []
  const result = await tallyVotes((kind) => {
    reads.push(kind)
    return 0
  })
  assert.deepEqual(reads, ["up", "down"])
  assert.deepEqual(result, { up: 0, down: 0 })
})
