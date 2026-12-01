import { createZip } from "../data/zip";

describe("createZip", () => {
  it("writes valid ZIP headers, CRC, and UTF-8 filenames", () => {
    const archive = createZip([
      { name: "dibujos/Página.excalidraw", contents: "hello" },
    ]);
    const view = new DataView(archive);
    const nameLength = view.getUint16(26, true);

    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(6, true)).toBe(0x0800);
    expect(view.getUint32(14, true)).toBe(0x3610a686);
    expect(
      new TextDecoder().decode(new Uint8Array(archive, 30, nameLength)),
    ).toBe("dibujos/Página.excalidraw");

    const centralDirectoryOffset = 30 + nameLength + view.getUint32(22, true);
    expect(view.getUint32(centralDirectoryOffset, true)).toBe(0x02014b50);
    expect(view.getUint32(archive.byteLength - 22, true)).toBe(0x06054b50);
  });

  it("creates an empty ZIP archive for an empty folder", () => {
    const archive = createZip([]);

    expect(archive.byteLength).toBe(22);
    expect(new DataView(archive).getUint32(0, true)).toBe(0x06054b50);
  });
});
