import assert from "node:assert/strict";
import test from "node:test";
import { displayedCounts, filterAssets } from "../lib/asset-list-filters.js";

const assets = [
  { id: "1", asset_type: "Notebook", status: "In Use", location: "โรงงาน 1", current_holder: "เอ", serial_number: "A1" },
  { id: "2", asset_type: "Notebook", status: "In Stock", location: "คลัง IT", current_holder: null, serial_number: "" },
  { id: "3", asset_type: "Monitor", status: "In Use", location: "โรงงาน 1", current_holder: "บี", serial_number: "M1" },
  { id: "4", asset_type: "Monitor", status: "In Use", location: null, current_holder: null, is_shared: true, serial_number: "M2" },
  { id: "5", asset_type: "Printer", status: "Retired", location: "คลัง IT", current_holder: null, serial_number: "" },
];
const ids = (rows) => rows.map((asset) => asset.id);

test("each filter's numbers follow the other filters but not itself", () => {
  const counts = displayedCounts(assets, { type: "Notebook", status: "In Use" });
  assert.deepEqual(counts.type, { "": 3, Notebook: 1, Monitor: 2, Printer: 0 });
  assert.deepEqual(counts.status, { "": 2, "In Use": 1, "In Stock": 1, Retired: 0 });
  assert.deepEqual(counts.location, { "": 1, "โรงงาน 1": 1, "คลัง IT": 0, __none__: 0 });
  assert.deepEqual(counts.holder, { "": 1, assigned: 1, shared: 0, unassigned: 0 });
});

test("every number equals the rows the table shows when that option is picked", () => {
  for (const filters of [{}, { type: "Monitor" }, { status: "In Use", holder: "shared" }, { issue: "noSerial" }, { search: "m", location: "__none__" }]) {
    const counts = displayedCounts(assets, filters);
    for (const facet of ["type", "status", "location", "holder"]) {
      for (const [value, shown] of Object.entries(counts[facet])) {
        assert.equal(shown, filterAssets(assets, { ...filters, [facet]: value }).length, `${JSON.stringify(filters)} ${facet}=${value}`);
      }
    }
  }
});

test("filters combine as before: search, issue, location none and holder groups", () => {
  assert.deepEqual(ids(filterAssets(assets, { search: "  NOTEBOOK " })), ["1", "2"]);
  assert.deepEqual(ids(filterAssets(assets, { issue: "noSerial" })), ["2"], "retired assets are not counted as missing data");
  assert.deepEqual(ids(filterAssets(assets, { location: "__none__" })), ["4"]);
  assert.deepEqual(ids(filterAssets(assets, { holder: "unassigned" })), ["2", "5"]);
  assert.deepEqual(ids(filterAssets(assets, { issue: "unknown" })), ["1", "2", "3", "4", "5"]);
});

test("subtype numbers appear only once a type is chosen", () => {
  const typed = [...assets, { id: "6", asset_type: "Notebook", asset_subtype: "Gaming", status: "In Use", location: "โรงงาน 1", current_holder: "ซี" }];
  assert.equal(displayedCounts(typed, {}).subtype, undefined);
  assert.deepEqual(displayedCounts(typed, { type: "Notebook", status: "In Use" }).subtype, { "": 2, Gaming: 1, __none__: 1 });
});
