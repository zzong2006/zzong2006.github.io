import { createHash } from "node:crypto"

// Only the published text and slug identify a revision. No visitor identifier.
export function revision(slug, text = "") {
  return createHash("sha256")
    .update(slug + "\n" + text)
    .digest("hex")
    .slice(0, 20)
}

export function isNote(slug, filePath) {
  return Boolean(
    slug?.includes("/") &&
    !slug.endsWith("/index") &&
    !/^(tags|private|resume|templates)\//.test(slug) &&
    filePath?.endsWith(".md"),
  )
}
