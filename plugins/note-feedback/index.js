import { h } from "preact"
import { feedback } from "./browser.js"
import { isNote, revision } from "./version.js"
import metadata from "./package.json" with { type: "json" }
export const manifest = metadata.quartz

export const NoteFeedback = () => {
  function vote(value, label) {
    return h(
      "button",
      { type: "button", "aria-pressed": "false", "data-vote": value },
      h(
        "svg",
        {
          width: 17,
          height: 17,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": 1.7,
          "stroke-linejoin": "round",
          "aria-hidden": "true",
        },
        h("path", {
          d: "M7 10v11H3V10zM7 10l5-8c3 0 3 3 2 7h5a2 2 0 0 1 2 2.5l-2 8A2 2 0 0 1 17 21H7",
        }),
      ),
      label,
    )
  }
  const Component = ({ fileData, cfg }) => {
    const { slug, relativePath: filePath, text, unlisted } = fileData
    const analytics = cfg.analytics
    if (
      unlisted ||
      !isNote(slug, filePath) ||
      analytics?.provider !== "goatcounter" ||
      !analytics.websiteId
    )
      return null
    return h(
      "section",
      {
        class: "note-feedback",
        "aria-label": "노트 평가",
        "data-feedback": "note-v1-" + revision(slug, text),
        "data-endpoint": "https://" + analytics.websiteId + ".goatcounter.com/count",
      },
      h("span", null, "이 글이 도움이 됐나요?"),
      h(
        "div",
        null,
        vote("up", "좋아요"),
        vote("down", "싫어요"),
        h("button", { type: "button", "data-send": "", hidden: true }, "보내기"),
      ),
      h("small", { role: "status", "aria-live": "polite" }),
    )
  }
  Component.afterDOMLoaded = "(" + feedback + ")()"
  Component.css = `
.note-feedback { display:flex; flex-wrap:wrap; align-items:center; gap:.65rem 1rem; margin:2.2rem 0 1.5rem; padding:1rem 0; border-block:1px solid var(--lightgray); color:var(--darkgray); font-size:.94rem }
.note-feedback > span { font-weight:550 }
.note-feedback div { display:flex; flex-wrap:wrap; gap:.45rem }
.note-feedback button:not([hidden]) { display:inline-flex; align-items:center; gap:.35rem; font:inherit; font-size:.9rem; color:inherit; cursor:pointer; padding:.45rem .75rem; min-height:40px; border:1px solid var(--lightgray); border-radius:.65rem; background:transparent }
.note-feedback button[aria-pressed=true], .note-feedback button:hover:not(:disabled) { color:var(--secondary); background:var(--highlight); border-color:var(--secondary) }
.note-feedback button:focus-visible { outline:2px solid var(--secondary); outline-offset:2px }
.note-feedback button[data-send] { background:var(--secondary); color:var(--light) }
.note-feedback button:disabled { cursor:default }
.note-feedback button[aria-pressed=false]:disabled { opacity:.55 }
.note-feedback [data-vote=down] svg { transform:rotate(180deg) }
.note-feedback small:empty { display:none }
.note-feedback small { flex-basis:100%; font-size:.84rem }
`
  return Component
}
export default NoteFeedback
