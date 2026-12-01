import type { ExcalidrawElement } from "@excalidraw/element/types";
import type { AppState, BinaryFileData } from "@excalidraw/excalidraw/types";

import type { PageNode } from "./pageNavigation";

export type StorageServer = {
  id: string;
  name: string;
  url: string;
  password: string;
};

export type ServerPage = {
  elements: ExcalidrawElement[];
  appState: Partial<AppState> | null;
  files: BinaryFileData[];
};

export type ServerWorkspace = {
  tree: PageNode[];
  activePageId: string;
  pages: Record<string, ServerPage>;
};

const SERVERS_KEY = "excalidraw-storage-servers";
const ACTIVE_SERVER_KEY = "excalidraw-active-storage-server";

export const getStorageServers = (): StorageServer[] => {
  try {
    const saved = localStorage.getItem(SERVERS_KEY);
    if (saved) {
      const servers = JSON.parse(saved) as StorageServer[];
      if (Array.isArray(servers)) {
        return servers.filter(
          (server) =>
            server &&
            server.id !== "excalidraw" &&
            typeof server.id === "string" &&
            typeof server.name === "string" &&
            typeof server.url === "string" &&
            typeof server.password === "string",
        );
      }
    }
  } catch (error) {
    console.error("Unable to load storage server settings", error);
  }
  return [];
};

export const saveStorageServer = (server: StorageServer) => {
  const servers = getStorageServers().filter(({ id }) => id !== server.id);
  try {
    localStorage.setItem(SERVERS_KEY, JSON.stringify([...servers, server]));
  } catch (error) {
    console.error("Unable to save storage server settings", error);
    throw error;
  }
};

export const getActiveStorageServerId = () => {
  const serverId = localStorage.getItem(ACTIVE_SERVER_KEY);
  return !serverId || serverId === "excalidraw" ? "local" : serverId;
};

export const setActiveStorageServerId = (id: string) => {
  localStorage.setItem(ACTIVE_SERVER_KEY, id);
  if (typeof window !== "undefined") {
    const ownerWindow = window.document.defaultView;
    ownerWindow?.dispatchEvent(
      new ownerWindow.Event("excalidraw-storage-server-change"),
    );
  }
};

export const getStorageServer = (id: string) =>
  getStorageServers().find((server) => server.id === id) || null;

const serverRequest = async <T>(
  server: StorageServer,
  path: string,
  method: "GET" | "PUT",
  body?: unknown,
): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(`${server.url.replace(/\/+$/, "")}${path}`, {
      method,
      headers: {
        "X-Server-Password": server.password,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body
        ? JSON.stringify(body, (key, value) =>
            key === "collaborators" ? undefined : value,
          )
        : undefined,
    });
  } catch (error) {
    throw new Error(
      `No se pudo conectar con ${server.url}: ${
        error instanceof Error ? error.message : "error de red"
      }. Comprueba que el servidor esté encendido y que CORS permita esta app.`,
    );
  }
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || `Servidor respondió ${response.status}`);
  }
  return response.json();
};

export const fetchServerWorkspace = async (server: StorageServer) => {
  const workspace = await serverRequest<Partial<ServerWorkspace>>(
    server,
    "/api/workspace",
    "GET",
  );
  if (workspace.pages && typeof workspace.pages === "object") {
    for (const page of Object.values(workspace.pages)) {
      if (page?.appState) {
        delete page.appState.collaborators;
      }
    }
  }
  return workspace;
};

export const saveServerWorkspace = (
  server: StorageServer,
  workspace: ServerWorkspace,
) => serverRequest<{ ok: boolean }>(server, "/api/workspace", "PUT", workspace);

export const saveServerNavigation = (
  server: StorageServer,
  tree: PageNode[],
  activePageId: string,
) =>
  serverRequest<{ ok: boolean }>(server, "/api/navigation", "PUT", {
    tree,
    activePageId,
  });

export const saveServerPageImmediately = (
  server: StorageServer,
  pageId: string,
  page: ServerPage,
) =>
  serverRequest<{ ok: boolean }>(
    server,
    `/api/pages/${encodeURIComponent(pageId)}`,
    "PUT",
    page,
  );

export const reportStorageServerError = (error: unknown) => {
  console.error("Unable to sync page with storage server", error);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("excalidraw-storage-error", {
        detail:
          error instanceof Error ? error.message : "Error al sincronizar.",
      }),
    );
  }
};
