import { h } from "preact"
import { resolveRelative, simplifySlug } from "@quartz-community/utils"

const defaultOptions = {
  hideWhenEmpty: true,
  maxMentions: 8,
  snippetLength: 180,
}

const latexSymbols = new Map([
  ["alpha", "α"],
  ["beta", "β"],
  ["gamma", "γ"],
  ["lambda", "λ"],
  ["mu", "μ"],
  ["pi", "π"],
  ["theta", "θ"],
  ["sigma", "σ"],
  ["Sigma", "Σ"],
  ["mid", "|"],
  ["sum", "∑"],
  ["infty", "∞"],
  ["leq", "≤"],
  ["geq", "≥"],
  ["neq", "≠"],
  ["times", "×"],
  ["cdot", "·"],
])

const subscriptMap = new Map(
  Object.entries({
    0: "₀",
    1: "₁",
    2: "₂",
    3: "₃",
    4: "₄",
    5: "₅",
    6: "₆",
    7: "₇",
    8: "₈",
    9: "₉",
    i: "ᵢ",
    j: "ⱼ",
    k: "ₖ",
    n: "ₙ",
  }),
)

const superscriptMap = new Map(
  Object.entries({
    0: "⁰",
    1: "¹",
    2: "²",
    3: "³",
    4: "⁴",
    5: "⁵",
    6: "⁶",
    7: "⁷",
    8: "⁸",
    9: "⁹",
    "+": "⁺",
    "-": "⁻",
    "=": "⁼",
    n: "ⁿ",
    k: "ᵏ",
  }),
)

function scriptText(value, scriptMap) {
  return String(value ?? "")
    .split("")
    .map((char) => scriptMap.get(char) ?? char)
    .join("")
}

function stripMath(value) {
  return String(value ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\\\[[\s\S]*?\\\]/g, " ")
    .replace(/\$[^$\n]*\$/g, " ")
    .replace(/\\\([\s\S]*?\\\)/g, " ")
    .split(/\r?\n/)
    .map((line) => (isMathHeavyLine(line) ? " " : line))
    .join("\n")
}

function simplifyLatex(value) {
  return String(value ?? "")
    .replace(/\\(?:operatorname|mathrm|mathbf|boldsymbol|mathbb|text)\{([^{}]*)\}/g, "$1")
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1/$2")
    .replace(/\\(?:left|right|displaystyle|limits|top)\b/g, " ")
    .replace(/\\([A-Za-z]+)(?=[^A-Za-z]|$)/g, (_, name) => latexSymbols.get(name) ?? " ")
    // 밑변이 한 글자일 때만 첨자로 바꾼다. 실제 LaTeX 는 q_i, k_1, D_{KL} 처럼 쓰기
    // 때문이다. 이 조건이 없으면 batch_size 가 batchsᵢze 로,
    // gradient_accumulation_steps 가 gradientaccumulatᵢoₙsteps 로 바뀐다.
    // stripMath 는 펜스 코드블록만 지우고, 이 단계에서는 백틱이 이미 사라진 뒤라서
    // 코드였는지 알 방법이 없다. 그래서 모양으로 가른다.
    .replace(
      /(^|[^A-Za-z0-9])([A-Za-z0-9])_\{?([A-Za-z0-9]+)\}?/g,
      (_, before, base, value) => before + base + scriptText(value, subscriptMap),
    )
    .replace(
      /(^|[^A-Za-z0-9])([A-Za-z0-9])\^\{?([A-Za-z0-9+=-]+)\}?/g,
      (_, before, base, value) => before + base + scriptText(value, superscriptMap),
    )
    .replace(/\\\\/g, " ")
    .replace(/[{}]/g, "")
}

function mathNoise(value) {
  const text = String(value ?? "")
  const latexCommands = text.match(/\\[A-Za-z]+/g)?.length ?? 0
  const equationMarks = text.match(/[=^_{}]/g)?.length ?? 0
  return latexCommands * 4 + equationMarks
}

function isMathHeavyLine(value) {
  const text = String(value ?? "").trim()
  if (!text) {
    return false
  }

  const latexCommands = text.match(/\\[A-Za-z]+/g)?.length ?? 0
  const equationMarks = text.match(/[=^_{}]/g)?.length ?? 0
  const proseText = text.replace(/\\[A-Za-z]+/g, " ").replace(/[=^_{}()[\],|+\-*/]/g, " ")
  const proseWords = proseText.match(/[A-Za-z가-힣]{2,}/g)?.length ?? 0
  return (
    (latexCommands >= 4 && equationMarks >= 2) ||
    (latexCommands >= 2 && equationMarks >= 2 && proseWords <= 12) ||
    (latexCommands >= 1 && equationMarks >= 1 && proseWords <= 4)
  )
}

function cleanText(value) {
  return simplifyLatex(stripMath(value))
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias ?? target)
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/gm, " ")
    .replace(/[`*~>#]+/g, " ")
    // 밑줄은 단어 경계에서만 지운다. 마크다운 강조는 _word_ 형태이므로 경계만
    // 다듬으면 충분하고, batch_size 같은 snake_case 식별자는 그대로 살아남는다.
    .replace(/(^|\s)_+/g, "$1")
    .replace(/_+(?=\s|$)/g, "")
    .replace(/-{2,}/g, " ")
    .replace(/\s+([,.;:)])/g, "$1")
    .replace(/([(])\s+/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
}

function textBlocks(value) {
  const blocks = []
  let current = []

  const flush = () => {
    if (current.length > 0) {
      blocks.push(current.join(" "))
      current = []
    }
  }

  for (const line of String(value ?? "").split(/\r?\n/)) {
    if (!line.trim() || isMathHeavyLine(line)) {
      flush()
      continue
    }
    current.push(line)
  }
  flush()
  return blocks
}

function bestSnippetText(sourceText, terms) {
  const candidates = textBlocks(sourceText)
    .map((block) => ({
      text: cleanText(block),
      score: mathNoise(block),
    }))
    .filter(({ text }) => text && findTerm(text, terms))
    .sort((a, b) => a.score - b.score || a.text.length - b.text.length)

  return candidates[0]?.text ?? cleanText(sourceText)
}

function titleTerms(fileData) {
  const frontmatter = fileData.frontmatter ?? {}
  const slug = String(simplifySlug(String(fileData.slug ?? "")))
  const slugLeaf = slug.split("/").filter(Boolean).at(-1) ?? ""
  const title = String(frontmatter.title ?? "")
  const aliases = Array.isArray(frontmatter.aliases) ? frontmatter.aliases : []

  return Array.from(
    new Set(
      [title, title.replace(/^[A-Z]\)\s*/, ""), title.replace(/^\d+\.\s*/, ""), slugLeaf, ...aliases]
        .flatMap((term) => [
          String(term),
          String(term).replace(/[?？]/g, ""),
          String(term).replace(/[-_]+/g, " "),
        ])
        .map((term) => term.trim())
        .filter((term) => term.length >= 2),
    ),
  ).sort((a, b) => b.length - a.length)
}

function findTerm(text, terms) {
  const lower = text.toLowerCase()
  for (const term of terms) {
    const index = lower.indexOf(term.toLowerCase())
    if (index !== -1) {
      return { term, index, length: term.length }
    }
  }
  return undefined
}

function excerpt(sourceText, terms, snippetLength) {
  const text = bestSnippetText(sourceText, terms)
  if (!text) {
    return { before: "", match: "", after: "" }
  }

  const hit = findTerm(text, terms)
  if (!hit) {
    const clipped = text.slice(0, snippetLength)
    return { before: clipped, match: "", after: text.length > clipped.length ? "..." : "" }
  }

  const half = Math.floor((snippetLength - hit.length) / 2)
  const start = Math.max(0, hit.index - half)
  const end = Math.min(text.length, hit.index + hit.length + half)
  return {
    before: `${start > 0 ? "..." : ""}${text.slice(start, hit.index)}`,
    match: text.slice(hit.index, hit.index + hit.length),
    after: `${text.slice(hit.index + hit.length, end)}${end < text.length ? "..." : ""}`,
  }
}

function renderTextWithMath(text) {
  const nodes = []
  const pattern =
    /(?:[A-Z]\([A-Za-z0-9₀-₉ᵢⱼₖₙ⁰-⁹⁺⁻⁼ⁿᵏα-ωΑ-ΩθμπΣγλ|,\s.]{1,36}\)|[A-Za-zα-ωΑ-ΩθμπΣγλ][₀-₉ᵢⱼₖₙ]+|[θμπΣγλ](?:\s*[=∝]\s*[\d.]+)?)/g
  let lastIndex = 0
  let match

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    nodes.push(h("span", { class: "linked-mention-math" }, match[0]))
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

function compareMentions(a, b) {
  const aTitle = String(a.frontmatter?.title ?? "")
  const bTitle = String(b.frontmatter?.title ?? "")
  return aTitle.localeCompare(bTitle, undefined, { numeric: true, sensitivity: "base" })
}

function isSyntheticPage(slug) {
  return slug === "" || slug === "index" || slug.startsWith("tags/")
}

export const LinkedMentions = (opts) => {
  const options = { ...defaultOptions, ...opts }

  const Component = ({ fileData, allFiles, displayClass }) => {
    const rawSlug = String(fileData.slug ?? "")
    const slug = String(simplifySlug(rawSlug))

    if (isSyntheticPage(rawSlug) || isSyntheticPage(slug)) {
      return null
    }

    const backlinks = allFiles
      .filter((file) => file.unlisted !== true)
      .filter((file) => file.slug && file.slug !== fileData.slug)
      .filter((file) => Array.isArray(file.links) && file.links.includes(slug))
      .sort(compareMentions)
      .slice(0, options.maxMentions)

    if (options.hideWhenEmpty && backlinks.length === 0) {
      return null
    }

    const terms = titleTerms(fileData)
    return h(
      "section",
      { class: ["linked-mentions", displayClass].filter(Boolean).join(" ") },
      h("div", { class: "linked-mentions-header" }, [
        h("h2", null, "링크된 언급"),
        h("span", { class: "linked-mentions-count" }, String(backlinks.length)),
      ]),
      backlinks.length === 0
        ? h("p", { class: "linked-mentions-empty" }, "아직 이 노트를 링크한 공개 노트가 없습니다.")
        : h(
            "div",
            { class: "linked-mentions-list" },
            backlinks.map((file) => {
              const title = file.frontmatter?.title ?? file.slug
              const snippet = excerpt(file.text ?? file.description ?? "", terms, options.snippetLength)
              return h("article", { class: "linked-mention-card" }, [
                h(
                  "a",
                  {
                    class: "linked-mention-title internal",
                    href: resolveRelative(fileData.slug, file.slug),
                  },
                  title,
                ),
                h("p", { class: "linked-mention-snippet" }, [
                  ...renderTextWithMath(snippet.before),
                  snippet.match ? h("mark", null, renderTextWithMath(snippet.match)) : null,
                  ...renderTextWithMath(snippet.after),
                ]),
              ])
            }),
          ),
    )
  }

  Component.css = `
.linked-mentions {
  margin-top: 3rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--lightgray);
}

.linked-mentions-header {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.linked-mentions-header h2 {
  font-size: 1.35rem;
  margin: 0;
}

.linked-mentions-count {
  color: var(--gray);
  font-weight: 700;
}

.linked-mentions-list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.85rem;
}

.linked-mention-card {
  min-width: 0;
  border: 1px solid var(--lightgray);
  border-radius: 6px;
  padding: 0.9rem 1rem;
  background: color-mix(in srgb, var(--light) 92%, var(--lightgray));
}

.linked-mention-title {
  display: inline-block;
  margin-bottom: 0.35rem;
  font-weight: 700;
  background: transparent;
}

.linked-mention-snippet, .linked-mention-title {
  overflow-wrap: anywhere;
}

.linked-mention-snippet {
  margin: 0;
  color: var(--darkgray);
  line-height: 1.6;
}

.linked-mention-snippet mark {
  padding: 0 0.1rem;
  background: var(--textHighlight);
  color: inherit;
}

.linked-mention-math {
  font-family: "KaTeX_Main", "Times New Roman", serif;
  font-size: 0.98em;
}

.linked-mentions-empty {
  color: var(--gray);
}
`

  return Component
}
