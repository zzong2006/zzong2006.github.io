// The explorer swaps pages without reloading the script.
export function feedback(voteEvent) {
  const sent = new Map()
  const pending = new Map()
  function read(key) {
    let raw = sent.get(key)
    try {
      raw ??= localStorage.getItem(key)
    } catch {}
    // Old browser entries contain just "up" or "down".
    const match = /^(up|down)(?::(\d+))?$/.exec(raw)
    return { choice: match?.[1], changes: Number(match?.[2] ?? 0) }
  }
  function render(row, error = false) {
    const key = row.dataset.feedback
    const vote = read(key)
    const sending = pending.get(key)
    for (const button of row.querySelectorAll("[data-vote]")) {
      button.disabled = Boolean(sending || button.dataset.vote === vote.choice)
      button.setAttribute("aria-pressed", String(button.dataset.vote === (sending || vote.choice)))
    }
    row.querySelector("[role=status]").textContent = sending
      ? "보내는 중…"
      : error
        ? "전송하지 못했어요. 네트워크나 차단 설정을 확인한 뒤 다시 시도해 주세요."
        : vote.choice
          ? "의견 감사합니다."
          : ""
  }
  function refresh() {
    document.querySelectorAll("[data-feedback]").forEach((row) => render(row))
  }
  document.addEventListener("nav", refresh)
  window.addEventListener("pageshow", refresh)
  window.addEventListener("storage", (e) => {
    if (!e.key || e.key.startsWith("note-v1-")) {
      if (e.key) sent.delete(e.key)
      else sent.clear()
      refresh()
    }
  })
  function send(endpoint, path, title) {
    return new Promise((resolve) => {
      const pixel = new Image()
      const url = new URL(endpoint)
      url.search = new URLSearchParams({ p: path, e: "1", t: title, rnd: String(Math.random()) })
      pixel.referrerPolicy = "no-referrer"
      function finish(ok) {
        clearTimeout(timer)
        pixel.onload = pixel.onerror = null
        resolve(ok)
      }
      const timer = setTimeout(() => finish(false), 12000)
      pixel.onload = () => finish(true)
      pixel.onerror = () => finish(false)
      pixel.src = url.href
    })
  }
  document.addEventListener("click", async (e) => {
    const button = e.target.closest?.("[data-feedback] button[data-vote]")
    if (!button) return
    const row = button.closest("[data-feedback]")
    const { feedback: key, endpoint } = row.dataset
    const choice = button.dataset.vote
    if (pending.has(key) || read(key).choice === choice) return render(row)
    const title = document.querySelector(".article-title")?.textContent || key
    pending.set(key, choice)
    render(row)
    async function submit() {
      // Re-read inside the lock: another tab may just have submitted this choice.
      const previous = read(key)
      if (previous.choice === choice) return true
      const changes = previous.choice ? previous.changes + 1 : 0
      if (!(await send(endpoint, key + "-" + voteEvent(choice, changes), title))) return false
      const value = changes ? choice + ":" + changes : choice
      try {
        localStorage.setItem(key, value)
        sent.delete(key)
      } catch {
        sent.set(key, value)
      }
      return true
    }
    let ok = false
    try {
      ok = await (navigator.locks ? navigator.locks.request(key, submit) : submit())
    } catch {
      // A storage or network error must not leave either button locked.
    } finally {
      pending.delete(key)
      for (const current of document.querySelectorAll("[data-feedback]")) {
        if (current.dataset.feedback === key) render(current, !ok)
      }
    }
  })
  refresh()
}
