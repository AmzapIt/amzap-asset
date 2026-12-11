import assert from "node:assert/strict";
import test from "node:test";
import { locationFilterOptions, matchesLocation } from "../lib/location-filter.js";

const assets = [
  { id: "1", location_id: "2", location_site_id: "2", location_site_name: "โรงงาน 2", location_room_name: null },
  { id: "2", location_id: "9", location_site_id: "2", location_site_name: "โรงงาน 2", location_room_name: "ห้องประชุม" },
  { id: "3", location_id: "1", location_site_id: "1", location_site_name: "โรงงาน 1", location_room_name: null },
  { id: "4", location_id: null, location_site_id: null, location_site_name: null, location_room_name: null },
];

test("location options list sites in name order, rooms under their site, and unassigned last", () => {
  assert.deepEqual(locationFilterOptions(assets).map((option) => option.value), ["site:1", "site:2", "room:9", "none"]);
  const labels = locationFilterOptions(assets).map((option) => option.label);
  assert.equal(labels[0], "โรงงาน 1 · 1");
  assert.equal(labels[1], "โรงงาน 2 (รวมทุกห้อง) · 2");
  assert.match(labels[2], /└ ห้องประชุม · 1$/);
  assert.equal(labels[3], "ไม่ระบุสถานที่ · 1");
  assert.deepEqual(locationFilterOptions(assets.slice(0, 3)).map((option) => option.value).at(-1), "room:9");
});

test("a site filter includes its rooms; a room filter is exact; none finds unassigned assets", () => {
  const pick = (filter) => assets.filter((asset) => matchesLocation(asset, filter)).map((asset) => asset.id);
  assert.deepEqual(pick(""), ["1", "2", "3", "4"]);
  assert.deepEqual(pick("site:2"), ["1", "2"]);
  assert.deepEqual(pick("room:9"), ["2"]);
  assert.deepEqual(pick("none"), ["4"]);
});
