import { BuildCtx } from "../util/ctx"
import { PerfTimer } from "../util/perf"
import { ProcessedContent } from "../plugins/vfile"
import { resolveArchivedLinks } from "./archivedLinks"

export function filterContent(ctx: BuildCtx, content: ProcessedContent[]): ProcessedContent[] {
  const { cfg, argv } = ctx
  const perf = new PerfTimer()
  const parsed = content
  const initialLength = content.length
  for (const plugin of cfg.plugins.filters) {
    const updatedContent = content.filter((item) => plugin.shouldPublish(ctx, item))

    if (argv.verbose) {
      const diff = content.filter((x) => !updatedContent.includes(x))
      for (const file of diff) {
        console.log(`[filter:${plugin.name}] ${file[1].data.slug}`)
      }
    }

    content = updatedContent
  }

  console.log(`Filtered out ${initialLength - content.length} files in ${perf.timeSince()}`)
  if (initialLength === content.length) return content

  const hidden = new Set<string>()
  for (const [, file] of parsed) {
    if (file.data.slug) hidden.add(file.data.slug)
  }
  for (const [, file] of content) {
    if (file.data.slug) hidden.delete(file.data.slug)
  }
  return content.map((page) => resolveArchivedLinks(page, hidden))
}
