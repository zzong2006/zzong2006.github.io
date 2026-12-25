import { visit } from "unist-util-visit"
import { VFile } from "vfile"
import type { ProcessedContent } from "../plugins/vfile"
import archivedSources from "./archivedSources.json"

// Only forward to reviewed, previously published sources. Never extract URLs from drafts.
const sources = new Map(Object.entries(archivedSources))

export function resolveArchivedLinks(
  page: ProcessedContent,
  hidden: ReadonlySet<string>,
): ProcessedContent {
  const [tree, file] = page
  const links = file.data.links
  if (!links?.some((slug) => hidden.has(slug))) return page

  // The watch server reuses the parsed page if a target is published again.
  const htmlAst = structuredClone(tree)
  visit(htmlAst, "element", (node) => {
    if (node.tagName !== "a") return
    const slug = node.properties["data-slug"]
    if (typeof slug !== "string" || !hidden.has(slug)) return

    const href = sources.get(slug)
    if (href) {
      node.properties = { href, className: ["external", "external-link"] }
    } else {
      node.tagName = "span"
      node.properties = {}
    }
  })
  const output = new VFile(file)
  output.data = { ...file.data, htmlAst, links: links.filter((slug) => !hidden.has(slug)) }
  return [htmlAst, output]
}
