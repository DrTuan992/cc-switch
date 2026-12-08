import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("ships English native safety errors and document language", () => {
  const native = readFileSync(new URL("../src-tauri/src/lib.rs", import.meta.url), "utf8");
  expect(native).toContain('"Cannot safely access the file; secret contents are not displayed."');
  expect(native).toContain('"Invalid YAML or structure; no files were written."');
  for (const vietnamese of ["Khong", "khong", "kiem tra", "Duong dan", "Tu choi", "Cau hinh", "Tep da", "Kho CCSW", "Root chua", "Doc lai"])
    expect(native).not.toContain(vietnamese);
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  expect(html).toContain('lang="en"');
});
