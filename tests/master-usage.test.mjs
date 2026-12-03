import assert from "node:assert/strict";
import test from "node:test";
import { masterConfig } from "../lib/master-config.js";
import { MASTER_USAGE, masterCounts, withMasterUsage } from "../lib/master-usage.js";

test("every master type has usage counts and Thai labels", () => {
  assert.deepEqual(Object.keys(MASTER_USAGE).sort(), Object.keys(masterConfig).sort());
  for (const [kind, config] of Object.entries(masterConfig)) {
    assert.ok(config.title, `${kind} title`);
    for (const field of Object.keys(config.fields)) assert.ok(config.fieldLabels?.[field], `${kind}.${field} label`);
  }
});

test("usage counts attach per row and a failing source is skipped", async () => {
  let call = 0;
  const db = { async query() {
    call += 1;
    if (call === 2) throw new Error("missing table");
    return { rows: [{ id: "1", n: 24 }] };
  } };
  const rows = await withMasterUsage("departments", [{ id: 1, name: "IT" }, { id: 2, name: "HR" }], db);
  assert.deepEqual(rows[0].usage, [{ label: "คน", count: 24 }]);
  assert.deepEqual(rows[1].usage, [{ label: "คน", count: 0 }]);
});

test("left-menu counts include subtypes and survive a missing table", async () => {
  const db = { async query(sql) {
    if (sql.includes("vendors")) throw new Error("missing");
    return { rows: [{ n: 3 }] };
  } };
  const counts = await masterCounts(db);
  assert.equal(counts.asset_subtypes, 3);
  assert.equal(counts.vendors, null);
});
