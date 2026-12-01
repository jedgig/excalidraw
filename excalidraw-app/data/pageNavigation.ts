import { atom } from "../app-jotai";

import {
  getActiveStorageServerId,
  getStorageServer,
  reportStorageServerError,
  saveServerNavigation,
} from "./serverStorage";

export type PageNode =
  | {
      id: string;
      name: string;
      type: "folder";
      children: PageNode[];
    }
  | {
      id: string;
      name: string;
      type: "page";
    };

export const DEFAULT_PAGE_ID = "excalidraw-default-page";

const STORAGE_KEY = "excalidraw-page-navigation";

const DEFAULT_TREE: PageNode[] = [
  {
    id: "excalidraw-default-folder",
    name: "Mis dibujos",
    type: "folder",
    children: [
      {
        id: "excalidraw-default-subfolder",
        name: "Proyectos",
        type: "folder",
        children: [
          {
            id: DEFAULT_PAGE_ID,
            name: "Página 1",
            type: "page",
          },
        ],
      },
    ],
  },
];

export const isPageNode = (node: unknown): node is PageNode => {
  if (!node || typeof node !== "object") {
    return false;
  }
  const item = node as Record<string, unknown>;
  if (typeof item.id !== "string" || typeof item.name !== "string") {
    return false;
  }
  if (item.type === "page") {
    return true;
  }
  return (
    item.type === "folder" &&
    Array.isArray(item.children) &&
    item.children.every(isPageNode)
  );
};

export const findFirstPageId = (nodes: PageNode[]): string | null => {
  for (const node of nodes) {
    if (node.type === "page") {
      return node.id;
    }
    const pageId = findFirstPageId(node.children);
    if (pageId) {
      return pageId;
    }
  }
  return null;
};

export const hasPageId = (tree: PageNode[], pageId: string): boolean =>
  tree.some(
    (node) =>
      (node.type === "page" && node.id === pageId) ||
      (node.type === "folder" && hasPageId(node.children, pageId)),
  );

export const hasFolderId = (tree: PageNode[], folderId: string): boolean =>
  tree.some(
    (node) =>
      node.type === "folder" &&
      (node.id === folderId || hasFolderId(node.children, folderId)),
  );

const getDefaultNavigation = () => ({
  tree: DEFAULT_TREE,
  activePageId: DEFAULT_PAGE_ID,
});

export const loadLocalPageNavigation = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as {
        tree?: unknown;
        activePageId?: unknown;
      };
      if (Array.isArray(parsed.tree) && parsed.tree.every(isPageNode)) {
        const firstPageId = findFirstPageId(parsed.tree);
        const activePageId =
          typeof parsed.activePageId === "string" &&
          hasPageId(parsed.tree, parsed.activePageId)
            ? parsed.activePageId
            : firstPageId;
        if (firstPageId && activePageId) {
          return {
            tree: parsed.tree,
            activePageId,
          };
        }
      }
    }
  } catch (error) {
    console.error("Unable to load page navigation", error);
  }
  return getDefaultNavigation();
};

const navigation =
  getActiveStorageServerId() === "local"
    ? loadLocalPageNavigation()
    : { tree: [], activePageId: "" };

export const pageTreeAtom = atom<PageNode[]>(navigation.tree);
export const activePageIdAtom = atom(navigation.activePageId);

export const savePageNavigation = (tree: PageNode[], activePageId: string) => {
  const serverId = getActiveStorageServerId();
  const server = serverId === "local" ? null : getStorageServer(serverId);
  if (serverId === "local") {
    savePageNavigationLocally(tree, activePageId);
  } else if (server) {
    saveServerNavigation(server, tree, activePageId).catch(
      reportStorageServerError,
    );
  } else {
    reportStorageServerError(
      new Error("No se encontró la configuración del servidor seleccionado."),
    );
  }
};

export const savePageNavigationLocally = (
  tree: PageNode[],
  activePageId: string,
) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tree, activePageId }));
  } catch (error) {
    console.error("Unable to save page navigation", error);
  }
};

export const createPageNode = (
  type: "folder" | "page",
  name: string,
): PageNode =>
  type === "folder"
    ? {
        id: crypto.randomUUID(),
        name,
        type,
        children: [],
      }
    : {
        id: crypto.randomUUID(),
        name,
        type,
      };

export const addPageNode = (
  tree: PageNode[],
  parentId: string | null,
  node: PageNode,
): PageNode[] => {
  if (!parentId) {
    return [...tree, node];
  }
  return tree.map((item) =>
    item.type === "folder"
      ? {
          ...item,
          children:
            item.id === parentId
              ? [...item.children, node]
              : addPageNode(item.children, parentId, node),
        }
      : item,
  );
};

export const renamePageNode = (
  tree: PageNode[],
  nodeId: string,
  name: string,
): PageNode[] =>
  tree.map((node) =>
    node.id === nodeId
      ? { ...node, name }
      : node.type === "folder"
      ? { ...node, children: renamePageNode(node.children, nodeId, name) }
      : node,
  );

export const removePageNode = (tree: PageNode[], nodeId: string): PageNode[] =>
  tree
    .filter((node) => node.id !== nodeId)
    .map((node) =>
      node.type === "folder"
        ? {
            ...node,
            children: removePageNode(node.children, nodeId),
          }
        : node,
    );

export type DropPosition = "before" | "after" | "inside";

export const findPageNode = (
  tree: PageNode[],
  nodeId: string,
): PageNode | null => {
  for (const node of tree) {
    if (node.id === nodeId) {
      return node;
    }
    if (node.type === "folder") {
      const found = findPageNode(node.children, nodeId);
      if (found) {
        return found;
      }
    }
  }
  return null;
};

export const containsPageNode = (node: PageNode, targetId: string): boolean =>
  node.id === targetId ||
  (node.type === "folder" &&
    node.children.some((child) => containsPageNode(child, targetId)));

export const canMovePageNode = (
  tree: PageNode[],
  sourceId: string,
  targetId: string,
  position: DropPosition,
): boolean => {
  if (sourceId === targetId) {
    return false;
  }
  const sourceNode = findPageNode(tree, sourceId);
  const targetNode = findPageNode(tree, targetId);
  if (!sourceNode || !targetNode) {
    return false;
  }
  if (sourceNode.type === "folder" && containsPageNode(sourceNode, targetId)) {
    return false;
  }
  if (position === "inside" && targetNode.type !== "folder") {
    return false;
  }
  return true;
};

const insertPageNodeRelative = (
  tree: PageNode[],
  targetId: string,
  nodeToInsert: PageNode,
  position: DropPosition,
): PageNode[] => {
  if (position === "inside") {
    return addPageNode(tree, targetId, nodeToInsert);
  }

  const nextTree: PageNode[] = [];
  for (const item of tree) {
    if (item.id === targetId) {
      if (position === "before") {
        nextTree.push(nodeToInsert, item);
      } else {
        nextTree.push(item, nodeToInsert);
      }
    } else if (item.type === "folder") {
      nextTree.push({
        ...item,
        children: insertPageNodeRelative(
          item.children,
          targetId,
          nodeToInsert,
          position,
        ),
      });
    } else {
      nextTree.push(item);
    }
  }
  return nextTree;
};

export const movePageNode = (
  tree: PageNode[],
  sourceId: string,
  targetId: string,
  position: DropPosition,
): PageNode[] => {
  if (!canMovePageNode(tree, sourceId, targetId, position)) {
    return tree;
  }
  const sourceNode = findPageNode(tree, sourceId);
  if (!sourceNode) {
    return tree;
  }
  const treeWithoutSource = removePageNode(tree, sourceId);
  return insertPageNodeRelative(
    treeWithoutSource,
    targetId,
    sourceNode,
    position,
  );
};

export const getPageIds = (node: PageNode): string[] =>
  node.type === "page"
    ? [node.id]
    : node.children.flatMap((child) => getPageIds(child));

export const getPageElementsStorageKey = (pageId: string) =>
  `excalidraw-page-${pageId}-elements`;

export const getPageAppStateStorageKey = (pageId: string) =>
  `excalidraw-page-${pageId}-state`;
