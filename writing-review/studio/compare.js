"use strict"
const $ = (id) => document.getElementById(id)
const buttons = [...document.querySelectorAll("[data-choice]")]
const labels = Object.fromEntries(buttons.map((b) => [b.dataset.choice, b.textContent]))
let items = [],
  answers = {},
  current,
  busy = false,
  editing = false
const roundOf = (p) => p?.round ?? 1
function show(pair, focus = true) {
  document.body.classList.remove("pointing")
  document.addEventListener("pointermove", () => document.body.classList.add("pointing"), {
    once: true,
  })
  current = pair
  editing = !!pair && !!answers[pair.id]
  const round = roundOf(pair || items.at(-1))
  const batch = items.filter((p) => roundOf(p) === round)
  const done = items.filter((p) => answers[p.id]).sort((a, b) => roundOf(b) - roundOf(a))
  $("history").hidden = !done.length
  $("history").open = !pair
  $("answers").replaceChildren(
    ...done.map((p) => {
      const button = document.createElement("button")
      const title = document.createElement("span"),
        choice = document.createElement("b")
      title.textContent = roundOf(p) + "차 · " + p.title + " · " + p.kind
      choice.textContent = labels[answers[p.id].choice] + "  ›"
      button.append(title, choice)
      button.onclick = () => {
        if (!busy) show(p)
      }
      return button
    }),
  )
  $("review").hidden = !pair
  $("end").hidden = !!pair
  if (pair) {
    $("topic").textContent = pair.title + "  ·  " + pair.kind
    $("count").textContent = round + "차 · " + (batch.indexOf(pair) + 1) + " / " + batch.length
    $("track").replaceChildren(
      ...batch.map((p) => {
        const bar = document.createElement("i")
        bar.className = p === pair ? "current" : answers[p.id] ? "past" : ""
        return bar
      }),
    )
    $("question").textContent = pair.question
    $("context").hidden = !pair.context
    $("context").textContent = pair.context || ""
    $("A").textContent = pair.A
    $("B").textContent = pair.B
    $("pair").dataset.kind = pair.kind
    for (const b of buttons)
      b.setAttribute("aria-pressed", b.dataset.choice === answers[pair.id]?.choice)
    $("hint").hidden = editing
    $("cancel").hidden = !editing
  } else {
    const skipped = batch.filter((p) => answers[p.id].choice === "skip").length
    $("result").textContent =
      round +
      "차 · " +
      (batch.length - skipped) +
      "개 응답 · " +
      skipped +
      "개 건너뜀. 아래에서 선택을 바꿀 수 있어요."
  }
  if (focus) {
    ;(pair ? $("question") : $("end").querySelector("h1")).focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }
}
function resume(focus = true) {
  show(
    items.find((p) => !answers[p.id]),
    focus,
  )
}
$("cancel").onclick = () => {
  if (!busy) resume()
}
function error(message) {
  $("error").hidden = false
  $("error").textContent = message
  $("status").textContent = "확인 필요"
}
async function choose(choice) {
  if (busy || !current) return
  const { id, version } = current
  if (answers[id]?.choice === choice) {
    resume()
    return
  }
  busy = true
  $("status").textContent = "저장 중"
  $("error").hidden = true
  try {
    const response = await fetch("/comparisons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, version, choice, revision: answers[id]?.revision || 0 }),
    })
    const row = await response.json()
    if (!response.ok) {
      error(row.error || "저장하지 못했어요. 다시 시도해 주세요.")
      return
    }
    answers[id] = row
    $("status").textContent = "로컬 저장됨"
    resume()
  } catch {
    error("저장 여부를 확인할 수 없어요. 연결 후 새로고침해 주세요.")
  } finally {
    busy = false
  }
}
for (const b of buttons)
  b.onclick = (e) => {
    if (e.detail < 2) choose(b.dataset.choice)
  }
document.addEventListener("keydown", (e) => {
  if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
  if (e.key === "1" || e.key === "2") choose(e.key === "1" ? "A" : "B")
  if (e.key === "Escape" && editing && !busy) resume()
})
;(async () => {
  try {
    const response = await fetch("/comparisons")
    if (!response.ok) throw Error()
    ;({ items, answers } = await response.json())
    $("status").textContent = "로컬 자동 저장"
    resume(false)
  } catch {
    error("문항을 불러오지 못했어요. 새로고침해 주세요.")
  }
})()
