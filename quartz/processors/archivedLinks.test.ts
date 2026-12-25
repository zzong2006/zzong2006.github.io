import assert from "node:assert/strict"
import test from "node:test"
import { VFile } from "vfile"
import type { Root } from "hast"
import type { SimpleSlug } from "../util/path"
import { resolveArchivedLinks } from "./archivedLinks"

test("use reviewed sources, keep other labels, and leave parsed pages reusable", () => {
  const archived = "machine_learning/linear_models/poisson-regression"
  const links = [archived, "draft", "visible"] as SimpleSlug[]
  const tree: Root = {
    type: "root",
    children: links.map((slug) => ({
      type: "element",
      tagName: "a",
      properties: { href: "./" + slug, "data-slug": slug, className: ["internal"] },
      children: [{ type: "text", value: "label" }],
    })),
  }
  const file = new VFile({ data: { links, htmlAst: tree } })
  const [html, output] = resolveArchivedLinks([tree, file], new Set([archived, "draft"]))
  assert.deepEqual(output.data.links, ["visible"])
  assert.equal(output.data.htmlAst, html)
  assert.deepEqual(html.children[0], {
    type: "element",
    tagName: "a",
    properties: {
      href: "https://en.wikipedia.org/wiki/Poisson_regression",
      className: ["external", "external-link"],
    },
    children: [{ type: "text", value: "label" }],
  })
  assert.deepEqual(html.children[1], {
    type: "element",
    tagName: "span",
    properties: {},
    children: [{ type: "text", value: "label" }],
  })
  assert.deepEqual(html.children[2], tree.children[2])
  assert.equal(file.data.links?.length, 3)
  assert.equal(resolveArchivedLinks([tree, file], new Set())[0], tree)
  assert.notDeepEqual(tree.children[0], html.children[0])
})
