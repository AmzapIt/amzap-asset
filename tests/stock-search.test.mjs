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
