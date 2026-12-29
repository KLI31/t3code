import { describe, expect, it } from "vite-plus/test";

import { uniqueNotePath } from "./notes.logic";

describe("uniqueNotePath", () => {
  it("names the file after the title and numbers past taken names, ignoring case", () => {
    expect(uniqueNotePath("  Idea.md ", [])).toBe("Idea.md");
    expect(uniqueNotePath("/Projects/Idea/", ["projects/idea.md", "Projects/Idea 2.md"])).toBe(
      "Projects/Idea 3.md",
    );
  });
});
