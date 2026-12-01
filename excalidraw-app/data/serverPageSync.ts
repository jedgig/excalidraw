import { io } from "socket.io-client";

import type { ExcalidrawElement } from "@excalidraw/element/types";
import type { BinaryFileData } from "@excalidraw/excalidraw/types";

import {
  saveServerPageImmediately,
  type ServerPage,
  type StorageServer,
} from "./serverStorage";

type ElementVersion = Pick<
  ExcalidrawElement,
  "id" | "version" | "versionNonce" | "isDeleted"
>;

export type ServerPageUpdate = {
  pageId: string;
  elements: ExcalidrawElement[];
  files: BinaryFileData[];
};

export const didElementChange = (
  element: ElementVersion,
  previous: ElementVersion | undefined,
) =>
  !previous ||
  element.version !== previous.version ||
  element.versionNonce !== previous.versionNonce ||
  element.isDeleted !== previous.isDeleted;

const incomingWins = (incoming: ElementVersion, current: ElementVersion) =>
  incoming.version > current.version ||
  (incoming.version === current.version &&
    incoming.versionNonce <= current.versionNonce);

export class ServerPageSync {
  private readonly socket;
  private readonly knownElements = new Map<string, ElementVersion>();
  private readonly knownFiles = new Map<string, BinaryFileData>();
  private readonly pendingElements = new Map<string, ExcalidrawElement>();
  private readonly pendingFiles = new Map<string, BinaryFileData>();
  private readonly saveCallbacks: (() => void)[] = [];
  private joined = false;
  private closed = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly server: StorageServer,
    private readonly pageId: string,
    initialPage: Pick<ServerPage, "elements" | "files">,
    private readonly onRemoteUpdate: (update: ServerPageUpdate) => void,
    private readonly onError: (error: unknown) => void,
  ) {
    for (const element of initialPage.elements) {
      this.knownElements.set(element.id, element);
    }
    for (const file of initialPage.files) {
      this.knownFiles.set(file.id, file);
    }

    this.socket = io(server.url.replace(/\/+$/, ""), {
      transports: ["websocket"],
      auth: { password: server.password },
      reconnection: true,
    });
    this.socket.on("connect", this.joinPage);
    this.socket.on("page:update", (update: ServerPageUpdate) => {
      if (update?.pageId === this.pageId) {
        this.applyUpdate(update);
      }
    });
    this.socket.on("connect_error", () => {
      this.onError(
        new Error("No se pudo conectar al servidor de sincronización."),
      );
    });
  }

  publish = (
    elements: readonly ExcalidrawElement[],
    files: readonly BinaryFileData[],
    onSaved?: () => void,
  ) => {
    if (this.closed) {
      return;
    }
    let changed = false;
    for (const element of elements) {
      const previous = this.knownElements.get(element.id);
      if (didElementChange(element, previous)) {
        this.pendingElements.set(element.id, element);
        changed = true;
      }
    }
    for (const file of files) {
      const previous = this.knownFiles.get(file.id);
      if (
        !previous ||
        (Number(file.version) || 0) > (Number(previous.version) || 0) ||
        file.dataURL !== previous.dataURL
      ) {
        this.pendingFiles.set(file.id, file);
        changed = true;
      }
    }
    if (changed && onSaved) {
      this.saveCallbacks.push(onSaved);
    }
    this.flush();
  };

  close = () => {
    this.closed = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.socket.disconnect();
    if (this.pendingElements.size || this.pendingFiles.size) {
      const page: ServerPage = {
        elements: [...this.pendingElements.values()],
        appState: null,
        files: [...this.pendingFiles.values()],
      };
      saveServerPageImmediately(this.server, this.pageId, page)
        .then(() => this.runSaveCallbacks())
        .catch(this.onError);
    }
  };

  private joinPage = () => {
    this.socket.emit(
      "page:join",
      { pageId: this.pageId },
      (result: { ok: boolean; page?: ServerPage; error?: string }) => {
        if (!result?.ok || !result.page) {
          this.onError(
            new Error(result?.error || "No se pudo cargar la página."),
          );
          return;
        }
        this.joined = true;
        this.applyUpdate({
          pageId: this.pageId,
          elements: result.page.elements || [],
          files: result.page.files || [],
        });
        this.flush();
      },
    );
  };

  private applyUpdate = (update: ServerPageUpdate) => {
    for (const element of update.elements || []) {
      this.knownElements.set(element.id, element);
      const pending = this.pendingElements.get(element.id);
      if (pending && incomingWins(element, pending)) {
        this.pendingElements.delete(element.id);
      }
    }
    for (const file of update.files || []) {
      this.knownFiles.set(file.id, file);
      const pending = this.pendingFiles.get(file.id);
      if (
        pending &&
        (Number(file.version) || 0) >= (Number(pending.version) || 0)
      ) {
        this.pendingFiles.delete(file.id);
      }
    }
    this.onRemoteUpdate(update);
  };

  private flush = () => {
    if (
      !this.joined ||
      !this.socket.connected ||
      this.closed ||
      (!this.pendingElements.size && !this.pendingFiles.size)
    ) {
      return;
    }

    const elements = [...this.pendingElements.values()];
    const files = [...this.pendingFiles.values()];
    this.socket
      .timeout(10000)
      .emit(
        "page:update",
        { pageId: this.pageId, elements, files },
        (
          error: Error | null,
          result: { ok: boolean; update?: ServerPageUpdate; error?: string },
        ) => {
          if (error || !result?.ok || !result.update) {
            if (!this.closed) {
              this.onError(new Error("No se pudieron guardar los cambios."));
              this.retryTimer = setTimeout(() => {
                this.retryTimer = null;
                this.flush();
              }, 1000);
            }
            return;
          }
          for (const element of elements) {
            if (this.pendingElements.get(element.id) === element) {
              this.pendingElements.delete(element.id);
            }
          }
          for (const file of files) {
            if (this.pendingFiles.get(file.id) === file) {
              this.pendingFiles.delete(file.id);
            }
          }
          this.applyUpdate(result.update);
          this.runSaveCallbacks();
          this.flush();
        },
      );
  };

  private runSaveCallbacks = () => {
    for (const callback of this.saveCallbacks.splice(0)) {
      callback();
    }
  };
}
