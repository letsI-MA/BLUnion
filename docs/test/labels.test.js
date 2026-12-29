import { describe, expect, it } from "vitest";
import { loadPage } from "./loadPage.js";

describe("button labels", () => {
  it.each(["de", "en", "fr", "ja"])("every button has a label in %s", async (language) => {
    const window = await loadPage();
    const langSwitch = window.document.getElementById("langSwitch");
    langSwitch.value = language;
    langSwitch.dispatchEvent(new window.Event("change"));

    // Gruppen-Bereich ausgenommen, solange er per GROUPS_ENABLED ausgeblendet ist.
    const unlabeled = [...window.document.querySelectorAll("button")]
      .filter((button) => !button.closest("#groupsSection") && !button.textContent.trim())
      .map((button) => button.id);
    expect(unlabeled).toEqual([]);
  });
});
