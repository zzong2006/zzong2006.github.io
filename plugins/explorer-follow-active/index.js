import { FOLDER_GROUPS, FOLDER_LABELS, tidyFolderName } from "../shared/folder-names.js"
import { navigation, makeTree } from "./navigation.js"

export const manifest = {
  name: "explorer-follow-active",
  displayName: "Explorer Follow Active",
  description: "Folder navigation, reading history and table of contents tracking.",
  version: "1.0.0",
  category: "transformer",
  defaultEnabled: true,
}

export const ExplorerFollowActive = () => ({
  name: "ExplorerFollowActive",
  markdownPlugins: () => [],
  externalResources() {
    const config = JSON.stringify({ groups: FOLDER_GROUPS, labels: FOLDER_LABELS })
    return {
      js: [
        {
          contentType: "inline",
          loadTime: "afterDOMReady",
          script: `(${navigation})(${config}, ${makeTree}, ${tidyFolderName});`,
        },
      ],
    }
  },
})

export default ExplorerFollowActive
