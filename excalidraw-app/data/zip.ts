const CRC32_TABLE = new Uint32Array(256);

for (let index = 0; index < CRC32_TABLE.length; index++) {
  let value = index;
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  CRC32_TABLE[index] = value >>> 0;
}

type ZipFile = {
  name: string;
  contents: string;
};

const getCRC32 = (bytes: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

export const createZip = (files: ZipFile[]): ArrayBuffer => {
  if (files.length > 0xffff) {
    throw new Error("A ZIP archive cannot contain more than 65535 files");
  }

  const encoder = new TextEncoder();
  const encodedFiles = files.map(({ name, contents }) => ({
    name: encoder.encode(name),
    contents: encoder.encode(contents),
  }));
  let centralDirectorySize = 0;
  let localFilesSize = 0;

  for (const file of encodedFiles) {
    if (file.name.length > 0xffff || file.contents.length > 0xffffffff) {
      throw new Error("A file is too large to include in a ZIP archive");
    }
    localFilesSize += 30 + file.name.length + file.contents.length;
    centralDirectorySize += 46 + file.name.length;
  }

  if (
    localFilesSize > 0xffffffff ||
    centralDirectorySize > 0xffffffff ||
    localFilesSize + centralDirectorySize + 22 > 0xffffffff
  ) {
    throw new Error("The ZIP archive is too large");
  }

  const archive = new ArrayBuffer(localFilesSize + centralDirectorySize + 22);
  const bytes = new Uint8Array(archive);
  const view = new DataView(archive);
  let localOffset = 0;
  let centralOffset = localFilesSize;

  for (const file of encodedFiles) {
    const crc32 = getCRC32(file.contents);
    const { name, contents } = file;

    view.setUint32(localOffset, 0x04034b50, true);
    view.setUint16(localOffset + 4, 20, true);
    view.setUint16(localOffset + 6, 0x0800, true);
    view.setUint16(localOffset + 8, 0, true);
    view.setUint32(localOffset + 14, crc32, true);
    view.setUint32(localOffset + 18, contents.length, true);
    view.setUint32(localOffset + 22, contents.length, true);
    view.setUint16(localOffset + 26, name.length, true);
    bytes.set(name, localOffset + 30);
    bytes.set(contents, localOffset + 30 + name.length);

    view.setUint32(centralOffset, 0x02014b50, true);
    view.setUint16(centralOffset + 4, 20, true);
    view.setUint16(centralOffset + 6, 20, true);
    view.setUint16(centralOffset + 8, 0x0800, true);
    view.setUint16(centralOffset + 10, 0, true);
    view.setUint32(centralOffset + 16, crc32, true);
    view.setUint32(centralOffset + 20, contents.length, true);
    view.setUint32(centralOffset + 24, contents.length, true);
    view.setUint16(centralOffset + 28, name.length, true);
    view.setUint32(centralOffset + 42, localOffset, true);
    bytes.set(name, centralOffset + 46);

    localOffset += 30 + name.length + contents.length;
    centralOffset += 46 + name.length;
  }

  view.setUint32(centralOffset, 0x06054b50, true);
  view.setUint16(centralOffset + 8, files.length, true);
  view.setUint16(centralOffset + 10, files.length, true);
  view.setUint32(centralOffset + 12, centralDirectorySize, true);
  view.setUint32(centralOffset + 16, localFilesSize, true);

  return archive;
};
