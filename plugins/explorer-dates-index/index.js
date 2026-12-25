import { readingList } from "./reading-list.js"
import fs from "node:fs/promises"
import path from "node:path"

export const manifest = {
  name: "explorer-dates-index",
  displayName: "Explorer Dates Index",
  description:
    "Emits the explorer's light page index, latest modified timestamps, labels and reviewed notes.",
  version: "1.0.0",
  category: "emitter",
  defaultEnabled: true,
  defaultOptions: {
    outputPath: "static/explorerDates.json",
    indexPath: "static/explorerIndex.json",
  },
}

const defaultOptions = {
  outputPath: "static/explorerDates.json",
  indexPath: "static/explorerIndex.json",
}

function dateValue(data) {
  const dates = data?.dates ?? {}
  const rawDate = dates.modified ?? dates.created ?? dates.published
  if (!rawDate) return undefined

  const date = rawDate instanceof Date ? rawDate : new Date(rawDate)
  const timestamp = date.getTime()
  return Number.isNaN(timestamp) ? undefined : timestamp
}

function isIndexSlug(slug) {
  return slug === "index" || slug.endsWith("/index")
}

function isDisplayableMarkdown(data) {
  const slug = String(data?.slug ?? "")
  const relativePath = String(data?.relativePath ?? "")
  return (
    slug &&
    data?.unlisted !== true &&
    relativePath.toLowerCase().endsWith(".md") &&
    !slug.startsWith("tags/")
  )
}

function parentFolderSlugs(slug) {
  const parts = String(slug ?? "")
    .split("/")
    .filter(Boolean)
  if (parts.length === 0) return []

  const folderParts = isIndexSlug(slug) ? parts.slice(0, -1) : parts.slice(0, -1)
  const folders = []
  for (let index = 1; index <= folderParts.length; index += 1) {
    folders.push(`${folderParts.slice(0, index).join("/")}/index`)
  }

  if (isIndexSlug(slug) && slug !== "index" && !folders.includes(slug)) {
    folders.push(slug)
  }

  return folders
}

// Only the public notes that still contain the reviewed examples qualify.
export function reviewedNotes(notes, reviews = readingList) {
  const selected = {}
  const counts = new Map()
  for (const { slug, reason, evidence } of reviews) {
    const text = notes.get(slug)
    const folder = slug.slice(0, slug.lastIndexOf("/"))
    const count = counts.get(folder) ?? 0
    if (!text || !reason.trim() || !evidence.length || count >= 2 || selected[slug]) continue
    if (!evidence.every((part) => text.includes(part))) continue
    selected[slug] = { reason, order: count + 1 }
    counts.set(folder, count + 1)
  }
  return selected
}

// 탐색기는 slug·title·filePath 만 쓴다. 그런데 기본으로는 검색용 본문까지 든 contentIndex.json
// (4MB)을 다 받아야 그려진다. 같은 항목에서 세 필드만 떼어 따로 내보낸다.
// 항목 고르는 규칙은 content-index 플러그인과 같게 둔다: unlisted 만 빼고 전부.
function explorerIndexEntry(data) {
  if (data.unlisted === true || !data.slug) return undefined
  return {
    slug: data.slug,
    filePath: data.relativePath,
    title: data.frontmatter?.title ?? "",
  }
}

function outputFile(ctx, filePath) {
  return path.isAbsolute(filePath) ? filePath : path.join(ctx.argv.output, filePath)
}

async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, `${JSON.stringify(value)}\n`, "utf8")
}

async function emitExplorerDates(ctx, content, options) {
  const files = {}
  const folders = {}
  const labels = {}
  const notes = new Map()
  const pages = {}

  for (const [, file] of content) {
    const data = file.data ?? {}
    const entry = explorerIndexEntry(data)
    if (entry) pages[entry.slug] = entry
    if (!isDisplayableMarkdown(data)) continue

    const slug = String(data.slug ?? "")
    if (!isIndexSlug(slug)) notes.set(slug, data.text ?? "")
    const frontmatter = data.frontmatter ?? {}
    const title = String(frontmatter.title ?? "").trim()
    const rawAliases = frontmatter.aliases ?? frontmatter.alias
    const aliases = Array.isArray(rawAliases) ? rawAliases : [rawAliases]
    // Alias order is author-controlled. Use the first shorter name, not an
    // arbitrary shortest synonym. Keep the full title for hover/accessibility.
    const alias = aliases.find(
      (value) => typeof value === "string" && value.trim() && value.trim().length < title.length,
    )
    if (alias && !isIndexSlug(slug)) labels[slug] = { label: alias.trim(), title }

    const modified = dateValue(data)
    if (!modified) continue

    files[slug] = modified
    for (const folderSlug of parentFolderSlugs(slug)) {
      folders[folderSlug] = Math.max(folders[folderSlug] ?? 0, modified)
    }
  }

  const outputPath = outputFile(ctx, options.outputPath)
  await writeJson(outputPath, {
    version: 1,
    generatedAt: new Date().toISOString(),
    files,
    folders,
    labels,
    recommended: reviewedNotes(notes),
  })

  const indexPath = outputFile(ctx, options.indexPath)
  await writeJson(indexPath, pages)

  return [outputPath, indexPath]
}

export const ExplorerDatesIndex = (userOpts = {}) => {
  const options = { ...defaultOptions, ...userOpts }

  return {
    name: "ExplorerDatesIndex",
    emit: (ctx, content) => emitExplorerDates(ctx, content, options),
    partialEmit: (ctx, content) => emitExplorerDates(ctx, content, options),
  }
}

export default ExplorerDatesIndex
