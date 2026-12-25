import assert from "node:assert/strict"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { ExplorerDatesIndex, reviewedNotes } from "./index.js"

test("explorer labels respect alias order without changing titles or exposing hidden notes", async () => {
  const output = await mkdtemp(path.join(tmpdir(), "explorer-labels-"))
  const note = (slug, frontmatter, extra = {}) => [
    null,
    { data: { slug, relativePath: `${slug}.md`, frontmatter, ...extra } },
  ]
  try {
    const content = [
      note("llm/GSPO", {
        title: "Group Sequence Policy Optimization",
        aliases: [null, "", "Group Sequence Policy Optimization", "GSPO", "G"],
      }),
      note("llm/GRPO", { title: "Group Relative Policy Optimization", alias: "GRPO" }),
      note("llm/DPO", { title: "DPO", aliases: ["Direct Preference Optimization"] }),
      note("llm/index", { title: "Language Models", aliases: ["LLM"] }),
      note("hidden", { title: "Hidden note", aliases: ["H"] }, { unlisted: true }),
    ]
    await ExplorerDatesIndex().emit({ argv: { output } }, content)
    const index = JSON.parse(await readFile(path.join(output, "static/explorerDates.json"), "utf8"))
    assert.deepEqual(index.labels, {
      "llm/GSPO": { label: "GSPO", title: "Group Sequence Policy Optimization" },
      "llm/GRPO": { label: "GRPO", title: "Group Relative Policy Optimization" },
    })
    assert.equal(content[0][1].data.frontmatter.title, "Group Sequence Policy Optimization")
    assert.deepEqual(index.files, {}) // Labels also work when dates are unavailable.
  } finally {
    await rm(output, { recursive: true, force: true })
  }
})

test("recommendations require reviewed evidence and are capped per folder", () => {
  const notes = new Map([
    ["f/short", "definition"],
    ["f/hub", "many links"],
    ["f/a", "worked example"],
    ["f/b", "worked example"],
    ["f/c", "worked example"],
    ["g/d", "worked example"],
  ])
  const reviews = ["f/short", "f/b", "f/a", "f/c", "g/d", "missing"].map((slug) => ({
    slug,
    reason: "why",
    evidence: ["worked", "example"],
  }))
  assert.deepEqual(reviewedNotes(notes, reviews), {
    "f/b": { order: 1, reason: "why" },
    "f/a": { order: 2, reason: "why" },
    "g/d": { order: 1, reason: "why" },
  })
  assert.deepEqual(reviewedNotes(notes), {})
})

test("unlisted reviews and backlink counts do not leak into the explorer", async () => {
  const output = await mkdtemp(path.join(tmpdir(), "explorer-reviews-"))
  try {
    const slug = "retrieval/sparse/bm25"
    const content = [
      [
        null,
        {
          data: {
            slug,
            relativePath: slug + ".md",
            text: "quick fox TF 포화 0.520",
            unlisted: true,
          },
        },
      ],
      ...["a", "b", "c", "d"].map((s) => [
        null,
        { data: { slug: "f/" + s, relativePath: "f/" + s + ".md", links: ["f/a"] } },
      ]),
    ]
    await ExplorerDatesIndex().emit({ argv: { output } }, content)
    const index = JSON.parse(await readFile(path.join(output, "static/explorerDates.json"), "utf8"))
    assert.deepEqual(index.recommended, {})
    assert.ok(!("pins" in index))
  } finally {
    await rm(output, { recursive: true, force: true })
  }
})

test("explorer index keeps only slug, title and filePath, and skips unlisted notes", async () => {
  // 탐색기가 검색용 본문(contentIndex.json)을 기다리지 않도록 가벼운 인덱스를 따로 낸다.
  // 항목은 content-index 와 같게 unlisted 만 뺀다. 폴더 페이지와 제목 없는 노트도 들어가야 트리가 같다.
  const output = await mkdtemp(path.join(tmpdir(), "explorer-index-"))
  const note = (slug, frontmatter, extra = {}) => [
    null,
    {
      data: { slug, relativePath: `${slug}.md`, frontmatter, text: "body", links: ["x"], ...extra },
    },
  ]
  try {
    const content = [
      note("papers/bandit/linucb", { title: "LinUCB", tags: ["bandit"] }),
      note("papers/index", { title: "Papers" }),
      note("untitled", {}),
      note("hidden", { title: "Hidden" }, { unlisted: true }),
    ]
    const emitted = await ExplorerDatesIndex().emit({ argv: { output } }, content)
    const indexPath = path.join(output, "static/explorerIndex.json")
    assert.ok(emitted.includes(indexPath))
    const index = JSON.parse(await readFile(indexPath, "utf8"))
    assert.deepEqual(index, {
      "papers/bandit/linucb": {
        slug: "papers/bandit/linucb",
        filePath: "papers/bandit/linucb.md",
        title: "LinUCB",
      },
      "papers/index": { slug: "papers/index", filePath: "papers/index.md", title: "Papers" },
      untitled: { slug: "untitled", filePath: "untitled.md", title: "" },
    })
  } finally {
    await rm(output, { recursive: true, force: true })
  }
})

test("folder browsing counts descendants once and ignores stale backlink pins", async () => {
  const { makeTree } = await import("../explorer-follow-active/navigation.js")
  const items = [
    "index",
    "tags/topic",
    "ml/index",
    "ml/a",
    "ml/b",
    "ml/z",
    "ml/sub/c",
    "resume/index",
  ]
  const pages = Object.fromEntries(items.map((key) => [key, { filePath: key + ".md", title: key }]))
  const tree = makeTree(
    pages,
    {
      pins: { "ml/b": { rank: 1, backlinks: 300 } },
      recommended: { "ml/z": { order: 1, reason: "worked example" } },
      labels: { "ml/sub/c": { label: "C" } },
    },
    { groups: [{ folders: [["ml", "머신러닝"]] }], labels: {} },
    (s) => s,
  )
  assert.equal(tree.root.count, 4)
  assert.equal(tree.folders.get("ml").name, "머신러닝")
  assert.deepEqual(
    tree.folders.get("ml").notes.map((n) => n.key),
    ["ml/z", "ml/a", "ml/b"],
  )
  assert.equal(tree.notes.get("ml/sub/c").label, "C")
  assert.equal(tree.folders.get("resume").count, 0)
  assert.equal(tree.folders.has("tags"), false)
})
