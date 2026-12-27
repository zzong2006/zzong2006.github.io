"use strict"
const $ = (id) => document.getElementById(id)
const icons = {
  menu: "M3 6h18M3 12h18M3 18h18",
  x: "M6 6l12 12M6 18 18 6",
  cloud: "M7 18H6a5 5 0 0 1-.8-9.9A7 7 0 0 1 18.8 9a4.5 4.5 0 0 1 .3 8.8M9 15l3 3 5-6",
  stack: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  book: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
  external: "M6 18 18 6M7 6h11v11",
  page: "M14 2H5v20h14V7l-5-5v5h5M8 12h8M8 16h6",
  pen: "M4 15 16 3q1-1 2 0l3 3q1 1 0 2L9 20 3 21zM14 5l5 5M4 15l5 5",
  undo: "M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3",
  note: "M4 3h16v12l-6 6H4zM14 21v-6h6M8 8h8M8 12h4",
  left: "m15 5-7 7 7 7",
  right: "m9 5 7 7-7 7",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  plus: "M12 4v16M4 12h16",
  check: "M5 12l5 5 9-10",
  download: "M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5",
}
function svg(name, size = 18) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    icons[name] +
    '"/></svg>'
  )
}
document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = svg(el.dataset.icon)))
const editor = $("editor"),
  reason = $("reason")
let items = [],
  index = 0,
  showDiff = false,
  timer,
  toastTimer,
  chain = Promise.resolve(),
  busy = false
let library = [],
  batch = "",
  batches = []
const allRows = () => (batches.length ? library : items)
const current = () => items[index]
function latestRows() {
  const rows = allRows(),
    byId = new Map(rows.map((r) => [r.id, r]))
  const parents = new Set(rows.map((r) => r.reviewOf).filter(Boolean))
  // An optional alternative only supersedes an approved text once approved itself.
  const replaced = new Set()
  for (const row of rows.filter((r) => r.confirmed)) {
    let id = row.reviewOf
    while (id && !replaced.has(id)) {
      replaced.add(id)
      id = byId.get(id)?.reviewOf
    }
  }
  return rows.filter((r) => (r.confirmed ? !replaced.has(r.id) : !parents.has(r.id)))
}
const confirmed = () => latestRows().filter((r) => r.confirmed)
const liked = (r) => r.reason.split("\n").some((line) => line.trim() === "굿")
const pad = (n) => String(n).padStart(2, "0")
let second = false,
  usePrior = false,
  styleOnly = false
const finished = (r) => r.confirmed || r.decision === "rewrite"
const changed = (r) => (r.proposal ?? r.original) !== r.revised || r.reason !== ""
const valid = (r) => r.revised.trim() !== "" && (second || r.revised.trim() !== r.original.trim())
const leftText = (r) => (usePrior && r.previous ? r.previous.text : r.original)
function switchLeft(prior) {
  usePrior = prior
  $("base").setAttribute("aria-pressed", String(!prior))
  $("prior").setAttribute("aria-pressed", String(prior))
  compare(showDiff)
  refresh()
}
$("base").onclick = () => switchLeft(false)
$("prior").onclick = () => switchLeft(true)
$("reuse").onclick = () => {
  if (busy) return
  if (
    current().revised !== current().proposal &&
    !confirm("편집 중인 문장을 왼쪽 내용으로 바꿀까요?")
  )
    return
  editor.value = leftText(current())
  compare(false)
  input()
  editor.focus()
}
function prepareReview() {
  document.body.classList.add("reviewMode")
  const label = styleOnly ? "문단 검수" : "초기 재검수"
  document.title = label + " · 문장 작업실"
  document.querySelector(".byline").textContent = label
  $("newLabel").textContent = styleOnly ? "문체 수정안" : "재작성안"
  if (styleOnly) {
    document.body.classList.add("styleMode")
    $("flowLink").hidden = false
    $("compareLink").hidden = false
    $("contextOpen").hidden = false
    reason.placeholder = "어색한 표현이나 유지하고 싶은 문체를 메모해 주세요."
  }
  $("reasonLabel").textContent = "검수 의견"
  $("add").hidden = true
  $("rewrite").hidden = $("reuse").hidden = $("good").hidden = false
  $("restore").title = "처음 제안한 문장으로 되돌리기"
  $("restore").setAttribute("aria-label", $("restore").title)
  if (!styleOnly) reason.placeholder = "다시 쓸 부분이나 남겨 두면 좋을 표현을 적어 주세요."
  document.querySelector("#review .desc").textContent =
    "확정한 문단과 다시 쓰기를 요청한 문단입니다. 다시 쓰기를 요청한 내용은 문체 예시에서 제외됩니다."
}
$("contextOpen").onclick = async () => {
  const r = current(),
    content = $("contextBody"),
    dialog = $("contextWindow")
  $("contextArticle").textContent = r.article + " · 게시글 발췌"
  $("fullArticle").href = r.source
  content.replaceChildren()
  const section = (label, text, highlight = false) => {
    const part = el("section", highlight ? "focusText" : "")
    part.append(el("h3", "", label), el("p", "", text))
    content.append(part)
  }
  if (r.rationale) section("수정 이유 · 검수문에서 제외", r.rationale, true)
  if (r.extraContext) section("보충 설명 · 검수문에서 제외", r.extraContext, true)
  if (r.reviewOf && r.previous?.reason)
    section(r.batch === "polish" ? "이전 검수 의견" : "재검수 요청", r.previous.reason.trim())
  if (r.priorFeedback) section("앞선 검수 의견", r.priorFeedback)
  if (r.context.before) section("앞 문단", r.context.before)
  section("검수 위치 · 게시글 원문", r.original, true)
  if (r.context.after) section("뒤 문단", r.context.after)
  dialog.showModal()
  dialog.scrollTop = 0
  try {
    const notes = await (await fetch("/notes")).json()
    if (current() !== r || !dialog.open) return
    for (const [n, note] of notes[r.reviewOf ?? r.id] ?? []) {
      section(n === 1 ? "초기 수정 메모" : "초기 재검수 메모", note)
    }
  } catch {
    if (!r.reviewOf && r.previous?.reason) section("이전 검수 메모", r.previous.reason.trim())
  }
}
const dirty = new Set()
function el(tag, cls, value) {
  const node = document.createElement(tag)
  node.className = cls
  if (value !== undefined) node.textContent = value
  return node
}
function toast(text) {
  clearTimeout(toastTimer)
  $("toast").textContent = text
  $("toast").hidden = false
  toastTimer = setTimeout(() => ($("toast").hidden = true), 3300)
}
function status(text, err = false) {
  $("status").textContent = text
  $("saved").classList.toggle("alert", err)
}
async function post(obj) {
  const res = await fetch("/edits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(obj),
    keepalive: true,
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error || "저장할 수 없어요.")
  return data
}
function snapshot(r) {
  return JSON.stringify([r.revised, r.reason, r.confirmed, r.decision])
}
function flush() {
  clearTimeout(timer)
  chain = chain.then(async () => {
    try {
      for (const r of dirty) {
        const sent = snapshot(r)
        const result = await post({
          id: r.id,
          revision: r.revision,
          revised: r.revised,
          reason: r.reason,
          confirmed: r.confirmed,
          decision: r.decision,
        })
        r.revision = result.revision
        if (sent === snapshot(r)) dirty.delete(r)
      }
      if (!dirty.size) status("저장 완료")
      return !dirty.size
    } catch (e) {
      status("저장 재시도", true)
      toast(
        e instanceof TypeError
          ? "연결이 끊겼어요. 작업실을 다시 실행하고 저장을 눌러 주세요."
          : e.message,
      )
      return false
    }
  })
  return chain
}
$("saved").onclick = () =>
  dirty.size
    ? flush()
    : toast(
        "feedback/" +
          (styleOnly ? "style-review" : second ? "review" : "edits") +
          ".json에 저장돼요. GitHub 반영은 별도예요.",
      )
window.addEventListener("beforeunload", (e) => {
  if (dirty.size) {
    flush()
    e.preventDefault()
    e.returnValue = ""
  }
})
document.addEventListener("visibilitychange", () => {
  if (document.hidden && dirty.size) flush()
})
function updateList() {
  let count = items.filter(finished).length
  $("total").textContent = latestRows().filter(finished).length
  if (batches.length) $("progress").textContent = "남은 문단 " + (items.length - count) + "개"
  else
    $("progress").innerHTML =
      "<b>" + count + "</b> / " + items.length + (second ? " 검수" : " 확정")
  items.forEach((r, i) => {
    const row = $("item" + i),
      state = r.confirmed
        ? "done"
        : r.decision === "rewrite"
          ? "returned"
          : changed(r)
            ? "draft"
            : ""
    row.className = "row " + state + (refined(r) ? " refined" : "") + (index === i ? " active" : "")
    row.setAttribute("aria-current", index === i ? "true" : "false")
    row.title =
      r.title +
      " · " +
      (r.confirmed
        ? "확정"
        : r.decision === "rewrite"
          ? "다시 쓰기 요청"
          : changed(r)
            ? "작성 중"
            : second
              ? "검수 대기"
              : "미작성")
    row.lastChild.innerHTML = r.confirmed ? svg("check", 12) : ""
    $("rail").children[i].className = state
  })
}
const groupOf = (r) => r.batch || "archive"
const nameOf = (key) =>
  key === "refined"
    ? "이번에 다듬은 문단"
    : key === "archive"
      ? "기존 글"
      : key === "retry"
        ? "재검수"
        : key === "polish"
          ? "추가 제안"
          : "새 글 " + key
let latestPass = 0
const refined = (r) => !!r.refinedIn && r.refinedIn === latestPass
function rowsFor(key, reopen) {
  const rows = latestRows().filter(
    (r) => (key === "refined" ? refined(r) : groupOf(r) === key) && (!finished(r) || r === reopen),
  )
  return rows.sort((a, b) => (b.round || 0) - (a.round || 0))
}
$("refined").onclick = () =>
  batch === "refined" ? openBatch(groupOf(current()), current().id) : openBatch("refined")
function openBatch(key, pick, reopen) {
  if (busy) return
  const available = batches.filter((k) => rowsFor(k, reopen).length)
  const left = rowsFor("refined").length
  batch = key === "refined" && left ? key : available.includes(key) ? key : available[0]
  $("refined").hidden = !left
  $("refined").setAttribute("aria-pressed", String(batch === "refined"))
  $("refined").textContent =
    batch === "refined" ? "전체 목록으로 돌아가기" : "이번에 다듬은 문단만 보기 · " + left
  items = rowsFor(batch, reopen)
  $("batches").replaceChildren()
  $("batches").hidden = !available.length
  $("batches").classList.toggle("expanded", available.length === 5)
  $("batches").classList.toggle("many", available.length >= 6)
  for (const k of available) {
    const b = el("button", "", nameOf(k))
    b.dataset.group = k
    b.setAttribute("aria-pressed", String(k === batch))
    b.onclick = () => openBatch(k)
    $("batches").append(b)
  }
  document.querySelector("main").classList.toggle("complete", !items.length)
  buildList()
  if (!items.length) {
    index = 0
    updateList()
    document.querySelector(".byline").textContent = "문체 검수"
    document.body.classList.remove("open")
    localStorage.removeItem("paragraph")
    window.scrollTo(0, 0)
    return
  }
  key = batch
  localStorage.setItem("activeBatch", key)
  document.querySelector(".byline").textContent = "문체 검수 · " + nameOf(key)
  const n = items.findIndex((r) => r.id === pick)
  select(Math.max(0, n))
}
function startBatches(data) {
  library = data.items
  latestPass = Math.max(0, ...library.map((r) => r.refinedIn || 0))
  const priority = (k) => (k === "retry" ? 0 : k === "polish" ? 1 : 2)
  batches = [...new Set(library.map(groupOf))]
    .filter((k) => k !== "archive")
    .sort((a, b) => priority(a) - priority(b) || b.localeCompare(a))
  if (library.some((r) => !r.batch)) batches.push("archive")
  function linkedRow() {
    let r = library.find((v) => v.id === location.hash.slice(1))
    const latest = latestRows()
    while (r && (!latest.includes(r) || finished(r))) r = library.find((v) => v.reviewOf === r.id)
    return r
  }
  const explicit = linkedRow()
  window.addEventListener("hashchange", () => {
    const target = linkedRow()
    if (!busy) {
      openBatch(
        location.hash === "#refined" ? "refined" : target ? groupOf(target) : batch,
        target?.id,
      )
      history.replaceState(null, "", "/")
    }
  })
  const lastBatch = localStorage.getItem("activeBatch")
  const saved = rowsFor(lastBatch).find((r) => r.id === localStorage.getItem("paragraph"))
  const chosen =
    explicit ||
    (saved?.revision || localStorage.getItem("latestWork") === batches.join(",") ? saved : null)
  localStorage.setItem("latestWork", batches.join(","))
  if (location.hash === "#refined") openBatch("refined")
  else openBatch(explicit ? groupOf(explicit) : chosen ? lastBatch : batches[0], chosen?.id)
}
function buildList() {
  $("list").replaceChildren()
  $("rail").replaceChildren()
  $("list").classList.toggle(
    "mixed",
    items.some((r) => r.role),
  )
  let group = ""
  items.forEach((r, i) => {
    if ((batch === "archive" || !r.role) && group !== r.article) {
      group = r.article
      const h = el("div", "group", group)
      h.insertAdjacentHTML("afterbegin", svg("book", 16))
      $("list").append(h)
    }
    const b = el("button", "row")
    b.id = "item" + i
    b.append(el("span", "num", pad(i + 1)), el("span", "name", r.title), el("span", "dot"))
    if (refined(r))
      b.querySelector(".name").append(
        el("small", "", (batch === "refined" ? nameOf(groupOf(r)) : "다듬음") + " · " + r.role),
      )
    else if (r.role && batch !== "archive")
      b.querySelector(".name").append(
        el(
          "small",
          "",
          r.reviewOf && !r.rationale ? (r.round ? "검수 의견 반영" : "이전 재검수") : r.role,
        ),
      )
    b.onclick = () => select(i)
    $("list").append(b)
    $("rail").append(el("span", ""))
  })
}
function resize() {
  if (!editor.hidden) {
    editor.style.height = "0px"
    editor.style.flex = "none"
    editor.style.height = editor.scrollHeight + "px"
    editor.style.flex = "1 0 auto"
  }
}
function refresh() {
  const r = current()
  $("length1").textContent = Array.from(leftText(r)).length + "자"
  $("length2").textContent = Array.from(r.revised).length + "자"
  $("restore").disabled = !changed(r) || busy
  $("commit").querySelector("span").textContent = r.confirmed
    ? "다음 문단"
    : valid(r)
      ? "확정하고 다음"
      : "수정본 확정"
  $("commit").disabled = busy
  $("hint").textContent = r.confirmed
    ? "확정한 문단입니다. 다시 편집하면 작성 중으로 돌아갑니다."
    : !valid(r)
      ? "오른쪽 수정본을 고친 뒤 확정해 주세요."
      : "Ctrl + Enter로 확정할 수 있어요."
  if (second) {
    $("reuse").disabled = busy || r.revised === leftText(r)
    $("reuse").textContent =
      usePrior && r.batch === "polish" && r.previous.confirmed
        ? "기존 확정본 가져오기 →"
        : "이 문장 가져오기 →"
    $("restore").disabled = busy || r.revised === r.proposal
    $("rewrite").disabled = busy || r.decision === "rewrite"
    $("good").disabled = busy || !valid(r)
    $("good").classList.toggle("rated", r.confirmed && liked(r))
    $("rewrite").textContent = r.decision === "rewrite" ? "재작성 요청됨" : "다시 써줘"
    $("commit").querySelector("span").textContent = r.confirmed ? "다음 문단" : "확정하고 다음"
    $("hint").textContent = r.confirmed
      ? "확정한 문단입니다. 다시 편집하면 검수 대기로 돌아갑니다."
      : r.decision === "rewrite"
        ? "다시 쓰기 요청을 저장했습니다."
        : "재작성안을 그대로 확정하거나 직접 고칠 수 있어요."
    if (styleOnly && !finished(r))
      $("hint").textContent =
        leftText(r) === r.baseline
          ? "문체 수정안을 그대로 확정하거나 직접 고칠 수 있어요."
          : "수정안은 " +
            (r.previous?.confirmed ? "내 수정본" : "원문") +
            "을 기준으로 다듬었습니다."
    if ((r.refinedIn || r.batch === "polish") && !finished(r))
      $("hint").textContent = r.previous.confirmed
        ? "새 제안을 확정하기 전까지 기존 확정본이 유지됩니다."
        : "이전 제안과 비교해 보세요. 수정 이유는 ‘수정 이유와 문맥’에서 볼 수 있어요."
  }
  if (innerWidth <= 710) $("hint").textContent = $("hint").textContent.replace("오른쪽 ", "")
  updateList()
  resize()
}
function select(i) {
  if (busy || i < 0 || i >= items.length) return
  if (dirty.size) flush()
  index = i
  const r = current()
  localStorage.setItem("paragraph", r.id)
  if (second) {
    usePrior = styleOnly
      ? !!r.refinedIn || r.batch === "polish" || !!r.previous?.confirmed
      : !!r.previous
    $("versions").hidden = !r.previous
    $("oldLabel").hidden = !!r.previous
    const editedPrior = r.previous?.proposal && r.previous.proposal !== r.previous.text
    $("prior").textContent = r.reviewOf
      ? editedPrior
        ? "내 수정안"
        : "이전 제안"
      : r.previous?.confirmed
        ? "내 수정본"
        : "내 초안"
    if (r.batch === "polish" && r.previous.confirmed) $("prior").textContent = "기존 확정본"
    $("base").setAttribute("aria-pressed", String(!usePrior))
    $("prior").setAttribute("aria-pressed", String(usePrior))
    $("oldNote").hidden = styleOnly || !r.previous?.reason
    $("oldNote").textContent = "이전 메모 · " + (r.previous?.reason || "").trim()
    $("reference").hidden = !r.ref
    if (r.ref) {
      $("reference").href = r.ref[1]
      $("reference").textContent = r.ref[0] + " ↗"
    }
  }
  $("title").textContent = r.title
  $("contextOpen").lastChild.textContent = r.rationale
    ? "수정 이유와 문맥"
    : r.extraContext
      ? "문맥과 예시 보기"
      : "앞뒤 문맥 보기"
  $("contextHeading").textContent = r.rationale ? "수정 이유와 문맥" : "앞뒤 문맥"
  $("source").querySelector("span").textContent = r.article
  if (r.source) $("source").href = r.source
  else $("source").removeAttribute("href")
  editor.value = r.revised
  reason.value = r.reason
  $("prev").disabled = i === 0
  $("next").disabled = i === items.length - 1
  $("position").innerHTML = "<b>" + pad(i + 1) + "</b> / " + pad(items.length)
  document.body.classList.remove("open")
  compare(false)
  refresh()
  window.scrollTo(0, 0)
  const row = $("item" + index),
    aside = document.querySelector("aside")
  if (
    row.offsetTop + row.offsetHeight > aside.scrollTop + aside.clientHeight ||
    row.offsetTop < aside.scrollTop
  )
    aside.scrollTop = Math.max(0, row.offsetTop - 160)
}
function input() {
  const r = current()
  r.revised = editor.value
  r.reason = reason.value
  r.confirmed = false
  if (second) r.decision = ""
  dirty.add(r)
  status("저장 중")
  clearTimeout(timer)
  timer = setTimeout(flush, 350)
  refresh()
}
editor.oninput = reason.oninput = input
window.addEventListener("resize", resize)
$("restore").onclick = () => {
  if (second) {
    if (!confirm("처음 제안한 문장으로 되돌릴까요? 검수 의견은 유지됩니다.")) return
    editor.value = current().proposal
    compare(false)
    input()
    flush()
    editor.focus()
    return
  }
  if (!confirm("수정본과 수정 이유를 지우고 원문으로 되돌릴까요?")) return
  editor.value = current().original
  reason.value = ""
  compare(false)
  input()
  flush()
  editor.focus()
}
function compare(on) {
  showDiff = on
  editor.hidden = on
  $("comparison").hidden = !on
  $("diff").setAttribute("aria-checked", String(on))
  const r = current()
  $("original").textContent = leftText(r)
  if (on) {
    highlight(leftText(r), r.revised, $("original"), $("comparison"))
    if (leftText(r) === r.revised) toast("아직 변경된 내용이 없어요.")
  } else resize()
}
// Longest common subsequence over Unicode characters. Keep memory bounded for pasted articles.
function highlight(a, b, left, right) {
  let x = Array.from(a),
    y = Array.from(b),
    prefix = 0,
    suffix = 0
  while (prefix < x.length && prefix < y.length && x[prefix] === y[prefix]) prefix++
  while (
    suffix < Math.min(x.length, y.length) - prefix &&
    x[x.length - 1 - suffix] === y[y.length - 1 - suffix]
  )
    suffix++
  const start = x.slice(0, prefix).join(""),
    end = x.slice(x.length - suffix).join("")
  x = x.slice(prefix, x.length - suffix)
  y = y.slice(prefix, y.length - suffix)
  left.textContent = right.textContent = start
  const m = x.length,
    n = y.length
  if (m * n > 3500000) {
    left.append(el("del", "", x.join("")))
    right.append(el("ins", "", y.join("")))
  } else {
    const d = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))
    for (let i = m - 1; i >= 0; i--)
      for (let j = n - 1; j >= 0; j--)
        d[i][j] = x[i] === y[j] ? 1 + d[i + 1][j + 1] : Math.max(d[i + 1][j], d[i][j + 1])
    let i = 0,
      j = 0
    while (i < m || j < n) {
      if (i < m && j < n && x[i] === y[j]) {
        left.append(x[i++])
        right.append(y[j++])
      } else if (i < m && (j === n || d[i + 1][j] >= d[i][j + 1]))
        left.append(el("del", "", x[i++]))
      else right.append(el("ins", "", y[j++]))
    }
  }
  left.append(end)
  right.append(end)
  left.normalize()
  right.normalize()
}
$("diff").onclick = () => compare(!showDiff)
$("comparison").onclick = () => {
  compare(false)
  editor.focus()
}
$("prev").onclick = () => select(index - 1)
$("next").onclick = () => select(index + 1)
function advance() {
  if (busy || !current()) return
  if (batches.length && finished(current())) {
    const next = items.slice(index + 1).find((r) => !finished(r))
    openBatch(batch, next?.id)
    return
  }
  for (let k = 1; k < items.length; k++) {
    let i = (index + k) % items.length
    if (!finished(items[i])) return select(i)
  }
  if (batches.length) {
    const next = batches.find((k) => k !== batch && rowsFor(k).length)
    if (next) {
      openBatch(next)
      toast(nameOf(next) + "로 넘어왔어요.")
      return
    }
    toast("마지막으로 남은 문단이에요.")
    return
  }
  if (finished(current())) review()
  else select((index + 1) % items.length)
}
$("skip").onclick = advance
async function commit(rewrite = false, good = false) {
  if (busy || !current()) return
  const r = current()
  if (r.confirmed && !rewrite && (!good || liked(r))) return advance()
  if (!rewrite && !valid(r)) {
    compare(false)
    editor.focus()
    toast("원문에서 바꾸고 싶은 부분을 먼저 수정해 주세요.")
    return
  }
  const old = [r.confirmed, r.decision, r.reason]
  if (good && !liked(r)) {
    const annotated = r.reason + (r.reason && !r.reason.endsWith("\n") ? "\n" : "") + "굿"
    if (annotated.length > reason.maxLength) {
      toast("검수 의견에 ‘굿’을 추가할 공간이 부족해요.")
      return
    }
    reason.value = r.reason = annotated
  }
  if (rewrite && liked(r))
    reason.value = r.reason = r.reason
      .split("\n")
      .filter((s) => s.trim() !== "굿")
      .join("\n")
  busy = true
  editor.readOnly = reason.readOnly = true
  r.confirmed = !rewrite
  if (second) r.decision = rewrite ? "rewrite" : "accepted"
  dirty.add(r)
  status("저장 중")
  const ok = await flush()
  busy = false
  editor.readOnly = reason.readOnly = false
  if (!ok) {
    ;[r.confirmed, r.decision, r.reason] = old
    reason.value = r.reason
    refresh()
    return
  }
  refresh()
  toast(
    rewrite
      ? "다시 쓰기 요청을 저장했어요."
      : good
        ? "‘굿’으로 확정했어요."
        : "수정 모음에 추가했어요.",
  )
  advance()
}
$("commit").onclick = () => commit()
$("good").onclick = () => commit(false, true)
$("rewrite").onclick = () => commit(true)
document.addEventListener("keydown", (e) => {
  if (document.querySelector("dialog[open]") || e.isComposing) return
  if (e.key === "Escape") document.body.classList.remove("open")
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault()
    commit()
  }
})
$("menu").onclick = () => document.body.classList.add("open")
$("shade").onclick = $("closeMenu").onclick = () => document.body.classList.remove("open")
document.querySelectorAll(".close").forEach((b) => (b.onclick = () => b.closest("dialog").close()))
$("add").onclick = () => {
  $("custom").showModal()
  $("newTitle").focus()
}
$("create").onsubmit = async (e) => {
  e.preventDefault()
  const btn = e.submitter,
    err = document.querySelector(".error")
  err.textContent = ""
  if (!$("newText").value.trim() || !$("newTitle").value.trim()) {
    err.textContent = "제목과 원문을 입력하세요."
    return
  }
  btn.disabled = true
  try {
    const r = await post({ add: true, title: $("newTitle").value, original: $("newText").value })
    items.push(r)
    buildList()
    select(items.length - 1)
    $("custom").close()
    $("create").reset()
    editor.focus()
  } catch (err2) {
    err.textContent = err2.message
  } finally {
    btn.disabled = false
  }
}
function review() {
  if (busy) return
  const pairs = $("pairs")
  pairs.replaceChildren()
  $("export").disabled = !confirmed().length
  if (!latestRows().some(finished))
    pairs.append(
      el("p", "desc", second ? "아직 검수한 문단이 없어요." : "아직 확정한 문단이 없어요."),
    )
  latestRows()
    .filter(finished)
    .forEach((r) => {
      const label = second ? (r.confirmed ? (liked(r) ? "[굿] " : "[확정] ") : "[다시 쓰기] ") : ""
      const box = el("div", "pair"),
        b = el("button", "", label + r.article + " · " + r.title + " ↗")
      b.onclick = () => {
        $("review").close()
        if (!batches.length) return select(items.indexOf(r))
        let target = r
        while (library.some((v) => v.reviewOf === target.id))
          target = library.find((v) => v.reviewOf === target.id)
        openBatch(groupOf(target), target.id, target)
      }
      box.append(b)
      const before = el("p", ""),
        after = el("p", "")
      highlight(r.baseline ?? r.proposal ?? r.original, r.revised, before, after)
      box.append(
        el("small", "", styleOnly ? "수정 전" : second ? "처음 제안" : "원문"),
        before,
        el("small", "", second ? "검수본" : "수정본"),
        after,
      )
      if (r.reason) box.append(el("small", "", "수정 이유"), el("p", "", r.reason))
      pairs.append(box)
    })
  $("review").showModal()
}
$("collection").onclick = review
$("export").onclick = () => {
  const md = confirmed()
    .map((r) =>
      [
        "## " + r.title,
        r.article,
        r.source,
        styleOnly ? "### 수정 전" : "### 원문",
        r.baseline ?? r.original,
        ...(second && !styleOnly ? ["### 재작성안", r.proposal] : []),
        "### 수정본",
        r.revised,
        ...(r.reason ? ["### 수정 이유", r.reason] : []),
      ]
        .filter(Boolean)
        .join("\n\n"),
    )
    .join("\n\n---\n\n")
  const a = el("a", "")
  a.href = URL.createObjectURL(
    new Blob(["# 문장 작업실\n\n" + md + "\n"], { type: "text/markdown;charset=utf-8" }),
  )
  a.download = "수정 모음.md"
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
fetch("/edits")
  .then((res) => res.json())
  .then((data) => {
    styleOnly = data.version === 3
    second = styleOnly || data.version === 2
    if (second) prepareReview()
    document.querySelector("main").hidden = false
    if (styleOnly && data.items.some((r) => r.batch)) startBatches(data)
    else {
      items = data.items
      buildList()
      const initial = location.hash.slice(1) || localStorage.getItem("paragraph")
      select(
        Math.max(
          0,
          items.findIndex((r) => r.id === initial),
        ),
      )
    }
    if (location.hash) history.replaceState(null, "", "/")
    status("자동 저장")
    document.fonts.ready.then(resize)
  })
  .catch(() => {
    status("불러오기 실패", true)
    toast("작업실을 다시 실행하고 새로고침해 주세요.")
  })
