export const MAX_MARKDOWN_LENGTH = 20_000;

const SVG_WIDTH = 680;
const PADDING = 24;
const CONTENT_WIDTH = SVG_WIDTH - PADDING * 2;
const FONT_FAMILY = "Arial, Helvetica, sans-serif";

type InlineRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  link?: boolean;
};

type RenderLine = {
  runs: InlineRun[];
  fontSize: number;
  bold: boolean;
  color: string;
  indent: number;
  lineHeight: number;
};

const escapeXML = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const parseInline = (text: string): InlineRun[] => {
  const runs: InlineRun[] = [];
  const pattern =
    /(\[([^\]]+)\]\(([^)]+)\)|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|`([^`]+)`|\*([^*]+)\*|_([^_]+)_)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text))) {
    if (match.index > lastIndex) {
      runs.push({ text: text.slice(lastIndex, match.index) });
    }

    if (match[2]) {
      runs.push({ text: match[2], link: true });
    } else if (match[4] || match[5]) {
      runs.push({ text: match[4] || match[5], bold: true });
    } else if (match[6]) {
      runs.push({ text: match[6], strike: true });
    } else if (match[7]) {
      runs.push({ text: match[7], code: true });
    } else if (match[8] || match[9]) {
      runs.push({ text: match[8] || match[9], italic: true });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    runs.push({ text: text.slice(lastIndex) });
  }
  return runs.length ? runs : [{ text: "" }];
};

const getWrappedLines = (line: RenderLine): InlineRun[][] => {
  const maxWidth = CONTENT_WIDTH - line.indent;
  const wrapped: InlineRun[][] = [[]];
  let currentWidth = 0;

  for (const run of line.runs) {
    const pieces = run.text.split(/(\s+)/);
    for (const piece of pieces) {
      if (!piece) {
        continue;
      }

      const pieceWidth =
        piece.length * line.fontSize * (run.code ? 0.62 : 0.55);
      if (/^\s+$/.test(piece) && wrapped[wrapped.length - 1].length === 0) {
        continue;
      }
      if (pieceWidth > maxWidth) {
        if (currentWidth > 0) {
          wrapped.push([]);
          currentWidth = 0;
        }
        const characters = Array.from(piece);
        const characterWidth = line.fontSize * (run.code ? 0.62 : 0.55);
        const charactersPerLine = Math.max(
          1,
          Math.floor(maxWidth / characterWidth),
        );
        for (
          let offset = 0;
          offset < characters.length;
          offset += charactersPerLine
        ) {
          const text = characters
            .slice(offset, offset + charactersPerLine)
            .join("");
          wrapped[wrapped.length - 1].push({ ...run, text });
          currentWidth = text.length * characterWidth;
          if (offset + charactersPerLine < characters.length) {
            wrapped.push([]);
            currentWidth = 0;
          }
        }
        continue;
      }
      if (currentWidth + pieceWidth > maxWidth && currentWidth > 0) {
        wrapped.push([]);
        currentWidth = 0;
        if (/^\s+$/.test(piece)) {
          continue;
        }
      }
      wrapped[wrapped.length - 1].push({ ...run, text: piece });
      currentWidth += pieceWidth;
    }
  }

  return wrapped;
};

const getLineMarkup = (
  runs: InlineRun[],
  { x, y, fontSize, bold, color }: RenderLine & { x: number; y: number },
) => {
  const spans = runs
    .map((run) => {
      const attributes = [
        run.bold || bold ? 'font-weight="700"' : "",
        run.italic ? 'font-style="italic"' : "",
        run.code ? 'font-family="monospace"' : "",
        run.strike ? 'text-decoration="line-through"' : "",
        run.link ? 'fill="#2563eb" text-decoration="underline"' : "",
      ]
        .filter(Boolean)
        .join(" ");
      return `<tspan${attributes ? ` ${attributes}` : ""}>${escapeXML(
        run.text,
      )}</tspan>`;
    })
    .join("");

  return `<text x="${x}" y="${y}" fill="${color}" font-family="${FONT_FAMILY}" font-size="${fontSize}">${spans}</text>`;
};

const toRenderLines = (markdown: string): RenderLine[] => {
  const lines: RenderLine[] = [];
  for (const rawLine of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    if (!rawLine.trim()) {
      lines.push({
        runs: [],
        fontSize: 16,
        bold: false,
        color: "#202124",
        indent: 0,
        lineHeight: 14,
      });
      continue;
    }

    const heading = rawLine.match(/^(#{1,6})\s+(.+)$/);
    const bullet = rawLine.match(/^\s*[-*+]\s+(.+)$/);
    const numbered = rawLine.match(/^\s*\d+[.)]\s+(.+)$/);
    const quote = rawLine.match(/^\s*>\s?(.*)$/);
    const content = heading
      ? heading[2]
      : bullet
      ? `• ${bullet[1]}`
      : numbered
      ? `${rawLine.match(/^\s*(\d+)/)?.[1]}. ${numbered[1]}`
      : quote
      ? quote[1]
      : rawLine;
    const fontSize = heading ? Math.max(19, 34 - heading[1].length * 2) : 17;

    lines.push({
      runs: parseInline(content),
      fontSize,
      bold: !!heading,
      color: quote ? "#5f6368" : "#202124",
      indent: bullet || numbered ? 18 : quote ? 12 : 0,
      lineHeight: fontSize * 1.5,
    });
  }

  return lines;
};

export const renderMarkdownToSvg = (markdown: string) => {
  const lines = toRenderLines(markdown);
  const markup: string[] = [];
  let y = PADDING;

  for (const line of lines) {
    if (!line.runs.length) {
      y += line.lineHeight;
      continue;
    }

    const wrapped = getWrappedLines(line);
    for (let index = 0; index < wrapped.length; index++) {
      const runs = wrapped[index];
      y += index === 0 ? line.fontSize : line.lineHeight;
      if (line.indent && index === 0) {
        markup.push(
          `<line x1="${PADDING}" y1="${y - line.fontSize / 3}" x2="${
            PADDING + 4
          }" y2="${
            y - line.fontSize / 3
          }" stroke="#5f6368" stroke-width="2" />`,
        );
      }
      markup.push(
        getLineMarkup(runs, {
          ...line,
          x: PADDING + line.indent,
          y,
        }),
      );
    }
    y += Math.max(4, line.lineHeight - line.fontSize);
  }

  const height = Math.max(96, Math.ceil(y + PADDING));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SVG_WIDTH}" height="${height}" viewBox="0 0 ${SVG_WIDTH} ${height}"><rect width="100%" height="100%" rx="8" fill="#ffffff"/><rect x="0.5" y="0.5" width="${
    SVG_WIDTH - 1
  }" height="${height - 1}" rx="8" fill="none" stroke="#d8d8d8"/>${markup.join(
    "",
  )}</svg>`;

  return { svg, width: SVG_WIDTH, height };
};
