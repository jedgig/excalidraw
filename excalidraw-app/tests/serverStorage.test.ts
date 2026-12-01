import { restoreAppState } from "@excalidraw/excalidraw/data/restore";
import { vi } from "vitest";

import {
  fetchServerWorkspace,
  saveServerPageImmediately,
} from "../data/serverStorage";
import { didElementChange } from "../data/serverPageSync";

const server = {
  id: "server-1",
  name: "Server",
  url: "http://127.0.0.1:8787",
  password: "secret",
};

describe("server storage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("restores collaborators as a Map when loading old server data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            tree: [{ id: "page-1", name: "Page", type: "page" }],
            activePageId: "page-1",
            pages: {
              "page-1": {
                elements: [],
                appState: { collaborators: {} },
                files: [],
              },
            },
          }),
          { status: 200 },
        ),
      ),
    );

    const workspace = await fetchServerWorkspace(server);
    const appState = restoreAppState(
      workspace.pages?.["page-1"]?.appState || null,
      null,
    );

    expect(appState.collaborators).toBeInstanceOf(Map);
  });

  it("does not persist transient collaborators", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await saveServerPageImmediately(server, "page-1", {
      elements: [],
      appState: { collaborators: new Map() },
      files: [],
    });

    const requestBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(requestBody.appState).not.toHaveProperty("collaborators");
  });

  it("sends changed versions and deletion tombstones without unchanged elements", () => {
    const previous = {
      id: "element",
      version: 1,
      versionNonce: 10,
      isDeleted: false,
    };

    expect(
      didElementChange({ ...previous, version: 2, versionNonce: 20 }, previous),
    ).toBe(true);
    expect(
      didElementChange({ ...previous, version: 2, isDeleted: true }, previous),
    ).toBe(true);
    expect(didElementChange(previous, previous)).toBe(false);
    expect(didElementChange(previous, undefined)).toBe(true);
  });
});
