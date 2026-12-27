"use strict"
const $ = (id) => document.getElementById(id)
let docs = [],
  notes = {},
  doc,
  at = "all",
  timer,
  messageTimer,
  writing = false
let readingList = []
const rootId = (d) => d.originalId || d.id
const listIndex = (d) => readingList.findIndex((item) => rootId(item) === rootId(d))
const dirty = new Set(),
  current = () => notes[doc.id]
let chunks = [],
  articleText = "",
  focused = null,
  pending = null,
  dragging = false
const bar = $("selectionBar")
function indexPassages() {
  chunks = []
  articleText = ""
  for (const el of $("reader").querySelectorAll("#title,.head h2,.head h3,.passage")) {
    if (articleText) articleText += "\n"
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (!node.length) continue
      const start = articleText.length
      articleText += node.data
      chunks.push({ node, start, end: articleText.length })
    }
  }
}
function rangeOf(q) {
  if (!q || articleText.slice(q.start, q.end) !== q.quote) return null
  const a = chunks.find((c) => c.end > q.start),
    b = chunks.findLast((c) => c.start < q.end)
  if (!a || !b || a.start > q.start || b.end < q.end) return null
  const r = new Range()
  r.setStart(a.node, q.start - a.start)
  r.setEnd(b.node, q.end - b.start)
  return r
}
function paint() {
  if (!globalThis.CSS?.highlights) return
  const groups = {
    praised: new Highlight(),
    unclear: new Highlight(),
    commented: new Highlight(),
    targetQuote: new Highlight(),
  }
  for (const v of Object.values(current().parts)) {
    if (!v.quote) continue
    const r = rangeOf(v)
    if (r) groups[v.good === v.weak ? "commented" : v.good ? "praised" : "unclear"].add(r)
  }
  const active = rangeOf(focused)
  if (active) {
    if (!current().parts[at]) groups.commented.add(active)
    groups.targetQuote.add(active)
  }
  for (const [name, h] of Object.entries(groups)) CSS.highlights.set(name, h)
}
function locate() {
  if (!focused) {
    $(at === "all" ? "reader" : at).scrollIntoView()
    return
  }
  const r = rangeOf(focused)
  if (!r) {
    toast("원문이 바뀌어 위치를 찾지 못했어요.")
    return
  }
  if (!globalThis.CSS?.highlights) {
    getSelection().removeAllRanges()
    getSelection().addRange(r)
  }
  const rect = r.getBoundingClientRect()
  window.scrollBy(0, rect.top - Math.max(92, (innerHeight - rect.height) / 2))
}
function dismiss() {
  pending = null
  bar.hidden = true
}
function selected() {
  if (!doc || dragging) return
  const s = getSelection()
  dismiss()
  if (!s.rangeCount || s.isCollapsed) return
  const r = s.getRangeAt(0)
  if (!$("reader").contains(r.startContainer) || !$("reader").contains(r.endContainer)) return
  const selectedChunks = chunks.filter((c) => r.intersectsNode(c.node))
  const first = selectedChunks[0],
    last = selectedChunks.at(-1)
  if (!first) return
  const a = first.start + (r.startContainer === first.node ? r.startOffset : 0)
  const b = last.start + (r.endContainer === last.node ? r.endOffset : last.node.length)
  const raw = articleText.slice(a, b),
    quote = raw.trim()
  if (!quote) return
  const start = a + raw.length - raw.trimStart().length
  pending = { start, end: start + quote.length, quote }
  positionBar()
}
function positionBar() {
  if (!pending) return
  const r = rangeOf(pending)
  if (!r) return dismiss()
  const rects = Array.from(r.getClientRects()).filter(
    (x) => x.width && x.bottom > 64 && x.top < innerHeight,
  )
  if (!rects.length) {
    bar.hidden = true
    return
  }
  bar.hidden = false
  const first = rects[0],
    last = rects.at(-1),
    h = bar.offsetHeight,
    w = bar.offsetWidth
  const above = first.top > h + 78,
    anchor = above ? first : last
  bar.style.left =
    Math.max(6, Math.min(innerWidth - w - 6, (anchor.left + anchor.right - w) / 2)) + "px"
  bar.style.top = Math.min(innerHeight - h - 6, above ? first.top - h - 9 : last.bottom + 9) + "px"
}
function quick(kind) {
  if (!pending) return
  const q = pending,
    key = "q" + q.start + "-" + q.end
  dismiss()
  getSelection().removeAllRanges()
  pick(key, false, q)
  if (kind !== "memo" && $(kind).getAttribute("aria-pressed") !== "true") $(kind).click()
  if (kind === "memo") {
    if (innerWidth <= 760) $("panel").scrollIntoView()
    $("note").focus({ preventScroll: true })
    if (innerWidth > 760) $("panel").scrollTop = 0
  } else if (innerWidth <= 760) toast("표시한 구절을 누르면 메모를 덧붙일 수 있어요.")
}
bar.onpointerdown = (e) => e.preventDefault()
$("quickGood").onclick = () => quick("good")
$("quickWeak").onclick = () => quick("weak")
$("quickMemo").onclick = () => quick("memo")
$("dismiss").onclick = () => {
  dismiss()
  getSelection().removeAllRanges()
}
document.addEventListener("pointerdown", (e) => {
  if (!bar.contains(e.target)) {
    dragging = e.pointerType === "mouse"
    dismiss()
  }
})
document.addEventListener("pointerup", (e) => {
  dragging = false
  if (!bar.contains(e.target)) requestAnimationFrame(selected)
})
document.addEventListener("pointercancel", () => {
  dragging = false
})
document.addEventListener("selectionchange", selected)
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && pending) $("dismiss").click()
})
document.addEventListener("scroll", positionBar, true)
window.addEventListener("resize", positionBar)
$("reader").addEventListener("click", (e) => {
  if (!getSelection().isCollapsed || e.target.closest("button,a")) return
  const pos = document.caretPositionFromPoint?.(e.clientX, e.clientY)
  const r = pos ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY)
  const node = pos?.offsetNode || r?.startContainer,
    offset = pos?.offset ?? r?.startOffset
  const chunk = chunks.find((c) => c.node === node)
  if (!chunk) return
  const index = chunk.start + offset
  const hits = Object.entries(current().parts).filter(
    ([, v]) => v.quote && index >= v.start && index <= v.end,
  )
  if (!hits.length) return
  const i = hits.findIndex(([key]) => key === at)
  pick(hits[(i + 1) % hits.length][0])
  if (innerWidth <= 760) $("panel").scrollIntoView()
})
$("locate").onclick = locate
$("removeQuote").onclick = () => {
  if (!focused) return
  if ($("note").value.trim() && !confirm("이 구절에 쓴 메모와 평가를 삭제할까요?")) return
  delete current().parts[at]
  current().done = false
  pick("all")
  queue()
}
function toast(text) {
  clearTimeout(messageTimer)
  $("toast").textContent = text
  $("toast").hidden = false
  messageTimer = setTimeout(() => ($("toast").hidden = true), 3500)
}
function button(target, text, click, active = false) {
  const b = document.createElement("button")
  b.type = "button"
  b.textContent = text
  b.onclick = click
  if (active) b.className = "active"
  target.append(b)
  return b
}
function status() {
  $("saved").textContent = dirty.size ? "저장 중" : "저장 완료"
}
function update() {
  const left = readingList.filter((d) => !notes[d.id].done).length
  $("progress").textContent = left ? "남은 글 " + left + "개" : "모두 완료"
  $("articles").replaceChildren()
  let lastGroup = ""
  for (const d of readingList) {
    const group =
      d.cycle === readingList[0].cycle && d.cycle
        ? d.originalId
          ? "이번 구성 수정안"
          : "새 글"
        : "이전 검수"
    if (group !== lastGroup) {
      const label = document.createElement("span")
      label.className = "listLabel"
      label.textContent = group
      $("articles").append(label)
      lastGroup = group
    }
    const n = notes[d.id]
    const entry = button(
      $("articles"),
      (n.done ? "✓ " : Object.keys(n.parts).length ? "✎ " : "") + d.title,
      () => open(d),
      rootId(d) === rootId(doc),
    )
    entry.title = d.title + (d.versionName ? " · " + d.versionName : "")
  }
  $("marked").replaceChildren()
  const marks = current().parts
  $("count").textContent = Object.keys(marks).length + "곳"
  for (const [key, title] of locations()) {
    const v = marks[key]
    if (!v) continue
    const text =
      [v.good ? "좋음" : "", v.weak ? "아쉬움" : ""].filter(Boolean).join(" · ") || "메모"
    const item = button($("marked"), text + "  ·  " + title, () => pick(key, true), key === at)
    item.title = v.quote || title
  }
  for (const s of doc.sections) {
    const el = $(s.id)
    el.classList.toggle("chosen", s.id === at)
    el.querySelector("button").textContent = marks[s.id]
      ? "의견 보기"
      : s.id === at
        ? "선택됨"
        : "의견 남기기"
  }
  $("finish").textContent = current().done ? "다음 글 →" : "검수 완료하고 다음 글 →"
  $("later").textContent = at !== "all" ? "글 전체에 의견 남기기" : "건너뛰기"
  $("removeQuote").hidden = !marks[at]
  paint()
}
function locations() {
  const choices = [["all", "글 전체"], ...doc.sections.map((s) => [s.id, s.title])]
  const q = Object.entries(current().parts).filter(([, v]) => v.quote)
  if (focused && !current().parts[at]) q.push([at, focused])
  for (const [k, v] of q.sort((a, b) => a[1].start - b[1].start)) {
    const text = v.quote.replace(/\s+/g, " ")
    choices.push([k, "“" + text.slice(0, 28) + (text.length > 28 ? "…" : "") + "”"])
  }
  return choices
}
function pick(key, scroll = false, quote = null) {
  at = key
  const v = current().parts[key] || {}
  focused = v.quote ? { start: v.start, end: v.end, quote: v.quote } : quote
  $("where").replaceChildren(...locations().map(([k, t]) => new Option(t, k)))
  $("where").value = key
  $("quoteBox").hidden = !focused
  $("quote").textContent = focused?.quote || ""
  $("resume").hidden = key === "all"
  for (const k of ["good", "weak"]) $(k).setAttribute("aria-pressed", String(!!v[k]))
  $("note").value = v.note || ""
  update()
  if (scroll) locate()
}
function open(d) {
  dismiss()
  getSelection().removeAllRanges()
  doc = d
  history.replaceState(null, "", "#" + d.id)
  $("number").textContent =
    (d.versionName || "원문") + "  " + (listIndex(d) + 1) + " / " + readingList.length
  const versions = docs.filter((v) => (v.originalId || v.id) === (d.originalId || d.id))
  $("versions").hidden = versions.length < 2
  $("versions").replaceChildren()
  for (const v of versions) {
    const tab = button(
      $("versions"),
      v.versionName || "원문",
      () => {
        if (doc === v) return
        const key = focused
          ? chunks.find((c) => c.end > focused.start)?.node.parentElement.closest("section")?.id
          : at
        open(v)
        if (key && v.sections.some((s) => s.id === key)) pick(key, true)
      },
      d === v,
    )
    tab.setAttribute("aria-pressed", String(d === v))
  }
  $("source").href = d.url
  $("title").textContent = d.title
  $("prompt").textContent = d.prompt
  $("reader").hidden = $("panel").hidden = false
  $("toc").replaceChildren()
  $("body").replaceChildren()
  for (const s of d.sections) {
    const section = document.createElement("section")
    section.id = s.id
    const head = document.createElement("div")
    head.className = "head"
    const title = document.createElement(s.level === 1 ? "h2" : "h3")
    title.textContent = s.title
    head.append(title)
    button(head, "의견 남기기", () => {
      pick(s.id)
      if (innerWidth <= 760) $("panel").scrollIntoView()
      $("where").focus({ preventScroll: true })
    }).setAttribute("aria-label", s.title + " 의견 남기기")
    section.append(head)
    // Body HTML is pre-rendered locally with Markdown raw HTML disabled.
    const body = document.createElement("div")
    body.className = "passage"
    body.innerHTML = s.html
    section.append(body)
    $("body").append(section)
    const b = button($("toc"), s.title, () => pick(s.id, true))
    if (s.level > 1) b.classList.add("nested")
  }
  indexPassages()
  pick("all")
  $("panel").scrollTop = 0
  window.scrollTo(0, 0)
}
async function flush() {
  clearTimeout(timer)
  if (writing) return
  writing = true
  try {
    while (dirty.size) {
      const id = dirty.values().next().value,
        n = notes[id],
        payload = JSON.stringify(n)
      const res = await fetch("/flow-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: new Blob([payload]).size < 60000,
      })
      const result = await res.json()
      if (!res.ok) throw Error(result.error)
      if (JSON.stringify(n) === payload) dirty.delete(id)
      n.revision = result.revision
    }
    status()
  } catch (e) {
    $("saved").textContent = "저장 재시도"
    toast(e.message || "저장에 실패했어요. 다시 시도해 주세요.")
  } finally {
    writing = false
  }
}
function queue() {
  dirty.add(doc.id)
  update()
  status()
  clearTimeout(timer)
  timer = setTimeout(flush, 250)
}
function edit() {
  const n = current(),
    good = $("good").getAttribute("aria-pressed") === "true",
    weak = $("weak").getAttribute("aria-pressed") === "true",
    note = $("note").value
  if (good || weak || note.trim()) n.parts[at] = { ...focused, good, weak, note }
  else delete n.parts[at]
  n.done = false
  queue()
}
function next() {
  const start = listIndex(doc)
  if (doc !== readingList[start] && !notes[readingList[start].id].done) {
    open(readingList[start])
    return
  }
  for (let k = 1; k < readingList.length; k++) {
    const d = readingList[(start + k) % readingList.length]
    if (!notes[d.id].done) {
      open(d)
      return
    }
  }
  if (current().done) toast("구성 검수를 모두 마쳤어요. 글 목록에서 의견을 다시 볼 수 있어요.")
  else toast("이 글이 마지막이에요.")
}
$("where").onchange = () => pick($("where").value, innerWidth > 760)
$("resume").onclick = locate
for (const k of ["good", "weak"])
  $(k).onclick = () => {
    $(k).setAttribute("aria-pressed", String($(k).getAttribute("aria-pressed") !== "true"))
    edit()
  }
$("note").oninput = edit
$("finish").onclick = async () => {
  if (!Object.keys(current().parts).length) {
    toast("좋았거나 아쉬운 부분을 표시하거나 메모를 남겨 주세요.")
    return
  }
  const key = doc.id
  current().done = true
  queue()
  $("finish").disabled = true
  while (writing) await new Promise((r) => setTimeout(r, 40))
  await flush()
  $("finish").disabled = false
  if (key === doc.id && !dirty.has(key) && current().done) next()
}
$("later").onclick = () => (at !== "all" ? pick("all") : next())
$("saved").onclick = () =>
  dirty.size ? flush() : toast("feedback/flow-reviews.json에 저장돼요. GitHub 반영은 별도예요.")
window.addEventListener("beforeunload", (e) => {
  if (dirty.size) {
    flush()
    e.preventDefault()
    e.returnValue = ""
  }
})
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flush()
})
window.addEventListener("hashchange", () => {
  const d = docs.find((d) => d.id === location.hash.slice(1))
  if (d) open(d)
})
Promise.all(["/flow-content", "/flow-notes"].map((url) => fetch(url).then((r) => r.json())))
  .then(([articles, saved]) => {
    docs = articles
    notes = saved
    const superseded = new Set(docs.map((d) => d.originalId).filter(Boolean))
    readingList = docs
      .filter((d) => !superseded.has(d.id))
      .sort((a, b) => (b.cycle || 0) - (a.cycle || 0))
    for (const d of docs) notes[d.id] ??= { id: d.id, revision: 0, done: false, parts: {} }
    if (innerWidth <= 1100) $("contents").open = false
    open(
      docs.find((d) => d.id === location.hash.slice(1)) ||
        readingList.find((d) => !notes[d.id].done) ||
        readingList[0],
    )
    status()
  })
  .catch(() => {
    $("saved").textContent = "불러오기 실패"
    toast("작업실을 다시 열어 주세요.")
  })
