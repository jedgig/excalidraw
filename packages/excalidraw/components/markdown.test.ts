import { renderMarkdownToSvg } from "./markdown";

describe("Markdown SVG rendering", () => {
  it("formats basic Markdown while escaping HTML and ignoring link targets", () => {
    const { svg, width, height } = renderMarkdownToSvg(
      "# Heading\n\nA **bold** word and [link](https://example.com).\n\n<script>alert(1)</script>",
    );

    expect(width).toBeGreaterThan(0);
    expect(height).toBeGreaterThan(0);
    expect(svg).toContain('font-weight="700"');
    expect(svg).toContain("link");
    expect(svg).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(svg).not.toContain("<script>");
    expect(svg).not.toContain("href=");
  });

  it("wraps long unbroken text within the canvas object", () => {
    const { svg } = renderMarkdownToSvg("unbroken".repeat(40));

    expect(svg.match(/<text /g)?.length).toBeGreaterThan(1);
  });
});
