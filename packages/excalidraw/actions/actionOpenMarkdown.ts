import { KEYS } from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import { register } from "./register";

export const actionOpenMarkdown = register({
  name: "openMarkdown",
  label: "markdown.title",
  viewMode: false,
  trackEvent: { category: "toolbar", action: "markdown" },
  keyTest: (event) =>
    !event[KEYS.CTRL_OR_CMD] &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "m",
  perform: (_elements, appState) => {
    if (appState.openDialog) {
      return false;
    }
    return {
      appState: {
        ...appState,
        openDialog: { name: "markdown" },
      },
      captureUpdate: CaptureUpdateAction.NEVER,
    };
  },
});
