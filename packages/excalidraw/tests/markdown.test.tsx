import { Excalidraw } from "../index";

import { serializeAsClipboardJSON } from "../clipboard";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { act, fireEvent, render, screen, waitFor } from "./test-utils";

const { h } = window;

const openMarkdownEditor = () => {
  fireEvent.click(screen.getByTestId("toolbar-markdown"));
  return screen.getByLabelText("Markdown source") as HTMLTextAreaElement;
};

describe("Markdown canvas objects", () => {
  beforeEach(async () => {
    localStorage.clear();
    await render(<Excalidraw handleKeyboardGlobally />);
  });

  it("inserts a persistent formatted image from Markdown at the canvas center", async () => {
    const textarea = openMarkdownEditor();
    fireEvent.change(textarea, { target: { value: "# Hello\n\n**world**" } });
    expect(screen.getByAltText("Preview")).toHaveAttribute("src");
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));

    await waitFor(() => {
      expect(h.app.api.getSceneElements()).toHaveLength(1);
    });
    const element = h.app.api.getSceneElements()[0];
    expect(element).toMatchObject({
      type: "image",
      customData: { markdown: "# Hello\n\n**world**" },
    });
    if (element.type !== "image" || !element.fileId) {
      throw new Error("Markdown should be stored as an initialized image");
    }

    const file = h.app.api.getFiles()[element.fileId];
    expect(file.mimeType).toBe("image/svg+xml");
    expect(file.dataURL).toContain("base64,");
    const svg = atob(file.dataURL.split(",")[1]);
    expect(svg).toContain("<text");
    expect(svg).toContain('<tspan font-weight="700">world</tspan>');
    expect(JSON.parse(JSON.stringify(element)).customData.markdown).toBe(
      "# Hello\n\n**world**",
    );
    const copied = JSON.parse(
      serializeAsClipboardJSON({
        elements: [element],
        files: h.app.api.getFiles(),
      }),
    );
    expect(copied.elements[0].customData.markdown).toBe("# Hello\n\n**world**");
    expect(copied.files[element.fileId].dataURL).toBe(file.dataURL);
    expect(element.x + element.width / 2).toBeCloseTo(
      h.app.state.width / 2 - h.app.state.scrollX,
      0,
    );
    expect(element.y + element.height / 2).toBeCloseTo(
      h.app.state.height / 2 - h.app.state.scrollY,
      0,
    );
    Keyboard.undo();
    await waitFor(() => {
      expect(h.app.api.getSceneElements()).toHaveLength(0);
    });
  });

  it("edits a selected Markdown object using the same toolbar action", async () => {
    const textarea = openMarkdownEditor();
    fireEvent.change(textarea, { target: { value: "Original" } });
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    await waitFor(() => expect(h.app.api.getSceneElements()).toHaveLength(1));
    const original = h.app.api.getSceneElements()[0];
    act(() => API.setSelectedElements([original]));

    const editTextarea = openMarkdownEditor();
    expect(editTextarea.value).toBe("Original");
    fireEvent.change(editTextarea, { target: { value: "**Updated**" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));

    await waitFor(() => {
      expect(h.app.api.getSceneElements()[0].customData?.markdown).toBe(
        "**Updated**",
      );
    });
    expect(h.app.api.getSceneElements()[0].id).toBe(original.id);
  });

  it("shows and opens with the M keyboard shortcut", async () => {
    const toolbarButton = screen.getByTestId("toolbar-markdown");
    expect(toolbarButton).toHaveAttribute("aria-keyshortcuts", "M");
    expect(
      toolbarButton.querySelector(".ToolIcon__keybinding"),
    ).toHaveTextContent("M");

    Keyboard.keyPress("m");

    expect(await screen.findByLabelText("Markdown source")).toBeDefined();
  });
});
