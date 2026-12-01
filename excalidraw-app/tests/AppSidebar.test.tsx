import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@excalidraw/excalidraw/tests/test-utils";
import { vi } from "vitest";

import ExcalidrawApp from "../App";
import { appJotaiStore } from "../app-jotai";
import {
  activePageIdAtom,
  DEFAULT_PAGE_ID,
  pageTreeAtom,
} from "../data/pageNavigation";

const { h } = window;

vi.mock("../../excalidraw-app/data/firebase.ts", () => {
  const loadFromFirebase = async () => null;
  const saveToFirebase = () => {};
  const isSavedToFirebase = () => true;
  const loadFilesFromFirebase = async () => ({
    loadedFiles: [],
    erroredFiles: [],
  });
  const saveFilesToFirebase = async () => ({
    savedFiles: new Map(),
    erroredFiles: new Map(),
  });

  return {
    loadFromFirebase,
    saveToFirebase,
    isSavedToFirebase,
    loadFilesFromFirebase,
    saveFilesToFirebase,
  };
});

vi.mock("socket.io-client", () => {
  return {
    default: () => ({
      close: () => {},
      on: () => {},
      once: () => {},
      off: () => {},
      emit: () => {},
    }),
  };
});

describe("AppSidebar multipage", () => {
  const initialTree = appJotaiStore.get(pageTreeAtom);
  const initialActivePageId = appJotaiStore.get(activePageIdAtom);

  beforeEach(() => {
    localStorage.clear();
    appJotaiStore.set(pageTreeAtom, initialTree);
    appJotaiStore.set(activePageIdAtom, initialActivePageId);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers a custom server menu with a flow to add a server", async () => {
    await render(<ExcalidrawApp />);
    await waitFor(() => expect(h.app).toBeDefined());

    await act(async () => {
      await h.app.toggleSidebar({ name: "default", tab: "pages" });
    });

    fireEvent.click(screen.getByRole("button", { name: "Servidor: Local" }));
    expect(screen.queryByRole("button", { name: "Excalidraw" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Añadir servidor" }));
    expect(
      await screen.findByLabelText("Dirección del servidor"),
    ).toBeDefined();
    expect(screen.getByLabelText("Contraseña común")).toBeDefined();
  });

  it("allows editing a configured server from the server menu", async () => {
    localStorage.setItem(
      "excalidraw-storage-servers",
      JSON.stringify([
        {
          id: "server-1",
          name: "Dibujos",
          url: "http://127.0.0.1:8787",
          password: "secret",
        },
      ]),
    );
    await render(<ExcalidrawApp />);
    await waitFor(() => expect(h.app).toBeDefined());

    await act(async () => {
      await h.app.toggleSidebar({ name: "default", tab: "pages" });
    });
    fireEvent.click(screen.getByRole("button", { name: "Servidor: Local" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar Dibujos" }));

    expect(await screen.findByText("Editar servidor")).toBeDefined();
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe(
      "Dibujos",
    );
  });

  it("keeps an empty server workspace separate from Local", async () => {
    let remoteWorkspace = {
      tree: null as unknown,
      activePageId: null as string | null,
      pages: {},
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PUT" && typeof init.body === "string") {
          remoteWorkspace = JSON.parse(init.body);
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        return new Response(JSON.stringify(remoteWorkspace), { status: 200 });
      }),
    );
    localStorage.setItem(
      "excalidraw-storage-servers",
      JSON.stringify([
        {
          id: "server-1",
          name: "Dibujos",
          url: "http://127.0.0.1:8787",
          password: "secret",
        },
      ]),
    );

    await render(<ExcalidrawApp />);
    await waitFor(() => expect(h.app).toBeDefined());
    await act(async () => {
      await h.app.toggleSidebar({ name: "default", tab: "pages" });
    });

    fireEvent.click(screen.getByRole("button", { name: "Servidor: Local" }));
    fireEvent.click(
      document.querySelector(
        ".app-sidebar-server-option-row .app-sidebar-server-option",
      )!,
    );

    await waitFor(() => {
      expect(document.querySelector(".app-sidebar-folder-row")).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Página 1" })).toBeDefined();
  });

  it("switches pages, updates active highlight, preserves sidebar open, and keeps per-page elements", async () => {
    await render(<ExcalidrawApp />);
    await waitFor(() => expect(h.app).toBeDefined());

    // Open default sidebar to Pages tab
    await act(async () => {
      await h.app.toggleSidebar({ name: "default", tab: "pages" });
    });

    // Nested folder contents should be siblings of folder-row, not squeezed inside it
    const folderRow = document.querySelector(".app-sidebar-folder-row");
    expect(folderRow?.querySelector(".app-sidebar-folder-contents")).toBeNull();

    // Draw an element on Page 1
    const rect1 = API.createElement({ type: "rectangle", id: "rect-page-1" });
    act(() => {
      h.app.updateScene({ elements: [rect1] });
    });

    // Create Page 2
    const createPageBtn = await screen.findByLabelText("Crear página");
    fireEvent.click(createPageBtn);

    const nameInput = await screen.findByLabelText("Nombre");
    fireEvent.change(nameInput, { target: { value: "Página 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));

    const page2Id = appJotaiStore.get(activePageIdAtom);
    expect(page2Id).not.toBe(DEFAULT_PAGE_ID);

    // Elements on Page 2 start empty and sidebar stays open
    await waitFor(() => {
      expect(h.elements).toHaveLength(0);
    });
    expect(h.state.openSidebar).toEqual({ name: "default", tab: "pages" });

    // Active highlight updated to Página 2
    const page1Btn = screen.getByRole("button", { name: "Página 1" });
    const page2Btn = screen.getByRole("button", { name: "Página 2" });
    expect(page1Btn.getAttribute("data-active")).toBe("false");
    expect(page2Btn.getAttribute("data-active")).toBe("true");

    // Draw an element on Page 2
    const ellipse2 = API.createElement({
      type: "ellipse",
      id: "ellipse-page-2",
    });
    act(() => {
      h.app.updateScene({ elements: [ellipse2] });
    });

    // Switch back to Página 1
    fireEvent.click(page1Btn);

    await waitFor(() => {
      expect(appJotaiStore.get(activePageIdAtom)).toBe(DEFAULT_PAGE_ID);
      expect(h.elements.map((el) => el.id)).toEqual(["rect-page-1"]);
    });

    expect(page1Btn.getAttribute("data-active")).toBe("true");
    expect(page2Btn.getAttribute("data-active")).toBe("false");
    expect(h.state.openSidebar).toEqual({ name: "default", tab: "pages" });

    // Switch forward to Página 2 again
    fireEvent.click(page2Btn);
    await waitFor(() => {
      expect(appJotaiStore.get(activePageIdAtom)).toBe(page2Id);
      expect(h.elements.map((el) => el.id)).toEqual(["ellipse-page-2"]);
    });
    expect(h.state.openSidebar).toEqual({ name: "default", tab: "pages" });

    // Toggle folder collapse/expand
    const folderToggle = screen.getByRole("button", { name: "Mis dibujos" });
    expect(folderToggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(folderToggle);
    expect(folderToggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Página 1" })).toBeNull();
    fireEvent.click(folderToggle);
    expect(folderToggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Página 1" })).not.toBeNull();
  });

  it("reorders pages and moves pages into folders via drag and drop", async () => {
    await render(<ExcalidrawApp />);
    await waitFor(() => expect(h.app).toBeDefined());

    await act(async () => {
      await h.app.toggleSidebar({ name: "default", tab: "pages" });
    });

    // Create two root pages: A and B
    for (const name of ["Archivo A", "Archivo B"]) {
      fireEvent.click(await screen.findByLabelText("Crear página"));
      fireEvent.change(await screen.findByLabelText("Nombre"), {
        target: { value: name },
      });
      fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    }

    const rowA = screen
      .getByRole("button", { name: "Archivo A" })
      .closest(".app-sidebar-page-row") as HTMLDivElement;
    const rowB = screen
      .getByRole("button", { name: "Archivo B" })
      .closest(".app-sidebar-page-row") as HTMLDivElement;

    const mockRect = (el: HTMLElement) => {
      vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
        top: 0,
        bottom: 32,
        left: 0,
        right: 200,
        width: 200,
        height: 32,
        x: 0,
        y: 0,
        toJSON: () => {},
      });
    };
    mockRect(rowA);
    mockRect(rowB);

    const dataTransfer = {
      effectAllowed: "none",
      dropEffect: "none",
      setData: vi.fn(),
      getData: vi.fn(() => ""),
    };

    const dispatchDrag = (
      type: "dragStart" | "dragOver" | "drop",
      target: HTMLElement,
      clientY = 0,
    ) => {
      const event = createEvent[type](target);
      Object.defineProperty(event, "clientY", { value: clientY });
      Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
      fireEvent(target, event);
    };

    // Drag Archivo B before Archivo A
    dispatchDrag("dragStart", rowB);
    dispatchDrag("dragOver", rowA, 4);
    expect(rowA.getAttribute("data-drop-position")).toBe("before");
    dispatchDrag("drop", rowA, 4);

    const pageNamesAfterReorder = Array.from(
      document.querySelectorAll(".app-sidebar-page span"),
    ).map((el) => el.textContent);
    expect(pageNamesAfterReorder).toEqual([
      "Página 1",
      "Archivo B",
      "Archivo A",
    ]);

    // Drag Archivo B inside collapsed folder "Proyectos" and verify it moves inside & expands
    const proyectosToggle = screen.getByRole("button", { name: "Proyectos" });
    fireEvent.click(proyectosToggle);
    expect(proyectosToggle.getAttribute("aria-expanded")).toBe("false");

    const proyectosRow = proyectosToggle.closest(
      ".app-sidebar-folder-row",
    ) as HTMLDivElement;
    mockRect(proyectosRow);

    const updatedRowB = screen
      .getByRole("button", { name: "Archivo B" })
      .closest(".app-sidebar-page-row") as HTMLDivElement;

    dispatchDrag("dragStart", updatedRowB);
    dispatchDrag("dragOver", proyectosRow, 16);
    expect(proyectosRow.getAttribute("data-drop-position")).toBe("inside");
    dispatchDrag("drop", proyectosRow, 16);

    expect(proyectosToggle.getAttribute("aria-expanded")).toBe("true");
    const pageNamesAfterMove = Array.from(
      document.querySelectorAll(".app-sidebar-page span"),
    ).map((el) => el.textContent);
    expect(pageNamesAfterMove).toEqual(["Página 1", "Archivo B", "Archivo A"]);
    // Archivo B is now inside Proyectos (depth 2) instead of root (depth 0)
    const movedRowB = screen
      .getByRole("button", { name: "Archivo B" })
      .closest(".app-sidebar-page-row") as HTMLDivElement;
    expect(movedRowB.style.getPropertyValue("--page-depth")).toBe("2");
  });
});
