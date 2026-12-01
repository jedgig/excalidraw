const { app, BrowserWindow, Menu, net, protocol } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const APP_SCHEME = "app";
const APP_HOST = "excalidraw";

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

const getRendererPath = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, "renderer")
    : path.resolve(__dirname, "../excalidraw-app/dist/desktop");

const getRequestedFile = (rendererPath, requestUrl) => {
  const url = new URL(requestUrl);
  if (url.protocol !== `${APP_SCHEME}:` || url.hostname !== APP_HOST) {
    return null;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }

  const requestedPath = path.resolve(rendererPath, `.${pathname}`);
  const relativePath = path.relative(rendererPath, requestedPath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return null;
  }
  return requestedPath;
};

const registerAppProtocol = async () => {
  const rendererPath = getRendererPath();
  await protocol.handle(APP_SCHEME, async (request) => {
    const requestedPath = getRequestedFile(rendererPath, request.url);
    if (!requestedPath) {
      return new Response("Not found", { status: 404 });
    }

    let filePath = requestedPath;
    try {
      const stats = await fs.stat(filePath);
      if (stats.isDirectory()) {
        filePath = path.join(filePath, "index.html");
      }
    } catch {
      filePath = path.join(rendererPath, "index.html");
    }

    return net.fetch(pathToFileURL(filePath).toString());
  });
};

const createWindow = async () => {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 720,
    minHeight: 540,
    show: false,
    webPreferences: {
      contextIsolation: true,
      devTools: false,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.setMenuBarVisibility(false);
  window.removeMenu();
  window.webContents.on("before-input-event", (event, input) => {
    const key = input.key.toLowerCase();
    const isDevToolsShortcut =
      input.key === "F12" ||
      ((input.control || input.meta) &&
        input.shift &&
        ["i", "j", "c"].includes(key)) ||
      (input.meta && input.alt && key === "i");
    if (isDevToolsShortcut) {
      event.preventDefault();
    }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`${APP_SCHEME}://${APP_HOST}/`)) {
      event.preventDefault();
    }
  });

  await window.loadURL(`${APP_SCHEME}://${APP_HOST}/index.html`);
  window.show();
};

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  await registerAppProtocol();
  await createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
