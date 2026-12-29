import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadPage, runInPage } from "./loadPage.js";

const WORLDS_TS_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "worker", "src", "worlds.ts");

describe("world dropdowns", () => {
  it.each(["charWorld", "groupMemberWorldInput"])("%s offers exactly the worlds the worker accepts", async (selectId) => {
    const window = await loadPage();
    const expected = [...fs.readFileSync(WORLDS_TS_PATH, "utf8").matchAll(/^ {2}(\w+): "(\w+)",/gm)].map(([, world, dc]) => `${dc}/${world}`);
    const offered = [...window.document.getElementById(selectId).querySelectorAll("optgroup option")]
      .map((option) => `${option.parentElement.label.split(" ")[0]}/${option.value}`);

    expect(expected.length).toBeGreaterThan(80);
    expect(offered.sort()).toEqual(expected.sort());
  });

  it("starts without a selection and keeps the chosen world when the language changes", async () => {
    const window = await loadPage();
    const select = window.document.getElementById("charWorld");
    expect(select.value).toBe("");

    select.value = "Shiva";
    const langSwitch = window.document.getElementById("langSwitch");
    langSwitch.value = "fr";
    langSwitch.dispatchEvent(new window.Event("change"));

    expect(select.value).toBe("Shiva");
    expect(runInPage(window, "function () { return document.getElementById('txt_label_charworld').textContent; }")).toBe("Monde");
  });
});
