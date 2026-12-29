import { beforeEach, describe, expect, it } from "vitest";
import { loadPage, runInPage } from "./loadPage.js";

describe("own character as single source for code, comparison and group finder", () => {
  let window;

  beforeEach(async () => {
    window = await loadPage();
    window.eval("window.fetch = async () => ({ ok: true, status: 200, json: async () => [] });");
  });

  const run = (fn) => runInPage(window, fn.toString());

  it("shows the code as soon as name and spells are set, and nothing before", () => {
    const result = run(function () {
      const output = document.getElementById("exportOutput");
      setOwnCharacter({ name: "Alice Test" });
      const withoutSpells = output.value;
      setOwnCharacter({ learned: new Set([SPELLS[0].id]) });
      return { withoutSpells, code: output.value, expected: encodeCompact("Alice Test", new Set([SPELLS[0].id])) };
    });

    expect(result.withoutSpells).toBe("");
    expect(result.code).toBe(result.expected);
  });

  it("remembers name, world and spells, and forgets them once everything is cleared", () => {
    const result = run(function () {
      setOwnCharacter({ name: "Alice Test", world: "Shiva", learned: new Set([SPELLS[0].id, SPELLS[5].id]) });
      const stored = localStorage.getItem(OWN_CHARACTER_STORAGE_KEY);
      setOwnCharacter({ name: "", world: "", learned: new Set() });
      const afterClear = localStorage.getItem(OWN_CHARACTER_STORAGE_KEY);
      localStorage.setItem(OWN_CHARACTER_STORAGE_KEY, stored);
      restoreOwnCharacter();
      const own = getOwnCharacter();
      return { afterClear, name: own.name, world: own.world, count: own.learned.size };
    });

    expect(result).toEqual({ afterClear: null, name: "Alice Test", world: "Shiva", count: 2 });
  });

  it("starts empty when the stored data is unreadable", () => {
    expect(run(function () {
      localStorage.setItem(OWN_CHARACTER_STORAGE_KEY, "{broken");
      restoreOwnCharacter();
      return getOwnCharacter().name;
    })).toBe("");
  });

  it("importing a party member keeps the own spells and lists the own character first", async () => {
    const result = await run(async function () {
      setOwnCharacter({ name: "Alice Test", learned: new Set([SPELLS[0].id]) });
      document.getElementById("importInput").value = encodeCompact("Bob Test", new Set([SPELLS[1].id, SPELLS[2].id]));
      await importCode();
      const own = getOwnCharacter();
      return {
        own: [own.name, own.learned.size],
        members: getComparisonMembers().map((m) => m.name),
        removable: Array.from(document.querySelectorAll("#groupMembersList .group-member")).map((c) => !!c.querySelector("button")),
      };
    });

    expect(result.own).toEqual(["Alice Test", 1]);
    expect(result.members[0]).toContain("Alice Test");
    expect(result.members[1]).toBe("Bob Test");
    expect(result.removable).toEqual([false, true]);
  });

  it("does not add the own code a second time", async () => {
    const result = await run(async function () {
      setOwnCharacter({ name: "Alice Test", learned: new Set([SPELLS[0].id]) });
      document.getElementById("importInput").value = encodeCompact("alice test", new Set([SPELLS[1].id]));
      await importCode();
      return { count: getComparisonMembers().length, status: document.getElementById("importStatus").className };
    });

    expect(result.count).toBe(1);
    expect(result.status).toContain("error");
  });

  it("loads the own code from the plugin without losing the chosen world", async () => {
    const result = await run(async function () {
      setOwnCharacter({ world: "Raiden" });
      document.getElementById("ownCodeInput").value = encodeCompact("Alice Test", new Set([SPELLS[3].id]));
      await loadOwnCode();
      const own = getOwnCharacter();
      return [own.name, own.world, own.learned.size];
    });

    expect(result).toEqual(["Alice Test", "Raiden", 1]);
  });

  it("only allows publishing with name, world and spells", () => {
    const result = run(function () {
      const isDisabled = () => document.getElementById("btn_gfPublish").disabled;
      const states = [isDisabled()];
      setOwnCharacter({ name: "Alice Test", learned: new Set([SPELLS[0].id]) });
      states.push(isDisabled());
      setOwnCharacter({ world: "Shiva" });
      states.push(isDisabled());
      return states;
    });

    expect(result).toEqual([true, true, false]);
  });

  it("shows exactly one tab and preselects the own data center in the group finder", () => {
    const result = run(function () {
      setOwnCharacter({ world: "Shiva" });
      showTab("finder");
      const visible = TABS.filter((tab) => document.getElementById(`panel_${tab}`).style.display !== "none");
      const select = document.getElementById("gfDataCenter");
      const preselected = select.value;
      select.value = "Chaos";
      select.dispatchEvent(new Event("change"));
      showTab("spells");
      showTab("finder");
      return { visible, preselected, afterOwnChoice: select.value, hash: location.hash };
    });

    expect(result).toEqual({ visible: ["finder"], preselected: "Light", afterOwnChoice: "Chaos", hash: "#finder" });
  });
});
