// The explorer swaps pages without reloading the script.
export function feedback() {
  const sent = new Map()
  const pending = new Map()
  function read(key) {
    try {
      return localStorage.getItem(key) || sent.get(key)
    } catch {
      return sent.get(key)
    }
  }
  function render(row, error = false) {
    const key = row.dataset.feedback
    const vote = read(key)
    const sending = pending.get(key)
    const status = row.querySelector("[role=status]")
    for (const button of row.querySelectorAll("[data-vote]")) {
      button.disabled = Boolean(sending || vote)
      button.setAttribute("aria-pressed", String(button.dataset.vote === (vote || sending)))
    }
    status.textContent = vote
      ? "의견 감사합니다."
      : sending
        ? "보내는 중…"
        : error
          ? "전송하지 못했어요. 네트워크나 차단 설정을 확인한 뒤 다시 시도해 주세요."
          : ""
  }
  function refresh() {
    document.querySelectorAll("[data-feedback]").forEach((row) => render(row))
  }
  document.addEventListener("nav", refresh)
  window.addEventListener("pageshow", refresh)
  window.addEventListener("storage", (e) => {
    if (e.key?.startsWith("note-v1-")) refresh()
  })
  document.addEventListener("click", (e) => {
    const button = e.target.closest?.("[data-feedback] button[data-vote]")
    if (!button) return
    const row = button.closest("[data-feedback]")
    const key = row.dataset.feedback
    if (read(key) || pending.has(key)) return render(row)
    const choice = button.dataset.vote
    pending.set(key, choice)
    render(row)
    const pixel = new Image()
    const url = new URL(row.dataset.endpoint)
    url.search = new URLSearchParams({
      p: key + "-" + choice,
      e: "1",
      t: document.querySelector(".article-title")?.textContent || key,
      rnd: String(Math.random()),
    })
    pixel.referrerPolicy = "no-referrer"
    function finish(ok) {
      clearTimeout(timer)
      pixel.onload = pixel.onerror = null
      pending.delete(key)
      if (ok) {
        sent.set(key, choice)
        try {
          localStorage.setItem(key, choice)
        } catch {}
      }
      for (const current of document.querySelectorAll("[data-feedback]")) {
        if (current.dataset.feedback === key) render(current, !ok)
      }
    }
    const timer = setTimeout(() => finish(false), 12000)
    pixel.onload = () => finish(true)
    pixel.onerror = () => finish(false)
    pixel.src = url.href
  })
  refresh()
}
