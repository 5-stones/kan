import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";

import { loadBuiltInBoardTemplate } from "./boardTemplate";

const previous = process.env.CORAGGIO_BOARD_TEMPLATE;

function withTemplate(yaml: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coraggio-template-"));
  const file = path.join(dir, "template.yml");
  fs.writeFileSync(file, yaml);
  process.env.CORAGGIO_BOARD_TEMPLATE = file;
}

afterEach(() => {
  process.env.CORAGGIO_BOARD_TEMPLATE = previous;
});

describe("loadBuiltInBoardTemplate", () => {
  it("reads labels' former names, defaulting to none", () => {
    withTemplate(`
name: test
lists: [One]
labels:
  - name: high school student
    colour: "#65a30d"
    renamedFrom: [high school senior]
  - name: minor
`);
    expect(loadBuiltInBoardTemplate()?.labels).toEqual([
      { name: "high school student", colour: "#65a30d", renamedFrom: ["high school senior"] },
      { name: "minor", colour: null, renamedFrom: [] },
    ]);
  });
});
