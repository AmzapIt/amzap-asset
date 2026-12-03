import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { activityParams, changedFields, clearActivityLog, getActivityLog, logActivity, parseLogFilters } from "../lib/activity-log.js";

function fakeDb(rows = [], rowCount = 0, fail = false) {
  const calls = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql: sql.replace(/\s+/g, " ").trim(), params });
      if (fail) throw new Error("db down");
      return { rows, rowCount };
    },
  };
}

test("log entries keep only safe ids and bounded text", () => {
  const params = activityParams({ category: "asset", action: "  แก้ไข   Asset ", assetId: "12", employeeId: "abc",
    accountId: 7, detail: "x".repeat(2000), dedupe: true });
  assert.equal(params[0], "asset");
  assert.equal(params[1], "แก้ไข Asset");
  assert.equal(params[4], "12");
  assert.equal(params[5], null);
  assert.equal(params[7], "7");
  assert.equal(params[6].length, 1000);
  assert.equal(params[14], true);
  assert.throws(() => activityParams({ category: "evil", action: "x" }));
  assert.throws(() => activityParams({ category: "asset", action: "  " }));
});

test("a failed log write never throws into the caller", async () => {
  assert.equal(await logActivity({ category: "asset", action: "x" }, fakeDb([], 0, true)), false);
  assert.equal(await logActivity({ category: "nope", action: "x" }, fakeDb()), false);
  assert.equal(await logActivity({ category: "login", action: "Login สำเร็จ", accountId: "1" }, fakeDb()), true);
});

test("changed fields list names only, never values", () => {
  assert.deepEqual(changedFields({ brand: "HP", model: "A", updated_at: 1, notes: null },
    { brand: "Dell", model: "A", updated_at: 2, notes: "" }), ["brand", "notes"]);
});

test("log filters build parameterised conditions with escaped search", async () => {
  const db = fakeDb([]);
  const filters = parseLogFilters({ cat: "document", from: "2026-12-01", to: "2026-12-03", q: "50%_off" });
  await getActivityLog({ ...filters, cursor: { time: "2026-12-03T00:00:00.000000Z", id: "9" } }, db);
  const [{ sql, params }] = db.calls;
  assert.match(sql, /category = \$1/);
  assert.match(sql, /\(occurred_at, id\) < \(\$5::timestamptz, \$6::bigint\)/);
  assert.deepEqual(params, ["document", "2026-12-01", "2026-12-03", "%50\\%\\_off%", "2026-12-03T00:00:00.000000Z", "9"]);
});

test("a page of 101 rows returns 100 events and a cursor", async () => {
  const rows = Array.from({ length: 101 }, (_, i) => ({ id: String(200 - i), cursor_time: "2026-12-03T00:00:00.000000Z", action: "x" }));
  const log = await getActivityLog(parseLogFilters({}), fakeDb(rows));
  assert.equal(log.events.length, 100);
  assert.equal("cursor_time" in log.events[0], false);
  assert.deepEqual(parseLogFilters({ cursor: log.nextCursor }).cursor, { time: "2026-12-03T00:00:00.000000Z", id: "101" });
});

test("clearing the log deletes only activity_events and records who cleared it", async () => {
  const db = fakeDb([], 5);
  assert.equal(await clearActivityLog({ before: "2026-12-01" }, "3", db), 5);
  assert.match(db.calls[0].sql, /^DELETE FROM public\.activity_events WHERE occurred_at </);
  assert.deepEqual(db.calls[0].params, ["2026-12-01"]);
  assert.match(db.calls[1].sql, /INSERT INTO public\.activity_events/);
  assert.equal(db.calls[1].params[1], "เคลียร์ Log");
  assert.equal(db.calls.length, 2);
  await assert.rejects(clearActivityLog({ before: "2026-13-01" }, "3", fakeDb()));
});

// ทุก API ที่แก้ข้อมูลต้องบันทึก Log (ผ่าน describe ของ wrapper, logAction หรือ logActivity)
test("every mutating API route writes to the activity log", () => {
  const root = path.resolve("app/api");
  const files = [];
  const walk = (dir) => readdirSync(dir).forEach((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full); else if (name === "route.js") files.push(full);
  });
  walk(root);
  // Login/Logout บันทึกใน auth.js ไม่ผ่าน route นี้
  const exempt = new Set(["auth/[...nextauth]/route.js"]);
  const missing = [];
  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    const source = readFileSync(file, "utf8");
    if (!/export async function (POST|PUT|PATCH|DELETE)/.test(source) || exempt.has(rel)) continue;
    if (!/logAction\(|logActivity\(|clearActivityLog\(|category\s*:\s*["']/.test(source)) missing.push(rel);
  }
  assert.deepEqual(missing, []);
});
