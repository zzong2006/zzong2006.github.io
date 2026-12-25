// Only the open directory is rendered. The map is shared across Quartz SPA visits.
export function makeTree(pages, meta, config, tidy) {
  const names = new Map(config.groups.flatMap((g) => g.folders))
  const folders = new Map(),
    notes = new Map()
  function folder(key, name) {
    if (!folders.has(key))
      folders.set(key, {
        key,
        name: names.get(key) || config.labels[key] || tidy(name),
        folders: new Set(),
        notes: [],
        count: 0,
      })
    return folders.get(key)
  }
  const root = folder("", "전체 주제")
  for (const [key, page] of Object.entries(pages)) {
    if (key === "index" || key.startsWith("tags/") || !page.filePath?.toLowerCase().endsWith(".md"))
      continue
    const parts = key.split("/"),
      file = parts.pop(),
      source = page.filePath.split("/")
    let dir = root
    const ancestors = [root]
    for (const [i, part] of parts.entries()) {
      const child = folder(dir.key ? dir.key + "/" + part : part, source[i] || part)
      dir.folders.add(child)
      ancestors.push(child)
      dir = child
    }
    if (file === "index") continue
    const title = page.title || file
    let label = meta.labels?.[key]?.label || title
    const acronym = title.match(/\(([A-Z][A-Z0-9-]{1,10})\)$/)
    if (acronym && label.length > 22) label = acronym[1]
    if (label.toLowerCase() === title.toLowerCase().replaceAll("-", "")) label = title
    const note = { key, title, label, dir, review: meta.recommended?.[key] }
    notes.set(key, note)
    dir.notes.push(note)
    for (const ancestor of ancestors) ancestor.count++
  }
  const compare = new Intl.Collator("ko", { numeric: true, sensitivity: "base" }).compare
  for (const d of folders.values()) {
    d.folders = [...d.folders].sort((a, b) => compare(a.name, b.name))
    d.notes.sort(
      (a, b) =>
        (a.review?.order ?? Infinity) - (b.review?.order ?? Infinity) || compare(a.label, b.label),
    )
  }
  return { root, folders, notes }
}

export function navigation(config, buildTree, tidy) {
  const mobile = matchMedia("(max-width:800px)")
  const query = (selector, scope = document) => scope.querySelector(selector)
  const base = document.body.dataset.basepath || ""
  const path = (key) => base + "/" + key.split("/").map(encodeURIComponent).join("/")
  const parent = (k) => k.split("/").slice(0, -1).join("/")
  const node = (tag, cls, text) => {
    const el = document.createElement(tag)
    el.className = cls
    if (text) el.textContent = text
    return el
  }
  const paths = {
    prev: "M15 5l-7 7 7 7",
    next: "M9 5l7 7-7 7",
    down: "M5 9l7 7 7-7",
    up: "M5 15l7-7 7 7",
    folder: "M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z",
    file: "M5 4q0-2 2-2h7l5 5v13q0 2-2 2H7q-2 0-2-2zM14 2v6h5M9 12h6M9 16h5",
    history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2",
    find: "M17.5 10.5a7.5 7.5 0 1 0-15 0 7.5 7.5 0 0 0 15 0ZM16 16l5 5",
    panel: "M3 5q0-1 1-1h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1zM9 4v16",
    toc: "M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13",
    close: "M5 5l14 14M19 5 5 19",
    target: "M20 12a8 8 0 1 0-16 0 8 8 0 0 0 16 0M12 1v5m0 12v5M1 12h5m12 0h5M12 11v2",
    link: "M5 19 19 5M6 5h13v13",
  }
  function icon(key) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
    svg.setAttribute("viewBox", "0 0 24 24")
    svg.setAttribute("aria-hidden", "true")
    const line = document.createElementNS(svg.namespaceURI, "path")
    line.setAttribute("d", paths[key])
    svg.append(line)
    return svg
  }
  function button(label, key, fn, cls = "zn-btn") {
    const b = node("button", cls)
    b.type = "button"
    b.title = label
    b.setAttribute("aria-label", label)
    if (key) b.append(icon(key))
    b.onclick = fn
    return b
  }
  function anchor(key, cls, label) {
    const a = node("a", cls, label)
    a.href = path(key)
    return a
  }

  // Session-local only. Never put reading history or scroll positions in the URL.
  let recent = [],
    fold = false,
    hidden = false
  try {
    const saved = JSON.parse(sessionStorage.getItem("notes:recent"))
    if (Array.isArray(saved)) recent = saved.filter((k) => typeof k === "string").slice(0, 30)
    hidden = sessionStorage.getItem("notes:hidden") === "1"
  } catch {}
  const offsets = new Map(),
    positions = new Map()
  let data,
    active,
    version = 0
  function load() {
    if (!data) {
      const json = async (name) => {
        const res = await fetch(path("static/" + name + ".json"))
        if (!res.ok) throw new Error(name)
        return res.json()
      }
      data = Promise.all([
        json("explorerIndex").catch(() => fetchData),
        json("explorerDates").catch(() => ({})),
      ])
        .then(([pages, meta]) => buildTree(pages, meta, config, tidy))
        .catch((e) => {
          data = null
          throw e
        })
    }
    return data
  }
  // The arrows only navigate entries created inside this Quartz session.
  let cursor = 0,
    end = 0
  const session = Date.now()
  history.scrollRestoration = "manual"
  // Quartz adds a history entry for heading jumps without issuing a nav event.
  // Track those entries too, so Back from a note with a hash still enables Forward.
  window.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const a = e.target.closest?.("a[href]")
    if (!a?.hash || a.pathname !== location.pathname || a.origin !== location.origin) return
    setTimeout(() => {
      if (location.hash === a.hash && !history.state?.notes && query(".zn-top")) {
        end = ++cursor
        history.replaceState({ ...history.state, notes: { session, cursor } }, "")
        query(".zn-back").disabled = false
        query(".zn-forward").disabled = true
      }
    }, 0)
  })
  function historyButtons(bar) {
    const prior = history.state?.notes
    if (prior?.session === session) cursor = prior.cursor
    else {
      if (active !== undefined) end = ++cursor
      history.replaceState({ ...history.state, notes: { session, cursor } }, "")
    }
    const back = button("이전 페이지", "prev", () => history.back())
    const next = button("다음 페이지", "next", () => history.forward())
    back.classList.add("zn-back")
    next.classList.add("zn-forward")
    back.disabled = cursor === 0
    next.disabled = cursor === end
    bar.append(back, next)
  }
  // Only overflowing blocks need a swipe hint. Keep the first column in view
  // when it leaves enough space to read the other columns.
  function watchReadingWidth(root) {
    const blocks = root.querySelectorAll(
      ".center > article :is(.table-container, .katex-display, figure > pre > code:not(.mermaid))",
    )
    if (!blocks.length || !window.ResizeObserver) return () => {}
    function update() {
      const sizes = Array.from(blocks, (block) => {
        const wide =
          mobile.matches && block.clientWidth > 0 && block.scrollWidth > block.clientWidth + 1
        const first = wide && block.querySelector(":scope > table > thead > tr > th")
        const pin = first && first.offsetWidth <= block.clientWidth * 0.4
        const target = block.matches("code") ? block.closest("figure") : block
        return { target, wide, pin }
      })
      for (const { target, wide, pin } of sizes) {
        target.classList.toggle("zn-scroll-hint", wide)
        target.classList.toggle("zn-pin-column", Boolean(pin))
      }
    }
    // A hint changes the block height. Apply it outside the resize notification.
    let frame
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    })
    update()
    for (const block of blocks) observer.observe(block)
    document.fonts.addEventListener("loadingdone", update)
    mobile.addEventListener("change", update)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.fonts.removeEventListener("loadingdone", update)
      mobile.removeEventListener("change", update)
    }
  }
  function mount() {
    const root = query('.page[data-frame="default"]')
    const left = query("#quartz-body > .sidebar.left")
    const title = left && query(".page-title a", left)
    if (!root || !title || query(".zn-nav", left)) return
    const serial = ++version
    const slug = document.body.dataset.slug
    const section = node("nav", "zn-nav")
    section.setAttribute("aria-label", "노트 탐색기")
    const top = node("div", "zn-top")
    const sidebar = node("div", "zn-panel")
    const dock = node("div", "zn-dock")
    const shade = node("div", "zn-shade")
    const list = node("div", "zn-list")
    const head = node("div", "zn-head")
    const historyBox = node("div", "zn-recent")
    const sheet = node("div", "zn-sheet")
    const sheetTitle = node("div", "zn-sheet-title")
    const search = query(".search-button", left)
    const tocList = query(".sidebar.right .toc-content")
    const toc = Array.from(tocList?.querySelectorAll("a[data-for]") ?? [])
    const headings = toc.map((a) => document.getElementById(a.dataset.for))
    let frame = 0,
      selected = -1
    function showCurrent(container, link) {
      if (!link) return
      query('[aria-current="location"]', container)?.removeAttribute("aria-current")
      link.setAttribute("aria-current", "location")
      if (!container.clientHeight || container.scrollHeight <= container.clientHeight) return

      // Keep the current heading clear of the faded edge. Only scroll the TOC, never the page.
      const box = container.getBoundingClientRect()
      const item = link.getBoundingClientRect()
      const gap = Math.min(52, box.height / 5)
      if (item.top < box.top + gap || item.bottom > box.bottom - gap)
        container.scrollTop += item.top - box.top - Math.max(0, (box.height - item.height) / 2)
    }
    function highlight() {
      frame = 0
      const index = Math.max(
        0,
        headings.findLastIndex((h) => h && h.getBoundingClientRect().top <= 100),
      )
      if (selected === index) return
      selected = index
      showCurrent(tocList, toc[index])
      if (mode === "toc") showCurrent(sheet, sheet.children[index])
    }
    function track() {
      if (!frame) frame = requestAnimationFrame(highlight)
    }
    // A folded or hidden TOC may have missed a section change. Recheck after layout changes.
    const resize = new ResizeObserver(() => {
      selected = -1
      track()
    })
    if (toc.length) {
      window.addEventListener("scroll", track, { passive: true })
      resize.observe(tocList)
      const article = query(".center > article")
      if (article) resize.observe(article)
      track()
    }
    let mode = "",
      dir,
      tree,
      focusBefore
    const ownDir = () =>
      tree.notes.get(slug)?.dir || tree.folders.get(slug.replace(/\/index$/, "")) || tree.root
    const logo = node("span", "zn-logo")
    logo.setAttribute("aria-hidden", "true")
    logo.innerHTML =
      '<svg viewBox="0 0 32 32" fill="none"><path fill="currentColor" d="M3 5.5 23 2v22L3 28z"/><path stroke="currentColor" stroke-width="2" d="M27 6v21L7 31"/><path stroke="var(--light)" stroke-width="2.4" d="m8 11 10-2-10 12 10-2"/></svg>'
    title.prepend(logo)
    function toggle() {
      root.classList.toggle("zn-compact", hidden)
      collapse.setAttribute("aria-expanded", String(!hidden))
      collapse.title = hidden ? "탐색기 펼치기" : "탐색기 접기"
      collapse.setAttribute("aria-label", collapse.title)
    }
    const collapse = button(
      "탐색기 접기",
      "panel",
      () => {
        hidden = !hidden
        toggle()
        try {
          sessionStorage.setItem("notes:hidden", hidden ? "1" : "0")
        } catch {}
        locate()
      },
      "zn-btn zn-toggle",
    )
    section.append(collapse)
    historyButtons(top)
    active = slug
    top.append(button("노트 찾기", "find", () => open("find"), "zn-btn zn-quick"))
    if (toc.length) top.append(button("목차", "toc", () => open("toc"), "zn-btn zn-tablet"))
    const modes = { browse: "탐색", history: "최근 본 글", find: "찾기", toc: "목차" }
    for (const [id, label] of Object.entries(modes)) {
      if (id === "toc" && !toc.length) continue
      const b = button(label, id === "browse" ? "folder" : id, () => open(id))
      b.dataset.mode = id
      b.append(label)
      dock.append(b)
    }
    const closeButton = button("닫기", "close", () => close())
    shade.onclick = () => close()
    function close(restore = true) {
      if (!mode) return
      mode = ""
      root.removeAttribute("data-drawer")
      for (const b of dock.children) b.removeAttribute("aria-pressed")
      if (restore) focusBefore?.focus({ preventScroll: true })
    }
    function open(id) {
      if (mode === id) {
        close()
        return
      }
      if (!mode) focusBefore = document.activeElement
      close(false)
      if (id === "find") {
        search?.click()
        return
      }
      mode = id
      root.dataset.drawer = id
      for (const b of dock.children) b.setAttribute("aria-pressed", String(b.dataset.mode === id))
      sheetTitle.replaceChildren(
        node("strong", "", id === "browse" ? "탐색기" : modes[id]),
        closeButton,
      )
      sheet.replaceChildren()
      if (id === "history") showRecent()
      if (id === "toc") {
        for (const a of toc) {
          const jump = node("a", "zn-row " + a.parentElement.className, a.textContent)
          jump.href = a.getAttribute("href")
          jump.onclick = () => close(false)
          sheet.append(jump)
        }
      }
      if (id === "browse" && dir) {
        const top = offsets.get(dir.key) || 0
        list.scrollTop = top < 20 ? 0 : top
        locate()
      }
      sheet.scrollTop = 0
      if (id === "toc") showCurrent(sheet, sheet.children[selected])
      closeButton.focus({ preventScroll: true })
    }
    function locate() {
      const el = query('[aria-current="page"]', list)
      if (!el || !list.clientHeight) return
      const a = el.getBoundingClientRect(),
        b = list.getBoundingClientRect()
      if (a.top < b.top || a.bottom > b.bottom)
        list.scrollTop += a.top - b.top - list.clientHeight / 3
    }
    function row(n, kind) {
      const a = anchor(n.key, "zn-row")
      a.title = n.title
      a.setAttribute("aria-label", n.label === n.title ? n.title : n.label + " · " + n.title)
      const text = node("span", "zn-name", n.label)
      const box = node("span", "zn-text")
      box.append(text)
      if (kind === "file" && n.review) {
        const why = node("small", "zn-why", n.review.reason)
        if (n.review.source === "ai") {
          why.title = "AI 본문 평가와 독자 반응을 반영한 추천"
          why.prepend(node("span", "zn-ai", "AI "))
        }
        box.append(why)
        a.setAttribute("aria-label", a.getAttribute("aria-label") + " · " + why.textContent)
      }
      a.append(icon(kind), box)
      if (kind === "history") a.append(node("small", "", n.dir.name))
      if (slug === n.key) a.setAttribute("aria-current", "page")
      return a
    }
    function showRecent() {
      if (!tree) return
      const items = recent.filter((k) => k !== slug && tree.notes.has(k))
      historyBox.replaceChildren()
      historyBox.hidden = !items.length
      if (items.length) {
        const b = button(
          "최근 본 글",
          "history",
          () => {
            fold = !fold
            showRecent()
            locate()
          },
          "zn-row zn-label",
        )
        b.append(node("span", "zn-text", "최근 본 글"), icon(fold ? "up" : "down"))
        b.setAttribute("aria-expanded", String(!fold))
        historyBox.append(b)
        if (!fold)
          for (const k of items.slice(0, 3)) historyBox.append(row(tree.notes.get(k), "history"))
      }
      if (mode === "history") {
        sheet.replaceChildren(...items.map((k) => row(tree.notes.get(k), "history")))
        if (!items.length) sheet.append(node("p", "zn-empty", "다른 글을 읽으면 여기에 표시돼요."))
      }
    }
    function folderRow(d) {
      const b = button(d.name, null, () => browse(d), "zn-row")
      b.append(icon("folder"), node("span", "zn-text", d.name))
      if (d.count) b.append(node("small", "", String(d.count)))
      b.append(icon("next"))
      if (slug.startsWith(d.key + "/")) b.classList.add("zn-ancestor")
      if (!d.count) {
        const direct = anchor(d.key + "/", "zn-row")
        direct.append(...b.childNodes)
        return direct
      }
      return b
    }
    function browse(d) {
      if (dir && list.clientHeight) offsets.set(dir.key, list.scrollTop)
      dir = d
      const crumbs = node("div", "zn-crumbs")
      const name = node("div", "zn-namebar")
      if (d.key) {
        const up = tree.folders.get(parent(d.key))
        for (const part of new Set([tree.root, up])) {
          if (crumbs.childElementCount) crumbs.append(icon("next"))
          const b = button(part.name, null, () => browse(part), "zn-parent")
          b.textContent = part.name
          crumbs.append(b)
        }
        const link = anchor(d.key + "/", "zn-dir", d.name)
        link.title = d.name + " 폴더 페이지 열기"
        link.append(icon("link"))
        name.append(link)
      } else name.append(node("strong", "zn-dir", "전체 주제"))
      name.append(
        node("small", "", d.count.toLocaleString("ko")),
        button("읽고 있는 글 위치로", "target", () => browse(ownDir())),
      )
      head.replaceChildren(crumbs, name)
      const content = document.createDocumentFragment()
      const group = (t) => content.append(node("div", "zn-group", t))
      if (!d.key) {
        const rest = new Set(d.folders)
        for (const g of config.groups) {
          const children = g.folders.map(([key]) => tree.folders.get(key)).filter(Boolean)
          if (children.length) group(g.title)
          for (const child of children) {
            rest.delete(child)
            content.append(folderRow(child))
          }
        }
        for (const child of rest) content.append(folderRow(child))
      } else {
        const chosen = d.notes.filter((n) => n.review)
        if (chosen.length) {
          group("먼저 읽기")
          for (const n of chosen) content.append(row(n, "file"))
        }
        if (chosen.length && (d.folders.length || d.notes.length > chosen.length))
          group(d.folders.length ? "폴더와 노트" : "다른 노트")
        for (const sub of d.folders) content.append(folderRow(sub))
      }
      for (const n of d.notes) if (!n.review) content.append(row(n, "file"))
      list.replaceChildren(content)
      list.scrollTop = offsets.get(d.key) || 0
      locate()
    }
    function hydrate() {
      list.replaceChildren(node("p", "zn-empty", "목록을 불러오는 중…"))
      load()
        .then((model) => {
          if (serial !== version) return
          tree = model
          if (input?.value) matches()
          if (tree.notes.has(slug)) {
            recent = [slug, ...recent.filter((k) => k !== slug && tree.notes.has(k))].slice(0, 30)
            try {
              sessionStorage.setItem("notes:recent", JSON.stringify(recent))
            } catch {}
          }
          showRecent()
          browse(ownDir())
        })
        .catch((error) => {
          console.warn("Note explorer", error)
          const retry = button("목록 다시 불러오기", null, hydrate, "zn-row")
          retry.textContent = retry.title
          list.replaceChildren(retry)
        })
    }
    // Supplement full-text search without changing Quartz's tokenizer or result ordering.
    const input = query(".search-bar", left)
    const matchBox = node("div", "zn-matches")
    matchBox.hidden = true
    input?.after(matchBox)
    function matches() {
      const normalize = (s) => s.toLowerCase().replace(/[\s._-]+/g, "")
      const q = normalize(input.value)
      matchBox.replaceChildren()
      matchBox.hidden = true
      if (!q || !tree) return
      for (const n of tree.notes.values()) {
        if (normalize(n.title) !== q && normalize(n.label) !== q) continue
        const link = anchor(n.key, "zn-match", n.title)
        link.append(node("small", "", n.dir.name))
        matchBox.append(link)
        if (matchBox.childElementCount === 3) break
      }
      matchBox.hidden = !matchBox.childElementCount
    }
    function followMatch(e) {
      if (
        e.key === "Enter" &&
        !e.isComposing &&
        matchBox.childElementCount === 1 &&
        !matchBox.hidden
      ) {
        e.preventDefault()
        e.stopImmediatePropagation()
        matchBox.firstChild.click()
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") matchBox.hidden = true
    }
    input?.addEventListener("input", matches)
    input?.addEventListener("focus", matches)
    input?.addEventListener("keydown", followMatch, true)
    const dismiss = () => close(false)
    const keydown = (e) => {
      if (!mode) return
      if (e.key === "Escape") close()
      if ((e.metaKey || e.ctrlKey) && e.key === "k") close(false)
      if (e.key !== "Tab" || !mobile.matches) return
      const focusable = [...section.querySelectorAll("button:not(:disabled),a[href]")].filter(
        (el) => el.offsetWidth && !top.contains(el),
      )
      const first = focusable[0],
        last = focusable.at(-1)
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    const remember = () => {
      if (dir && list.clientHeight) offsets.set(dir.key, list.scrollTop)
    }
    const cleanup = () => {
      stopWatchingWidth()
      version++
      window.removeEventListener("scroll", track)
      resize.disconnect()
      cancelAnimationFrame(frame)
      positions.set(slug, window.scrollY)
      remember()
      close(false)
      mobile.removeEventListener("change", dismiss)
      document.removeEventListener("keydown", keydown)
      search?.removeEventListener("click", dismiss)
      input?.removeEventListener("input", matches)
      input?.removeEventListener("focus", matches)
      input?.removeEventListener("keydown", followMatch, true)
      matchBox.remove()
      section.remove()
      logo.remove()
      root.classList.remove("zn-ready", "zn-compact")
    }
    mobile.addEventListener("change", dismiss)
    document.addEventListener("keydown", keydown)
    search?.addEventListener("click", dismiss)
    list.onscroll = remember
    sidebar.append(sheetTitle, head, list, historyBox, sheet)
    section.append(top, shade, sidebar, dock)
    left.append(section)
    root.classList.add("zn-ready")
    toggle()
    const stopWatchingWidth = watchReadingWidth(root)
    if (search && query("p", search)) {
      query("p", search).textContent = "노트 찾기"
      search.setAttribute("aria-label", "노트 찾기")
    }
    window.addCleanup(cleanup)
    hydrate()
    if (location.hash) {
      try {
        document
          .getElementById(decodeURIComponent(location.hash.slice(1)))
          ?.scrollIntoView({ behavior: "instant" })
      } catch {}
    } else if (positions.has(slug) || cursor > 0)
      window.scrollTo({ top: positions.get(slug) ?? 0, behavior: "instant" })
  }
  document.addEventListener("nav", mount)
  if (window.addCleanup) mount()
}
