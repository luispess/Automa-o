import { describe, expect, it } from "vitest";
import { sanitizeReportMarkdown } from "../src/lib/markdown-sanitizer";

describe("Fase 6 Unit — sanitizeReportMarkdown", () => {
  it("remove tags perigosas, event handlers inline e links javascript:", () => {
    const dirty =
      '# Relatório\n<script>alert(1)</script>\n<img src=x onerror="steal()">\n[clique](javascript:alert(2))';
    const clean = sanitizeReportMarkdown(dirty);

    expect(clean).not.toContain("<script>");
    expect(clean).not.toContain("onerror=");
    expect(clean).not.toContain("javascript:");
  });
});
