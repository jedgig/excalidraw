import {
  canMovePageNode,
  getPageIds,
  hasFolderId,
  hasPageId,
  movePageNode,
  removePageNode,
  renamePageNode,
} from "../data/pageNavigation";

import type { PageNode } from "../data/pageNavigation";

const tree: PageNode[] = [
  {
    id: "folder",
    name: "Folder",
    type: "folder",
    children: [
      { id: "page", name: "Page", type: "page" },
      {
        id: "subfolder",
        name: "Subfolder",
        type: "folder",
        children: [{ id: "nested-page", name: "Nested", type: "page" }],
      },
    ],
  },
  { id: "other-page", name: "Other", type: "page" },
];

describe("page navigation tree", () => {
  it("renames a nested folder or page without changing other nodes", () => {
    const renamed = renamePageNode(tree, "nested-page", "Renamed");

    expect(renamed[0].type).toBe("folder");
    if (renamed[0].type === "folder") {
      expect(renamed[0].children[1].type).toBe("folder");
      if (renamed[0].children[1].type === "folder") {
        expect(renamed[0].children[1].children[0].name).toBe("Renamed");
      }
    }
    expect(tree[0].name).toBe("Folder");
  });

  it("removes a folder and returns all descendant page ids", () => {
    const folder = tree[0];
    expect(folder.type).toBe("folder");
    if (folder.type !== "folder") {
      return;
    }

    expect(getPageIds(folder)).toEqual(["page", "nested-page"]);
    const nextTree = removePageNode(tree, folder.id);

    expect(nextTree).toEqual([
      { id: "other-page", name: "Other", type: "page" },
    ]);
    expect(hasPageId(nextTree, "nested-page")).toBe(false);
  });

  it("finds folders by their own id for folder operations", () => {
    expect(hasFolderId(tree, "folder")).toBe(true);
    expect(hasFolderId(tree, "subfolder")).toBe(true);
    expect(hasFolderId(tree, "page")).toBe(false);
  });

  it("moves pages and folders before, after, and inside other folders", () => {
    const movedBefore = movePageNode(tree, "other-page", "page", "before");
    expect(movedBefore[0].type).toBe("folder");
    if (movedBefore[0].type === "folder") {
      expect(movedBefore[0].children.map((node) => node.id)).toEqual([
        "other-page",
        "page",
        "subfolder",
      ]);
    }
    expect(movedBefore).toHaveLength(1);

    const movedInside = movePageNode(
      movedBefore,
      "other-page",
      "subfolder",
      "inside",
    );
    if (movedInside[0].type === "folder") {
      const subfolder = movedInside[0].children[1];
      expect(subfolder.type).toBe("folder");
      if (subfolder.type === "folder") {
        expect(subfolder.children.map((node) => node.id)).toEqual([
          "nested-page",
          "other-page",
        ]);
      }
    }

    const movedToRoot = movePageNode(
      movedInside,
      "nested-page",
      "folder",
      "after",
    );
    expect(movedToRoot.map((node) => node.id)).toEqual([
      "folder",
      "nested-page",
    ]);
  });

  it("prevents dropping a folder into itself or its descendants, or inside a page", () => {
    expect(canMovePageNode(tree, "folder", "folder", "inside")).toBe(false);
    expect(canMovePageNode(tree, "folder", "subfolder", "inside")).toBe(false);
    expect(canMovePageNode(tree, "folder", "nested-page", "before")).toBe(
      false,
    );
    expect(canMovePageNode(tree, "other-page", "page", "inside")).toBe(false);
    expect(movePageNode(tree, "folder", "nested-page", "after")).toEqual(tree);
  });
});
