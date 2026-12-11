import assert from "node:assert/strict";
import test from "node:test";
import { filterStockItems, groupStockItems } from "../lib/stock-search.js";

const items = [
  { id: "1", group: "Notebook", title: "AMZAP26-NB-054", search: "amzap26-nb-054 notebook hp omnibook 5cd123abcd" },
  { id: "2", group: "Monitor", title: "AMZAP26-MON-009", search: "amzap26-mon-009 monitor v22fab-ra" },
  { id: "3", group: "Notebook", title: "AMZAP26-NB-055", search: "amzap26-nb-055 notebook" },
];

test("stock search matches every word across code, brand, model and serial", () => {
  assert.deepEqual(filterStockItems(items, "NB").map((i) => i.id), ["1", "3"]);
  assert.deepEqual(filterStockItems(items, "hp abcd").map((i) => i.id), ["1"]);
  assert.deepEqual(filterStockItems(items, "  ").map((i) => i.id), ["1", "2", "3"]);
  assert.deepEqual(filterStockItems(items, "printer"), []);
});

test("stock items are grouped by type in name order, keeping item order", () => {
  assert.deepEqual(groupStockItems(items).map((g) => [g.group, g.items.map((i) => i.id)]), [["Monitor", ["2"]], ["Notebook", ["1", "3"]]]);
});

test("asset code aliases let people type short codes such as nb18", async () => {
  const { assetCodeAliases } = await import("../lib/stock-search.js");
  assert.equal(assetCodeAliases("AMZAP26-NB-018"), "nb018 nb18 nb-18");
  assert.equal(assetCodeAliases("MEMO26-PRN-001"), "prn001 prn1 prn-1");
  assert.equal(assetCodeAliases("AMZAP26-MON-120"), "mon120 mon-120");
  assert.equal(assetCodeAliases("F1-NB-7"), "nb007 nb7 nb-7");
  assert.equal(assetCodeAliases("not a code"), "");
  const items = [{ id: "1", group: "Notebook", title: "AMZAP26-NB-018", search: `amzap26-nb-018 ${assetCodeAliases("AMZAP26-NB-018")}` },
    { id: "2", group: "Notebook", title: "AMZAP26-NB-180", search: `amzap26-nb-180 ${assetCodeAliases("AMZAP26-NB-180")}` }];
  assert.deepEqual(filterStockItems(items, "nb18").map((item) => item.id), ["1", "2"]);
  assert.deepEqual(filterStockItems(items, "nb-18").map((item) => item.id), ["1", "2"], "partial match: the list shows both to pick from");
  assert.deepEqual(filterStockItems(items, "nb018").map((item) => item.id), ["1"]);
});
