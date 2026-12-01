# Excalidraw Desktop for Debian

Build the Debian package from the repository root with:

```sh
yarn install
yarn desktop:deb
```

The `.deb` is written to `dist/desktop-packages`. The packaged app loads its bundled renderer through Electron's private `app://excalidraw` protocol; it does not start an HTTP server or listen on a local port. Developer tools and their keyboard shortcuts are disabled.

Remote storage servers must allow the `app://excalidraw` origin in CORS.

## macOS

Build DMGs for Apple Silicon and Intel Macs from macOS with:

```sh
yarn desktop:mac
```

The `.dmg` files are written to `dist/desktop-packages`. They are unsigned; macOS distribution without Gatekeeper warnings requires an Apple Developer ID certificate and notarization.
