import {
  DefaultSidebar,
  Sidebar,
  useExcalidrawAPI,
  zoomToFitBounds,
} from "@excalidraw/excalidraw";
import { loadFromBlob } from "@excalidraw/excalidraw/data/blob";
import { serializeAsJSON } from "@excalidraw/excalidraw/data/json";
import { Dialog } from "@excalidraw/excalidraw/components/Dialog";
import DialogActionButton from "@excalidraw/excalidraw/components/DialogActionButton";
import { LoadIcon, PlusIcon } from "@excalidraw/excalidraw/components/icons";
import {
  getCommonBounds,
  getNonDeletedElements,
  isInitializedImageElement,
} from "@excalidraw/element";
import { useCallback, useEffect, useRef, useState } from "react";

import type { BinaryFiles } from "@excalidraw/excalidraw/types";

import { appJotaiStore, useAtom } from "../app-jotai";
import {
  activePageIdAtom,
  addPageNode,
  canMovePageNode,
  createPageNode,
  findFirstPageId,
  getPageIds,
  hasFolderId,
  hasPageId,
  isPageNode,
  loadLocalPageNavigation,
  movePageNode,
  pageTreeAtom,
  removePageNode,
  renamePageNode,
  savePageNavigation,
} from "../data/pageNavigation";
import {
  importFromLocalStorage,
  removePageDataFromLocalStorage,
  savePageDataToLocalStorage,
} from "../data/localStorage";
import { LocalData } from "../data/LocalData";
import { createZip } from "../data/zip";
import {
  fetchServerWorkspace,
  getActiveStorageServerId,
  getStorageServer,
  getStorageServers,
  saveServerPageImmediately,
  saveServerWorkspace,
  saveStorageServer,
  setActiveStorageServerId,
} from "../data/serverStorage";

import "./AppSidebar.scss";

import type {
  CSSProperties,
  ChangeEvent,
  DragEvent,
  FormEvent,
  HTMLAttributes,
  MouseEvent,
} from "react";
import type { DropPosition, PageNode } from "../data/pageNavigation";
import type {
  ServerPage,
  ServerWorkspace,
  StorageServer,
} from "../data/serverStorage";

type OwnerWindow = Window & typeof globalThis;

const PageIcon = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M6 3.75h8l4 4v12.5H6z" />
    <path d="M14 3.75v4h4M9 12h6M9 15.5h6" />
  </svg>
);

const ImportIcon = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 15V3.75m0 0-4 4m4-4 4 4M5 16.25v3.5h14v-3.5" />
  </svg>
);

const MoreIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
    <circle cx="5" cy="12" r="1.5" />
    <circle cx="12" cy="12" r="1.5" />
    <circle cx="19" cy="12" r="1.5" />
  </svg>
);

const EditIcon = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m15 5 4 4M4 20l4.25-.8L19 8.45 15.55 5 4.8 15.75 4 20Z" />
  </svg>
);

const AddFolderIcon = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3.75 7.25h6l2 2h8.5v10h-16.5z" />
    <path d="M12 12.5v5m-2.5-2.5h5" />
  </svg>
);

const AddPageIcon = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M6 3.75h8l4 4v12.5H6z" />
    <path d="M14 3.75v4h4m-6 4v5m-2.5-2.5h5" />
  </svg>
);

const ChevronIcon = ({ open }: { open: boolean }) => (
  <svg
    aria-hidden="true"
    className="app-sidebar-folder-chevron"
    data-open={open}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m9 6 6 6-6 6" />
  </svg>
);

type RowDragProps = Pick<
  HTMLAttributes<HTMLDivElement>,
  | "draggable"
  | "onDragStart"
  | "onDragOver"
  | "onDragLeave"
  | "onDrop"
  | "onDragEnd"
> & {
  "data-dragging"?: true;
  "data-drop-position"?: DropPosition;
};

type FolderItemProps = {
  node: PageNode;
  depth: number;
  activePageId: string;
  onAdd: (type: "folder" | "page", parentId: string | null) => void;
  onSelectPage: (pageId: string) => void;
  onRename: (node: PageNode) => void;
  onDelete: (node: PageNode) => void;
  onDownload: (node: PageNode, ownerWindow: OwnerWindow | null) => void;
  onImport: (parentId: string, files: File[]) => void;
  getRowDragProps: (node: PageNode, onDropInside?: () => void) => RowDragProps;
};

type SidebarModal =
  | {
      type: "name";
      action: "create";
      itemType: "folder" | "page";
      parentId: string | null;
      value: string;
    }
  | {
      type: "name";
      action: "rename";
      node: PageNode;
      value: string;
    }
  | { type: "delete"; node: PageNode }
  | {
      type: "server";
      id?: string;
      activateAfterSave?: boolean;
      name: string;
      url: string;
      password: string;
    }
  | { type: "error"; message: string }
  | null;

type ItemMenuProps = Pick<
  FolderItemProps,
  "node" | "onRename" | "onDelete" | "onDownload"
> & {
  onAdd?: FolderItemProps["onAdd"];
  onImportClick?: () => void;
};

const runItemAction = (
  event: MouseEvent<HTMLButtonElement>,
  action: (event: MouseEvent<HTMLButtonElement>) => void,
) => {
  event.preventDefault();
  event.stopPropagation();
  action(event);
};

const ItemMenu = ({
  node,
  onAdd,
  onImportClick,
  onRename,
  onDelete,
  onDownload,
}: ItemMenuProps) => {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const runAction = (
    event: MouseEvent<HTMLButtonElement>,
    action: ItemMenuProps["onRename"],
  ) => {
    menuRef.current?.removeAttribute("open");
    runItemAction(event, () => action(node));
  };
  const runCustomAction = (
    event: MouseEvent<HTMLButtonElement>,
    action: () => void,
  ) => {
    menuRef.current?.removeAttribute("open");
    runItemAction(event, action);
  };
  const runDownload = (event: MouseEvent<HTMLButtonElement>) => {
    menuRef.current?.removeAttribute("open");
    runItemAction(event, (currentEvent) =>
      onDownload(
        node,
        currentEvent.currentTarget.ownerDocument
          .defaultView as OwnerWindow | null,
      ),
    );
  };

  return (
    <details className="app-sidebar-item-menu" ref={menuRef}>
      <summary aria-label={`Opciones de ${node.name}`} title="Más opciones">
        <MoreIcon />
      </summary>
      <div className="app-sidebar-item-menu-content">
        {node.type === "folder" && onAdd && (
          <>
            <button
              type="button"
              onClick={(event) =>
                runCustomAction(event, () => onAdd("page", node.id))
              }
            >
              Crear archivo
            </button>
            <button
              type="button"
              onClick={(event) =>
                runCustomAction(event, () => onAdd("folder", node.id))
              }
            >
              Crear carpeta
            </button>
            {onImportClick && (
              <button
                type="button"
                onClick={(event) => runCustomAction(event, onImportClick)}
              >
                Importar archivos
              </button>
            )}
          </>
        )}
        <button type="button" onClick={(event) => runAction(event, onRename)}>
          Renombrar
        </button>
        <button type="button" onClick={runDownload}>
          Descargar {node.type === "folder" ? "ZIP" : "archivo"}
        </button>
        <button
          type="button"
          className="app-sidebar-item-menu-delete"
          onClick={(event) => runAction(event, onDelete)}
        >
          Borrar
        </button>
      </div>
    </details>
  );
};

const FolderBranch = ({
  node,
  depth,
  activePageId,
  onAdd,
  onSelectPage,
  onRename,
  onDelete,
  onDownload,
  onImport,
  getRowDragProps,
}: Omit<FolderItemProps, "node"> & {
  node: Extract<PageNode, { type: "folder" }>;
}) => {
  const [isOpen, setIsOpen] = useState(true);
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleImportChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const files = Array.from(input.files || []);
    input.value = "";
    if (files.length) {
      setIsOpen(true);
      onImport(node.id, files);
    }
  };

  const handleAdd = (type: "folder" | "page", parentId: string | null) => {
    setIsOpen(true);
    onAdd(type, parentId);
  };

  return (
    <div className="app-sidebar-folder">
      <div
        className="app-sidebar-folder-row"
        style={{ "--page-depth": depth } as CSSProperties}
        {...getRowDragProps(node, () => setIsOpen(true))}
      >
        <button
          type="button"
          className="app-sidebar-folder-toggle"
          aria-expanded={isOpen}
          title={node.name}
          onClick={() => setIsOpen((open) => !open)}
        >
          <ChevronIcon open={isOpen} />
          {LoadIcon}
          <span>{node.name}</span>
        </button>
        <div className="app-sidebar-folder-actions">
          <button
            type="button"
            title="Crear carpeta"
            aria-label={`Añadir carpeta dentro de ${node.name}`}
            onClick={() => handleAdd("folder", node.id)}
          >
            <AddFolderIcon />
          </button>
          <button
            type="button"
            title="Crear archivo"
            aria-label={`Añadir página dentro de ${node.name}`}
            onClick={() => handleAdd("page", node.id)}
          >
            <AddPageIcon />
          </button>
          <button
            type="button"
            title="Importar archivos"
            aria-label={`Importar archivos a ${node.name}`}
            onClick={() => importInputRef.current?.click()}
          >
            <ImportIcon />
          </button>
          <input
            ref={importInputRef}
            className="app-sidebar-import-input"
            type="file"
            accept=".excalidraw,.json"
            multiple
            onChange={handleImportChange}
          />
        </div>
        <ItemMenu
          node={node}
          onAdd={handleAdd}
          onImportClick={() => importInputRef.current?.click()}
          onRename={onRename}
          onDelete={onDelete}
          onDownload={onDownload}
        />
      </div>
      {isOpen && (
        <div className="app-sidebar-folder-contents">
          {node.children.map((child) => (
            <FolderItem
              key={child.id}
              node={child}
              depth={depth + 1}
              activePageId={activePageId}
              onAdd={onAdd}
              onSelectPage={onSelectPage}
              onRename={onRename}
              onDelete={onDelete}
              onDownload={onDownload}
              onImport={onImport}
              getRowDragProps={getRowDragProps}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const FolderItem = ({
  node,
  depth,
  activePageId,
  onAdd,
  onSelectPage,
  onRename,
  onDelete,
  onDownload,
  onImport,
  getRowDragProps,
}: FolderItemProps) => {
  if (node.type === "page") {
    return (
      <div
        className="app-sidebar-page-row"
        style={{ "--page-depth": depth } as CSSProperties}
        {...getRowDragProps(node)}
      >
        <button
          type="button"
          className="app-sidebar-page"
          data-active={node.id === activePageId}
          title={node.name}
          onClick={() => onSelectPage(node.id)}
        >
          <PageIcon />
          <span>{node.name}</span>
        </button>
        <ItemMenu
          node={node}
          onRename={onRename}
          onDelete={onDelete}
          onDownload={onDownload}
        />
      </div>
    );
  }

  return (
    <FolderBranch
      node={node}
      depth={depth}
      activePageId={activePageId}
      onAdd={onAdd}
      onSelectPage={onSelectPage}
      onRename={onRename}
      onDelete={onDelete}
      onDownload={onDownload}
      onImport={onImport}
      getRowDragProps={getRowDragProps}
    />
  );
};

const getSafeFileName = (name: string) => {
  const fileName = name
    .replace(/[<>:"/\\|?*]/g, "_")
    .split("")
    .map((character) => (character.charCodeAt(0) < 32 ? "_" : character))
    .join("")
    .trim();
  return fileName && fileName !== "." && fileName !== ".."
    ? fileName
    : "archivo";
};

const collectPages = (
  node: PageNode,
  parentPath = "",
): Array<{ node: Extract<PageNode, { type: "page" }>; path: string }> => {
  if (node.type === "page") {
    return [
      {
        node,
        path: `${parentPath}${getSafeFileName(node.name)}.excalidraw`,
      },
    ];
  }

  return node.children.flatMap((child) =>
    collectPages(child, `${parentPath}${getSafeFileName(node.name)}/`),
  );
};

const getSerializedPage = async (
  pageId: string,
  activePageId: string,
  excalidrawAPI: ReturnType<typeof useExcalidrawAPI>,
  serverPage?: ServerPage,
) => {
  if (pageId === activePageId && excalidrawAPI) {
    return serializeAsJSON(
      excalidrawAPI.getSceneElements(),
      excalidrawAPI.getAppState(),
      excalidrawAPI.getFiles(),
      "local",
    );
  }

  if (serverPage) {
    const files: BinaryFiles = {};
    for (const file of serverPage.files || []) {
      files[file.id] = file;
    }
    return serializeAsJSON(
      serverPage.elements,
      serverPage.appState || {},
      files,
      "local",
    );
  }

  const { elements, appState } = importFromLocalStorage(pageId);
  const fileIds = Array.from(
    new Set(
      elements
        .filter(isInitializedImageElement)
        .map((element) => element.fileId),
    ),
  );
  const { loadedFiles, erroredFiles } = await LocalData.fileStorage.getFiles(
    fileIds,
  );
  if (erroredFiles.size) {
    throw new Error(
      `No se pudieron leer ${erroredFiles.size} imágenes de este archivo.`,
    );
  }

  const files: BinaryFiles = {};
  for (const file of loadedFiles) {
    files[file.id] = file;
  }
  return serializeAsJSON(elements, appState || {}, files, "local");
};

export const AppSidebar = ({
  onPageSelect,
}: {
  onPageSelect: (pageId: string, forceReload?: boolean) => void;
}) => {
  const excalidrawAPI = useExcalidrawAPI();
  const [pageTree, setPageTree] = useAtom(pageTreeAtom, {
    store: appJotaiStore,
  });
  const [activePageId] = useAtom(activePageIdAtom, {
    store: appJotaiStore,
  });
  const [modal, setModal] = useState<SidebarModal>(null);
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [storageServerId, setStorageServerId] = useState(
    getActiveStorageServerId,
  );
  const [storageServers, setStorageServers] = useState(getStorageServers);
  const [isSwitchingServer, setIsSwitchingServer] = useState(false);
  const draggedNodeIdRef = useRef<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    nodeId: string;
    position: DropPosition;
  } | null>(null);
  const [isServerMenuOpen, setIsServerMenuOpen] = useState(false);

  useEffect(() => {
    const handleStorageError = (event: Event) => {
      setModal({
        type: "error",
        message:
          (event as CustomEvent<string>).detail ||
          "No se pudo sincronizar con el servidor.",
      });
    };
    window.addEventListener("excalidraw-storage-error", handleStorageError);
    return () =>
      window.removeEventListener(
        "excalidraw-storage-error",
        handleStorageError,
      );
  }, []);

  const applyWorkspace = useCallback(
    (workspace: ServerWorkspace) => {
      if (
        !Array.isArray(workspace.tree) ||
        !workspace.tree.every(isPageNode) ||
        !workspace.pages ||
        typeof workspace.pages !== "object"
      ) {
        throw new Error("El servidor devolvió datos de páginas no válidos.");
      }
      const activeId = hasPageId(workspace.tree, workspace.activePageId)
        ? workspace.activePageId
        : findFirstPageId(workspace.tree);
      if (!activeId) {
        throw new Error("El servidor no contiene ninguna página.");
      }
      appJotaiStore.set(pageTreeAtom, workspace.tree);
      appJotaiStore.set(activePageIdAtom, activeId);
      setPageTree(workspace.tree);
      onPageSelect(activeId, true);
    },
    [onPageSelect, setPageTree],
  );

  const activateStorageServer = async (
    serverId: string,
    forceReload = false,
  ) => {
    if (serverId === storageServerId && !forceReload) {
      return;
    }
    const previousServerId = storageServerId;
    setIsSwitchingServer(true);
    try {
      if (serverId === "local") {
        const navigation = loadLocalPageNavigation();
        setActiveStorageServerId("local");
        setStorageServerId("local");
        appJotaiStore.set(pageTreeAtom, navigation.tree);
        appJotaiStore.set(activePageIdAtom, navigation.activePageId);
        setPageTree(navigation.tree);
        onPageSelect(navigation.activePageId, true);
        setIsServerMenuOpen(false);
        return;
      }

      const server = getStorageServer(serverId);
      if (!server) {
        throw new Error("No se encontró la configuración del servidor.");
      }
      if (!server.password) {
        setModal({
          type: "server",
          id: server.id,
          activateAfterSave: true,
          name: server.name,
          url: server.url,
          password: "",
        });
        return;
      }

      const remoteWorkspace = await fetchServerWorkspace(server);
      let workspace: ServerWorkspace;
      if (
        !Array.isArray(remoteWorkspace.tree) ||
        remoteWorkspace.tree.length === 0
      ) {
        const page = createPageNode("page", "Página 1");
        workspace = { tree: [page], activePageId: page.id, pages: {} };
        await saveServerWorkspace(server, workspace);
      } else {
        workspace = remoteWorkspace as ServerWorkspace;
      }

      setActiveStorageServerId(serverId);
      setStorageServerId(serverId);
      applyWorkspace(workspace);
      setIsServerMenuOpen(false);
    } catch (error) {
      setActiveStorageServerId(previousServerId);
      setStorageServerId(previousServerId);
      console.error("Unable to switch storage server", error);
      setModal({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo cambiar de servidor.",
      });
    } finally {
      setIsSwitchingServer(false);
    }
  };

  const saveNewServer = async () => {
    if (modal?.type !== "server") {
      return;
    }
    const shouldActivate =
      !modal.id || modal.id === storageServerId || modal.activateAfterSave;
    try {
      const url = new URL(modal.url.trim());
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error("La dirección debe usar HTTP o HTTPS.");
      }
      const server: StorageServer = {
        id: modal.id || crypto.randomUUID(),
        name: modal.name.trim(),
        url: url.toString().replace(/\/$/, ""),
        password: modal.password,
      };
      if (!server.name || !server.password) {
        throw new Error("Indica un nombre y una contraseña.");
      }
      saveStorageServer(server);
      setStorageServers(getStorageServers());
      setModal(null);
      if (shouldActivate) {
        await activateStorageServer(server.id, true);
      }
    } catch (error) {
      setModal({
        type: "error",
        message: error instanceof Error ? error.message : "Servidor no válido.",
      });
    }
  };

  const clearDragState = () => {
    draggedNodeIdRef.current = null;
    setDraggedNodeId(null);
    setDropTarget(null);
  };

  const getDropPosition = (
    event: DragEvent<HTMLDivElement>,
    node: PageNode,
  ): DropPosition => {
    const rect = event.currentTarget.getBoundingClientRect();
    const offsetY = event.clientY - rect.top;
    if (node.type === "folder") {
      if (offsetY < rect.height * 0.25) {
        return "before";
      }
      if (offsetY > rect.height * 0.75) {
        return "after";
      }
      return "inside";
    }
    return offsetY < rect.height / 2 ? "before" : "after";
  };

  const getRowDragProps = (
    node: PageNode,
    onDropInside?: () => void,
  ): RowDragProps => ({
    draggable: true,
    "data-dragging": draggedNodeId === node.id || undefined,
    "data-drop-position":
      dropTarget?.nodeId === node.id ? dropTarget.position : undefined,
    onDragStart: (event) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(".app-sidebar-item-menu") ||
        target?.closest("input")
      ) {
        event.preventDefault();
        return;
      }
      event.stopPropagation();
      draggedNodeIdRef.current = node.id;
      setDraggedNodeId(node.id);
      if (event.dataTransfer) {
        try {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", node.id);
        } catch {
          // Ignore read-only DataTransfer in synthetic environments
        }
      }
    },
    onDragOver: (event) => {
      const sourceId = draggedNodeIdRef.current;
      if (!sourceId) {
        return;
      }
      const position = getDropPosition(event, node);
      if (!canMovePageNode(pageTree, sourceId, node.id, position)) {
        if (dropTarget?.nodeId === node.id) {
          setDropTarget(null);
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) {
        try {
          event.dataTransfer.dropEffect = "move";
        } catch {
          // Ignore read-only DataTransfer in synthetic environments
        }
      }
      if (dropTarget?.nodeId !== node.id || dropTarget.position !== position) {
        setDropTarget({ nodeId: node.id, position });
      }
    },
    onDragLeave: (event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        setDropTarget((current) =>
          current?.nodeId === node.id ? null : current,
        );
      }
    },
    onDrop: (event) => {
      const sourceId =
        draggedNodeIdRef.current || event.dataTransfer?.getData("text/plain");
      const position = getDropPosition(event, node);
      if (
        !sourceId ||
        !canMovePageNode(pageTree, sourceId, node.id, position)
      ) {
        clearDragState();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const nextTree = movePageNode(pageTree, sourceId, node.id, position);
      if (nextTree !== pageTree) {
        setPageTree(nextTree);
        savePageNavigation(nextTree, activePageId);
      }
      if (position === "inside") {
        onDropInside?.();
      }
      clearDragState();
    },
    onDragEnd: clearDragState,
  });

  const addItem = (
    type: "folder" | "page",
    parentId: string | null,
    name: string,
  ) => {
    if (!name) {
      return;
    }
    const node = createPageNode(type, name);
    const nextTree = addPageNode(pageTree, parentId, node);
    setPageTree(nextTree);
    const nextActivePageId = type === "page" ? node.id : activePageId;
    if (type === "page") {
      onPageSelect(nextActivePageId);
    }
    savePageNavigation(nextTree, nextActivePageId);
  };

  const selectPage = (pageId: string) => {
    onPageSelect(pageId);
    savePageNavigation(pageTree, pageId);
  };

  const requestCreateItem = (
    itemType: "folder" | "page",
    parentId: string | null,
  ) => {
    setModal({ type: "name", action: "create", itemType, parentId, value: "" });
  };

  const requestRenameItem = (node: PageNode) => {
    setModal({ type: "name", action: "rename", node, value: node.name });
  };

  const saveName = () => {
    if (modal?.type !== "name") {
      return;
    }
    const name = modal.value.trim();
    if (!name) {
      return;
    }
    if (modal.action === "create") {
      addItem(modal.itemType, modal.parentId, name);
    } else {
      const nextTree = renamePageNode(pageTree, modal.node.id, name);
      setPageTree(nextTree);
      savePageNavigation(nextTree, activePageId);
    }
    setModal(null);
  };

  const deleteItem = (node: PageNode) => {
    setModal(null);
    const storageServerId = getActiveStorageServerId();
    const isLocalStorage = storageServerId === "local";
    if (isLocalStorage) {
      LocalData.flushSave();
    }
    const nextTree = removePageNode(pageTree, node.id);
    const treeWithPage =
      findFirstPageId(nextTree) === null
        ? [createPageNode("page", "Página 1")]
        : nextTree;
    if (isLocalStorage) {
      try {
        for (const pageId of getPageIds(node)) {
          removePageDataFromLocalStorage(pageId);
        }
      } catch (error) {
        console.error(`Unable to delete ${node.type} ${node.name}`, error);
        setModal({
          type: "error",
          message:
            error instanceof Error
              ? error.message
              : "No se pudo borrar el archivo o la carpeta.",
        });
        return;
      }
    }

    const nextActivePageId = hasPageId(treeWithPage, activePageId)
      ? activePageId
      : findFirstPageId(treeWithPage)!;
    setPageTree(treeWithPage);
    if (nextActivePageId !== activePageId) {
      onPageSelect(nextActivePageId);
    }
    savePageNavigation(treeWithPage, nextActivePageId);
  };

  const requestDeleteItem = (node: PageNode) => {
    setModal({ type: "delete", node });
  };

  const downloadItem = async (
    node: PageNode,
    ownerWindow: OwnerWindow | null,
  ) => {
    if (!ownerWindow) {
      return;
    }

    try {
      const storageServerId = getActiveStorageServerId();
      const server =
        storageServerId === "local" ? null : getStorageServer(storageServerId);
      if (storageServerId !== "local" && !server) {
        throw new Error(
          "No se encontró la configuración del servidor seleccionado.",
        );
      }
      if (!server) {
        LocalData.flushSave();
      }
      const remoteWorkspace = server
        ? await fetchServerWorkspace(server)
        : null;
      const pages =
        node.type === "page"
          ? [{ node, path: `${getSafeFileName(node.name)}.excalidraw` }]
          : node.children.flatMap((child) => collectPages(child));
      const serializedPages = await Promise.all(
        pages.map(async ({ node: page, path }) => ({
          path,
          contents: await getSerializedPage(
            page.id,
            activePageId,
            excalidrawAPI,
            remoteWorkspace?.pages?.[page.id] ||
              (server
                ? { elements: [], appState: null, files: [] }
                : undefined),
          ),
        })),
      );

      const isPage = node.type === "page";
      const usedPaths = new Set<string>();
      const zipFiles = serializedPages.map(({ path, contents }) => {
        let uniquePath = path;
        let index = 2;
        while (usedPaths.has(uniquePath)) {
          const extensionIndex = path.lastIndexOf(".");
          uniquePath = `${path.slice(
            0,
            extensionIndex,
          )} (${index++})${path.slice(extensionIndex)}`;
        }
        usedPaths.add(uniquePath);
        return { name: uniquePath, contents };
      });
      const blob = isPage
        ? new ownerWindow.Blob([serializedPages[0]?.contents || ""], {
            type: "application/json",
          })
        : new ownerWindow.Blob([createZip(zipFiles)], {
            type: "application/zip",
          });
      const link = ownerWindow.document.createElement("a");
      const url = ownerWindow.URL.createObjectURL(blob);
      link.href = url;
      link.download = isPage
        ? `${getSafeFileName(node.name)}.excalidraw`
        : `${getSafeFileName(node.name)}.zip`;
      link.click();
      ownerWindow.setTimeout(() => ownerWindow.URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error(`Unable to download ${node.type} ${node.name}`, error);
      setModal({
        type: "error",
        message:
          error instanceof Error
            ? `No se pudo descargar: ${error.message}`
            : "No se pudo descargar el archivo.",
      });
    }
  };

  const importFiles = async (parentId: string, files: File[]) => {
    try {
      const imported = await Promise.all(
        files.map(async (file) => ({
          name:
            file.name.replace(/\.(excalidraw|json)$/i, "").trim() ||
            "Archivo importado",
          data: await loadFromBlob(file, null, null),
        })),
      );
      const importedPages = imported.map(({ name, data }) => {
        const elements = getNonDeletedElements(data.elements);
        if (excalidrawAPI && elements.length) {
          const currentAppState = excalidrawAPI.getAppState();
          const fittedAppState = zoomToFitBounds({
            bounds: getCommonBounds(elements),
            appState: {
              ...currentAppState,
              ...data.appState,
              width: currentAppState.width,
              height: currentAppState.height,
              offsetLeft: currentAppState.offsetLeft,
              offsetTop: currentAppState.offsetTop,
            },
            fit: "scale-down",
            canvasOffsets: excalidrawAPI.getViewportOffsets(),
          }).appState;
          data = {
            ...data,
            appState: {
              ...data.appState,
              scrollX: fittedAppState.scrollX,
              scrollY: fittedAppState.scrollY,
              zoom: fittedAppState.zoom,
            },
          };
        }
        return {
          node: createPageNode("page", name),
          data,
        };
      });

      const storageServerId = getActiveStorageServerId();
      const server =
        storageServerId === "local" ? null : getStorageServer(storageServerId);
      if (storageServerId !== "local" && !server) {
        throw new Error(
          "No se encontró la configuración del servidor seleccionado.",
        );
      }

      try {
        for (const { node, data } of importedPages) {
          if (server) {
            await saveServerPageImmediately(server, node.id, {
              elements: data.elements,
              appState: data.appState,
              files: Object.values(data.files),
            });
          } else {
            savePageDataToLocalStorage(node.id, data.elements, data.appState);
            const { erroredFiles } = await LocalData.fileStorage.saveFiles({
              elements: data.elements,
              files: data.files,
            });
            if (erroredFiles.size) {
              throw new Error(
                `No se pudieron guardar ${erroredFiles.size} imágenes importadas.`,
              );
            }
          }
        }
      } catch (error) {
        if (!server) {
          for (const { node } of importedPages) {
            removePageDataFromLocalStorage(node.id);
          }
        }
        throw error;
      }

      const currentTree = appJotaiStore.get(pageTreeAtom);
      if (!hasFolderId(currentTree, parentId)) {
        throw new Error("La carpeta ya no existe.");
      }
      const nextTree = importedPages.reduce(
        (tree, { node }) => addPageNode(tree, parentId, node),
        currentTree,
      );
      const nextActivePageId = importedPages[0].node.id;
      setPageTree(nextTree);
      onPageSelect(nextActivePageId);
      savePageNavigation(nextTree, nextActivePageId);
    } catch (error) {
      console.error("Unable to import files into folder", error);
      setModal({
        type: "error",
        message:
          error instanceof Error
            ? `No se pudieron importar los archivos: ${error.message}`
            : "No se pudieron importar los archivos.",
      });
    }
  };

  const handleNameSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    saveName();
  };

  const selectedServerName =
    storageServerId === "local"
      ? "Local"
      : storageServers.find((server) => server.id === storageServerId)?.name ||
        "Servidor";

  return (
    <>
      <DefaultSidebar>
        <DefaultSidebar.TabTriggers>
          <Sidebar.TabTrigger tab="pages" aria-label="Páginas">
            {LoadIcon}
          </Sidebar.TabTrigger>
        </DefaultSidebar.TabTriggers>
        <Sidebar.Tab tab="pages" className="app-sidebar-pages">
          <header className="app-sidebar-pages-header">
            <div className="app-sidebar-server-picker">
              <button
                type="button"
                className="app-sidebar-server-trigger"
                aria-label={`Servidor: ${selectedServerName}`}
                aria-expanded={isServerMenuOpen}
                onClick={() => setIsServerMenuOpen((isOpen) => !isOpen)}
              >
                <span>{selectedServerName}</span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <path d="m4 6 4 4 4-4" />
                </svg>
              </button>
              {isServerMenuOpen && (
                <div className="app-sidebar-server-menu">
                  <button
                    type="button"
                    className="app-sidebar-server-option"
                    data-active={storageServerId === "local"}
                    disabled={isSwitchingServer}
                    onClick={() => void activateStorageServer("local")}
                  >
                    Local
                  </button>
                  {storageServers.map((server) => (
                    <div
                      className="app-sidebar-server-option-row"
                      key={server.id}
                    >
                      <button
                        type="button"
                        className="app-sidebar-server-option"
                        data-active={storageServerId === server.id}
                        disabled={isSwitchingServer}
                        onClick={() => void activateStorageServer(server.id)}
                      >
                        <span>{server.name}</span>
                        <small>{server.url}</small>
                      </button>
                      <button
                        type="button"
                        className="app-sidebar-server-edit"
                        aria-label={`Editar ${server.name}`}
                        title={`Editar ${server.name}`}
                        onClick={() => {
                          setIsServerMenuOpen(false);
                          setModal({ type: "server", ...server });
                        }}
                      >
                        <EditIcon />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="app-sidebar-server-add"
                    onClick={() => {
                      setIsServerMenuOpen(false);
                      setModal({
                        type: "server",
                        name: "",
                        url: "http://127.0.0.1:8787",
                        password: "",
                      });
                    }}
                  >
                    <span aria-hidden="true">+</span>
                    Añadir servidor
                  </button>
                </div>
              )}
            </div>
            <div>
              <button
                type="button"
                aria-label="Crear carpeta"
                onClick={() => requestCreateItem("folder", null)}
              >
                {LoadIcon}
                {PlusIcon}
              </button>
              <button
                type="button"
                aria-label="Crear página"
                onClick={() => requestCreateItem("page", null)}
              >
                <PageIcon />
                {PlusIcon}
              </button>
            </div>
          </header>
          <div className="app-sidebar-pages-tree">
            {pageTree.map((node) => (
              <FolderItem
                key={node.id}
                node={node}
                depth={0}
                activePageId={activePageId}
                onAdd={requestCreateItem}
                onSelectPage={selectPage}
                onRename={requestRenameItem}
                onDelete={requestDeleteItem}
                onDownload={downloadItem}
                onImport={importFiles}
                getRowDragProps={getRowDragProps}
              />
            ))}
          </div>
          <footer className="app-sidebar-attribution">
            <span>
              Made with ❤️ by{" "}
              <a href="https://www.jedgig.com" target="_blank" rel="noreferrer">
                Jedg
              </a>
            </span>
          </footer>
        </Sidebar.Tab>
      </DefaultSidebar>
      {modal?.type === "name" && (
        <Dialog
          size="small"
          title={
            modal.action === "create"
              ? `Crear ${modal.itemType === "folder" ? "carpeta" : "archivo"}`
              : `Renombrar ${
                  modal.node.type === "folder" ? "carpeta" : "archivo"
                }`
          }
          onCloseRequest={() => setModal(null)}
        >
          <form className="app-sidebar-modal" onSubmit={handleNameSubmit}>
            <label htmlFor="app-sidebar-item-name">Nombre</label>
            <input
              id="app-sidebar-item-name"
              autoFocus
              value={modal.value}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setModal((current) =>
                  current?.type === "name" ? { ...current, value } : current,
                );
              }}
            />
            <div className="app-sidebar-modal-actions">
              <DialogActionButton
                label="Cancelar"
                onClick={() => setModal(null)}
              />
              <DialogActionButton
                label={modal.action === "create" ? "Crear" : "Guardar"}
                actionType="primary"
                type="submit"
                disabled={!modal.value.trim()}
              />
            </div>
          </form>
        </Dialog>
      )}
      {modal?.type === "server" && (
        <Dialog
          size="small"
          title={modal.id ? "Editar servidor" : "Añadir servidor"}
          onCloseRequest={() => setModal(null)}
        >
          <form
            className="app-sidebar-modal"
            onSubmit={(event) => {
              event.preventDefault();
              void saveNewServer();
            }}
          >
            <label htmlFor="app-sidebar-server-name">Nombre</label>
            <input
              id="app-sidebar-server-name"
              autoFocus
              required
              value={modal.name}
              onChange={(event) => {
                const name = event.currentTarget.value;
                setModal((current) =>
                  current?.type === "server" ? { ...current, name } : current,
                );
              }}
            />
            <label htmlFor="app-sidebar-server-url">
              Dirección del servidor
            </label>
            <input
              id="app-sidebar-server-url"
              type="url"
              required
              value={modal.url}
              onChange={(event) => {
                const url = event.currentTarget.value;
                setModal((current) =>
                  current?.type === "server" ? { ...current, url } : current,
                );
              }}
            />
            <label htmlFor="app-sidebar-server-password">
              Contraseña común
            </label>
            <input
              id="app-sidebar-server-password"
              type="password"
              required
              value={modal.password}
              onChange={(event) => {
                const password = event.currentTarget.value;
                setModal((current) =>
                  current?.type === "server"
                    ? { ...current, password }
                    : current,
                );
              }}
            />
            <div className="app-sidebar-modal-actions">
              <DialogActionButton
                label="Cancelar"
                onClick={() => setModal(null)}
              />
              <DialogActionButton
                label={modal.id ? "Guardar" : "Añadir"}
                actionType="primary"
                type="submit"
              />
            </div>
          </form>
        </Dialog>
      )}
      {modal?.type === "delete" && (
        <Dialog
          size="small"
          title={`Borrar ${
            modal.node.type === "folder" ? "carpeta" : "archivo"
          }`}
          onCloseRequest={() => setModal(null)}
        >
          <p className="app-sidebar-modal-description">
            {modal.node.type === "folder"
              ? `Se borrará «${modal.node.name}» y todo su contenido. Esta acción no se puede deshacer.`
              : `¿Quieres borrar «${modal.node.name}»? Esta acción no se puede deshacer.`}
          </p>
          <div className="app-sidebar-modal-actions">
            <DialogActionButton
              label="Cancelar"
              onClick={() => setModal(null)}
            />
            <DialogActionButton
              label="Borrar"
              actionType="danger"
              onClick={() => deleteItem(modal.node)}
            />
          </div>
        </Dialog>
      )}
      {modal?.type === "error" && (
        <Dialog
          size="small"
          title="No se pudo completar la acción"
          onCloseRequest={() => setModal(null)}
        >
          <p className="app-sidebar-modal-description">{modal.message}</p>
          <div className="app-sidebar-modal-actions">
            <DialogActionButton
              label="Cerrar"
              actionType="primary"
              onClick={() => setModal(null)}
            />
          </div>
        </Dialog>
      )}
    </>
  );
};
