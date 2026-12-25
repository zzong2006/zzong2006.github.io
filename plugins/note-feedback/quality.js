import { isNote, revision } from "./version.js"

const clean = (text) => text.replace(/\s+/gu, " ").trim()

// Copy edits for reviewed revisions only. These cannot qualify a note or change its score.
const questions = new Map([
  ["7ce08b48a18e4eb8e6ad", "n을 키우면 왜 처음 보는 단어 조합이 늘어날까?"],
  ["df40af513d582fb2a7d6", "수학을 가르친 뒤 코딩만 연습시키면 어떻게 될까?"],
  ["f1ad7414760eabc37e1f", "32GB 메모리로 100GB 인덱스를 어떻게 읽을까?"],
  ["0356d0f465a54ca998f0", "게시글 3천만 건을 분류할 때 비용을 어떻게 줄일까?"],
])

// Validate both new and cached decisions against the published text.
export function rating(review, text, id) {
  if (!review || review.standalone !== true || review.problem !== false) return
  const scores = [review.clarity, review.example, review.insight]
  if (!scores.every((x) => x === 1 || x === 2)) return
  const score = scores.reduce((a, b) => a + b)
  const { evidence } = review
  const reason = questions.get(id) ?? review.reason
  if (
    score < 5 ||
    typeof reason !== "string" ||
    !/[가-힣]/u.test(reason) ||
    reason.length < 8 ||
    reason.length > 42 ||
    !reason.endsWith("?") ||
    /저하 없이|항상 |무조건|보장하는|완벽/.test(reason) ||
    /[<>\n\r]|https?:/i.test(reason)
  )
    return
  if (!Array.isArray(evidence) || evidence.length !== 2) return
  const body = clean(text)
  if (
    !evidence.every(
      (x) =>
        typeof x === "string" && clean(x).length >= 6 && x.length <= 120 && body.includes(clean(x)),
    )
  )
    return
  const [a, b] = evidence.map(clean)
  if (a.includes(b) || b.includes(a)) return
  return { score, reason }
}

export function candidates(pages, meta, cache) {
  return Object.entries(pages).flatMap(([slug, page]) => {
    if (!isNote(slug, page.filePath) || page.unlisted || page.draft || page.slug !== slug) return []
    const id = revision(slug, page.content)
    return [
      {
        slug,
        id,
        text: page.content,
        title: page.title,
        modified: meta.files[slug] ?? 0,
        manual: meta.recommended[slug],
        record: cache[id] ?? {},
      },
    ]
  })
}

// Feedback can sort qualified articles or withdraw a recommendation. It can
// never qualify an article on its own, regardless of the number of votes.
export function recommend(notes) {
  const ranked = []
  for (const { slug, text, manual, record, id } of notes) {
    const { up = 0, down = 0 } = record
    if (down >= 3 && down >= 2 * up) continue
    const base = manual ? { reason: manual.reason, score: 6 } : rating(record.review, text, id)
    if (!base) continue
    const adjustment = (up - down) / (up + down + 6)
    ranked.push({
      slug,
      reason: base.reason,
      score: base.score + adjustment,
      source: manual ? "editor" : "ai",
      order: manual?.order ?? 3,
    })
  }
  ranked.sort((a, b) => b.score - a.score || a.order - b.order || a.slug.localeCompare(b.slug))
  const counts = new Map()
  const selected = {}
  for (const { slug, reason, source } of ranked) {
    const folder = slug.slice(0, slug.lastIndexOf("/"))
    const order = (counts.get(folder) ?? 0) + 1
    if (order > 2) continue
    counts.set(folder, order)
    selected[slug] = { order, reason, source }
  }
  return selected
}

export function queue(notes) {
  return notes
    .filter((n) => !n.manual && n.record.review === undefined && n.text.trim())
    .sort(
      (a, b) =>
        (b.record.up || 0) - (a.record.up || 0) ||
        b.modified - a.modified ||
        a.slug.localeCompare(b.slug),
    )
}
