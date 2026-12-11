import assert from "node:assert/strict";
import test from "node:test";
import { codeParts, filterLabelAssets, groupLabelAssets, labelDone } from "../lib/label-checklist.js";

const assets = [
  { id: "1", asset_code: "AMZAP26-NB-018", asset_type: "Notebook", status: "In Use", location: "โรงงาน 1", holder_name: "สุชาดา", print_count: 0 },
  { id: "2", asset_code: "AMZAP26-NB-002", asset_type: "Notebook", status: "In Use", location: "โรงงาน 1", holder_name: "เจน", print_count: 1 },
  { id: "3", asset_code: "AMZAP26-MON-010", asset_type: "Monitor", status: "In Stock", location: "คลัง IT", holder_name: null, print_count: 0 },
  { id: "4", asset_code: "AMZAP26-NB-009", asset_type: "Notebook", status: "Disposed", location: "คลัง IT", holder_name: null, print_count: 0 },
  { id: "5", asset_code: "AMZAP26-NB-010", asset_type: "Notebook", status: "In Use", location: "โรงงาน 1", holder_name: "สุชาดา", print_count: 0 },
  { id: "6", asset_code: "AMZAP26-PRN-001", asset_type: "Printer", status: "In Use", location: null, holder_name: null, print_count: 0 },
];
const ids = (list) => list.map((asset) => asset.id);

test("codes split into the parts typed on the label printer", () => {
  assert.deepEqual(codeParts("AMZAP26-NB-018"), ["AMZAP26", "NB", "018"]);
  assert.deepEqual(codeParts("MEMO26-PRN-001"), ["MEMO26", "PRN", "001"]);
  assert.deepEqual(codeParts(null), []);
});

test("the default list shows assets still in use that have no label yet", () => {
  assert.deepEqual(ids(filterLabelAssets(assets)), ["1", "3", "5", "6"]);
  assert.equal(labelDone(assets[1]), true);
  assert.deepEqual(ids(filterLabelAssets(assets, { labelFilter: "done" })), ["2"]);
  assert.deepEqual(ids(filterLabelAssets(assets, { labelFilter: "all", status: "" })), ["1", "2", "3", "4", "5", "6"]);
  assert.deepEqual(ids(filterLabelAssets(assets, { search: "nb สุชาดา" })), ["1", "5"]);
  assert.deepEqual(ids(filterLabelAssets(assets, { location: "คลัง IT", status: "" })), ["3", "4"]);
  assert.deepEqual(ids(filterLabelAssets(assets, { onlyIds: ["5", "2"], labelFilter: "all" })), ["2", "5"]);
});

test("groups follow location then holder, with unknown values last and codes in number order", () => {
  const groups = groupLabelAssets(filterLabelAssets(assets));
  assert.deepEqual(groups.map((group) => [group.location, group.count]), [["คลัง IT", 1], ["โรงงาน 1", 2], [null, 1]]);
  const factory = groups[1];
  assert.deepEqual(factory.holders.map((holder) => holder.holder), ["สุชาดา"]);
  assert.deepEqual(factory.holders[0].assets.map((asset) => asset.asset_code), ["AMZAP26-NB-010", "AMZAP26-NB-018"]);
  assert.deepEqual(groupLabelAssets(filterLabelAssets(assets, { location: "คลัง IT" }))[0].holders[0].holder, null);
});
