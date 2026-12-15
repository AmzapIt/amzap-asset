import assert from "node:assert/strict";
import test from "node:test";

import { AssignmentError, changeAssignment, issueAssets, returnAssets } from "../lib/assignments.js";

// คลัง (migration 045): "9" = คลัง IT, "12" = ห้องช่าง · ห้องอื่นไม่ใช่คลัง
function createPool({ status = "In Stock", locationId = "9", ownerId = null, current = null, latest = null, departmentActive = true, stocks = ["9", "12"], categoryStock = null } = {}) {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [], rowCount: 0 };
      if (sql.startsWith("SELECT id,status,location_id,asset_owner_id FROM public.assets")) {
        return { rows: [{ id: "1", status, location_id: locationId, asset_owner_id: ownerId }], rowCount: 1 };
      }
      if (sql.startsWith("SELECT *,assigned_date::text")) {
        return { rows: current ? [current] : [], rowCount: current ? 1 : 0 };
      }
      if (sql.startsWith("SELECT id::text AS id, asset_code FROM public.assets")) {
        const rows = values[0].filter((value) => value !== "404").map((value) => ({ id: value, asset_code: `AMZAP26-NB-${value.padStart(3, "0")}` }));
        return { rows, rowCount: rows.length };
      }
      if (sql.startsWith("SELECT (CURRENT_TIMESTAMP")) return { rows: [{ today: "2026-10-01" }], rowCount: 1 };
      if (sql.startsWith("SELECT max(returned_date)")) return { rows: [{ date: latest }], rowCount: 1 };
      if (sql.startsWith("SELECT max(receipt_date)")) return { rows: [{ date: null }], rowCount: 1 };
      if (sql.startsWith("SELECT location.id")) return { rows: [{ id: "9", name: "IT Stock" }], rowCount: 1 };
      if (sql.startsWith("SELECT 1 FROM public.locations WHERE id=$1 AND is_stock")) {
        const found = stocks.includes(String(values[0]));
        return { rows: found ? [{}] : [], rowCount: found ? 1 : 0 };
      }
      if (sql.startsWith("SELECT id::text AS id, name FROM public.locations WHERE id=$1 AND is_stock")) {
        const found = stocks.includes(String(values[0]));
        return { rows: found ? [{ id: String(values[0]), name: `Stock ${values[0]}` }] : [], rowCount: found ? 1 : 0 };
      }
      if (sql.startsWith("SELECT l.id::text AS id, l.name")) {
        return { rows: categoryStock ? [categoryStock] : [], rowCount: categoryStock ? 1 : 0 };
      }
      if (sql.includes('FROM public."user"')) {
        return { rows: [{ id: "2", department_id: "3" }], rowCount: 1 };
      }
      if (sql.startsWith("SELECT id FROM public.locations")) return { rows: [{ id: "4" }], rowCount: 1 };
      if (sql.startsWith("SELECT id FROM public.departments")) return { rows: departmentActive ? [{ id: "5" }] : [], rowCount: departmentActive ? 1 : 0 };
      if (sql.startsWith("INSERT INTO public.asset_assignments")) {
        return { rows: [{ id: "10", asset_id: "1", assigned_to: "2" }], rowCount: 1 };
      }
      if (sql.startsWith("UPDATE ") || sql.startsWith("INSERT INTO public.asset_stock_receipts") || sql.startsWith("INSERT INTO public.asset_audit_logs")) {
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    release() { calls.push({ sql: "RELEASE" }); },
  };
  return { calls, connect: async () => client };
}

const assignment = {
  action: "assign",
  date: "2026-10-01",
  assignedTo: "2",
  locationId: "4",
  expectedAssignmentId: null,
};
const returned = {
  action: "return",
  date: "2026-10-01",
  expectedAssignmentId: "10",
  returnReason: "พนักงานลาออก",
  returnCondition: "ready",
};
const current = { id: "10", assigned_to: "2", assigned_date: "2026-09-20" };

test("new issue must start in IT stock and updates employee location", async () => {
  const pool = createPool();
  const result = await changeAssignment("1", assignment, "7", pool);
  assert.equal(result.id, "10");
  assert.ok(pool.calls.some((call) => call.sql.startsWith("UPDATE public.assets SET status='In Use'") && call.values[1] === "4" && call.values[2] === "2"));
  assert.ok(pool.calls.some((call) => call.sql.startsWith("INSERT INTO public.asset_audit_logs") && call.values[1] === "ISSUE"));
  assert.ok(pool.calls.some((call) => call.sql === "COMMIT"));
});

test("return records reason, condition and receiving IT account, then moves to stock and clears owner", async () => {
  const pool = createPool({ status: "In Use", locationId: "4", ownerId: "2", current });
  const result = await changeAssignment("1", returned, "7", pool);
  // คืนผู้ส่งคืนไว้ให้ Log การใช้งานบันทึกชื่อพนักงาน
  assert.deepEqual(result, { returned_by_user_id: "2", shared: false, stock_name: "IT Stock" });
  assert.ok(pool.calls.some((call) =>
    call.sql.startsWith("UPDATE public.assets SET status=$2") &&
    call.sql.includes("asset_owner_id=NULL") && call.values[1] === "In Stock" && call.values[2] === "9",
  ));
  assert.ok(pool.calls.some((call) =>
    call.sql.startsWith("INSERT INTO public.asset_stock_receipts") &&
    call.values[5] === "พนักงานลาออก" && call.values[6] === "7",
  ));
  const audit = pool.calls.find((call) => call.sql.startsWith("INSERT INTO public.asset_audit_logs"));
  assert.equal(audit.values[1], "RETURN");
  assert.equal(JSON.parse(audit.values[2]).asset_owner_id, "2");
  assert.equal(JSON.parse(audit.values[3]).asset_owner_id, null);
  assert.ok(pool.calls.some((call) => call.sql === "COMMIT"));
});

test("repair completion in IT stock records a result and becomes ready to issue", async () => {
  const pool = createPool({ status: "Repair", locationId: "9" });
  await changeAssignment("1", {
    action: "ready", date: "2026-10-01", expectedAssignmentId: null,
    readyReason: "เปลี่ยนแบตเตอรี่และทดสอบแล้ว",
  }, "7", pool);
  assert.ok(pool.calls.some((call) => call.sql.startsWith("UPDATE public.assets SET status='In Stock',asset_owner_id=NULL")));
  const audit = pool.calls.find((call) => call.sql.startsWith("INSERT INTO public.asset_audit_logs"));
  assert.equal(audit.values[1], "REPAIR_READY");
  assert.equal(JSON.parse(audit.values[3]).repair_result, "เปลี่ยนแบตเตอรี่และทดสอบแล้ว");
  assert.ok(pool.calls.some((call) => call.sql === "COMMIT"));
});

test("repair completion rejects missing result or an asset outside repair stock", async () => {
  await assert.rejects(changeAssignment("1", {
    action: "ready", date: "2026-10-01", expectedAssignmentId: null,
    readyReason: " ",
  }, "7", createPool({ status: "Repair" })), AssignmentError);
  const pool = createPool({ status: "In Use", locationId: "4", current });
  await assert.rejects(changeAssignment("1", {
    action: "ready", date: "2026-10-01", expectedAssignmentId: "10",
    readyReason: "เรียบร้อย",
  }, "7", pool), (error) => error instanceof AssignmentError && error.status === 409);
  assert.ok(pool.calls.some((call) => call.sql === "ROLLBACK"));
});

test("damaged return goes to Repair in IT stock", async () => {
  const pool = createPool({ status: "In Use", locationId: "4", current });
  await changeAssignment("1", { ...returned, returnCondition: "repair" }, "7", pool);
  assert.ok(pool.calls.some((call) =>
    call.sql.startsWith("UPDATE public.assets SET status=$2") &&
    call.values[1] === "Repair",
  ));
});

test("legacy return requires explicitly identified returner", async () => {
  const pool = createPool({ status: "In Use", locationId: "4" });
  await assert.rejects(
    changeAssignment("1", { ...returned, expectedAssignmentId: null }, "7", pool),
    (error) => error instanceof AssignmentError && error.message === "Invalid ID",
  );
  assert.ok(pool.calls.some((call) => call.sql === "ROLLBACK"));
  const valid = createPool({ status: "In Use", locationId: "4", ownerId: "157" });
  await changeAssignment("1", { ...returned, expectedAssignmentId: null, returnedByUserId: "2" }, "7", valid);
  assert.ok(valid.calls.some((call) => call.sql.startsWith("INSERT INTO public.asset_stock_receipts")));
  const audit = valid.calls.find((call) => call.sql.startsWith("INSERT INTO public.asset_audit_logs"));
  assert.equal(JSON.parse(audit.values[2]).asset_owner_id, "157");
  assert.equal(JSON.parse(audit.values[3]).returned_by_user_id, "2");
});

test("direct change is rejected before a transaction", async () => {
  const pool = createPool({ status: "In Use", locationId: "4", current });
  await assert.rejects(
    changeAssignment("1", { ...assignment, action: "change" }, "7", pool),
    (error) => error instanceof AssignmentError && error.message.includes("คลัง IT"),
  );
  assert.equal(pool.calls.length, 0);
});

test("issue outside IT stock is rejected", async () => {
  const pool = createPool({ locationId: "4" });
  await assert.rejects(
    changeAssignment("1", assignment, "7", pool),
    (error) => error instanceof AssignmentError && error.status === 409,
  );
  assert.ok(pool.calls.some((call) => call.sql === "ROLLBACK"));
});

test("return requires reason and condition", async () => {
  const pool = createPool({ status: "In Use", locationId: "4", current });
  await assert.rejects(changeAssignment("1", { ...returned, returnReason: " " }, "7", pool), AssignmentError);
  await assert.rejects(changeAssignment("1", { ...returned, returnCondition: null }, "7", pool), AssignmentError);
  assert.equal(pool.calls.length, 0);
});

test("stale return and future date are rejected", async () => {
  const stale = createPool({ status: "In Use", locationId: "4", current });
  await assert.rejects(
    changeAssignment("1", { ...returned, expectedAssignmentId: "11" }, "7", stale),
    (error) => error instanceof AssignmentError && error.status === 409,
  );
  const future = createPool({ status: "In Use", locationId: "4", current });
  await assert.rejects(
    changeAssignment("1", { ...returned, date: "2026-10-02" }, "7", future),
    (error) => error instanceof AssignmentError && error.message.includes("Future"),
  );
});

test("issue may be dated up to 30 days ahead but not further", async () => {
  await changeAssignment("1", { ...assignment, date: "2026-10-31" }, "7", createPool());
  await assert.rejects(
    changeAssignment("1", { ...assignment, date: "2026-11-01" }, "7", createPool()),
    (error) => error instanceof AssignmentError && error.message.includes("30"),
  );
});

test("an issue not yet handed over can be returned on its handover date only", async () => {
  const ahead = { ...current, assigned_date: "2026-10-05" };
  await changeAssignment("1", { ...returned, date: "2026-10-05" }, "7", createPool({ status: "In Use", locationId: "4", current: ahead }));
  await assert.rejects(
    changeAssignment("1", { ...returned, date: "2026-10-01" }, "7", createPool({ status: "In Use", locationId: "4", current: ahead })),
    (error) => error instanceof AssignmentError && error.message.includes("precede"),
  );
  await assert.rejects(
    changeAssignment("1", { ...returned, date: "2026-10-06" }, "7", createPool({ status: "In Use", locationId: "4", current: ahead })),
    (error) => error instanceof AssignmentError && error.message.includes("Future"),
  );
});

// Asset ส่วนกลาง (migration 040): มอบให้สถานที่ ไม่มีพนักงานผู้ถือ
const sharedInstall = { action: "assign", target: "shared", date: "2026-10-01", locationId: "4", departmentId: "5", expectedAssignmentId: null };

test("shared install needs no employee, keeps no owner and records the responsible department", async () => {
  const pool = createPool();
  await changeAssignment("1", sharedInstall, "7", pool);
  const insert = pool.calls.find((call) => call.sql.startsWith("INSERT INTO public.asset_assignments"));
  assert.deepEqual(insert.values.slice(1, 4), [null, "5", "4"]);
  assert.equal(insert.values[6], "shared");
  assert.equal(pool.calls.some((call) => call.sql.includes('FROM public."user"')), false);
  const update = pool.calls.find((call) => call.sql.startsWith("UPDATE public.assets SET status='In Use'"));
  assert.deepEqual(update.values, ["1", "4", null]);
  const audit = pool.calls.find((call) => call.sql.startsWith("INSERT INTO public.asset_audit_logs"));
  assert.equal(JSON.parse(audit.values[3]).assignment_type, "shared");
});

test("shared install works without a department but rejects an inactive one", async () => {
  const pool = createPool();
  await changeAssignment("1", { ...sharedInstall, departmentId: "" }, "7", pool);
  assert.equal(pool.calls.find((call) => call.sql.startsWith("INSERT INTO public.asset_assignments")).values[2], null);
  await assert.rejects(changeAssignment("1", sharedInstall, "7", createPool({ departmentActive: false })), /แผนก/);
});

test("shared install still requires a location outside IT stock and rejects unknown targets", async () => {
  await assert.rejects(changeAssignment("1", { ...sharedInstall, locationId: "9" }, "7", createPool()), /สถานที่ติดตั้ง/);
  await assert.rejects(changeAssignment("1", { ...sharedInstall, locationId: undefined }, "7", createPool()), AssignmentError);
  await assert.rejects(changeAssignment("1", { ...sharedInstall, target: "room" }, "7", createPool()), /ประเภทการมอบ/);
});

test("removing a shared asset returns it to stock with no employee returner", async () => {
  const pool = createPool({ status: "In Use", locationId: "4", current: { id: "11", assigned_to: null, assignment_type: "shared", assigned_date: "2026-09-20" } });
  const result = await changeAssignment("1", { ...returned, expectedAssignmentId: "11" }, "7", pool);
  assert.deepEqual(result, { returned_by_user_id: null, shared: true, stock_name: "IT Stock" });
  const receipt = pool.calls.find((call) => call.sql.includes("INSERT INTO public.asset_stock_receipts"));
  assert.equal(receipt.values[3], null);
});

test("multi-stock: issue from any stock room, never into a stock room", async () => {
  const fromWorkshop = createPool({ locationId: "12" });
  await changeAssignment("1", assignment, "7", fromWorkshop);
  assert.ok(fromWorkshop.calls.some((call) => call.sql === "COMMIT"));
  await assert.rejects(changeAssignment("1", { ...assignment, locationId: "12" }, "7", createPool()),
    (error) => error instanceof AssignmentError && /ไม่ใช่คลัง/.test(error.message));
  await assert.rejects(changeAssignment("1", assignment, "7", createPool({ locationId: "4" })),
    (error) => error instanceof AssignmentError && error.status === 409);
});

test("multi-stock: return goes to the chosen stock, else the category default stock", async () => {
  const chosen = createPool({ status: "In Use", locationId: "4", current });
  const result = await changeAssignment("1", { ...returned, returnLocationId: "12" }, "7", chosen);
  assert.equal(result.stock_name, "Stock 12");
  assert.ok(chosen.calls.some((call) => call.sql.startsWith("UPDATE public.assets SET status=$2") && call.values[2] === "12"));
  const receipt = chosen.calls.find((call) => call.sql.startsWith("INSERT INTO public.asset_stock_receipts"));
  assert.equal(receipt.values[7], "12");

  const byCategory = createPool({ status: "In Use", locationId: "4", current, categoryStock: { id: "12", name: "ห้องช่าง" } });
  assert.equal((await changeAssignment("1", returned, "7", byCategory)).stock_name, "ห้องช่าง");

  await assert.rejects(changeAssignment("1", { ...returned, returnLocationId: "4" }, "7",
    createPool({ status: "In Use", locationId: "4", current })), /คลังที่เลือกไม่ถูกต้อง/);
});

test("issueAssets assigns every piece in one transaction", async () => {
  const pool = createPool();
  const result = await issueAssets({ target: "employee", assetIds: ["7", "3"], assignedTo: "2", locationId: "4", date: "2026-10-01" }, "8", pool);
  assert.deepEqual(result.assignments.map((row) => row.asset_code), ["AMZAP26-NB-007", "AMZAP26-NB-003"]);
  assert.equal(pool.calls.filter((call) => call.sql === "BEGIN").length, 1);
  assert.equal(pool.calls.filter((call) => call.sql === "COMMIT").length, 1);
  assert.equal(pool.calls.filter((call) => String(call.sql).startsWith("INSERT INTO public.asset_assignments")).length, 2);
});

test("issueAssets rolls back everything and names the failing asset", async () => {
  const pool = createPool({ status: "In Use" });
  await assert.rejects(
    issueAssets({ target: "shared", assetIds: ["5"], locationId: "4", date: "2026-10-01" }, "8", pool),
    (error) => error instanceof AssignmentError && error.status === 409 && error.message.startsWith("AMZAP26-NB-005:"),
  );
  assert.ok(pool.calls.some((call) => call.sql === "ROLLBACK"));
  assert.ok(!pool.calls.some((call) => call.sql === "COMMIT"));
});

test("issueAssets validates target, count and duplicates before touching the DB", async () => {
  const pool = createPool();
  const base = { target: "employee", assignedTo: "2", locationId: "4", date: "2026-10-01" };
  await assert.rejects(issueAssets({ ...base, target: "x", assetIds: ["1"] }, "8", pool), /พนักงานหรือส่วนกลาง/);
  await assert.rejects(issueAssets({ ...base, assetIds: [] }, "8", pool), /อย่างน้อย 1/);
  await assert.rejects(issueAssets({ ...base, assetIds: ["1", "2", "3", "4", "5", "6", "7", "8"] }, "8", pool), /ไม่เกิน 7/);
  await assert.rejects(issueAssets({ ...base, assetIds: ["1", "1"] }, "8", pool), /ซ้ำ/);
  assert.equal(pool.calls.length, 0);
  await assert.rejects(issueAssets({ ...base, assetIds: ["404"] }, "8", pool), /ไม่พบในระบบ/);
});

test("returnAssets returns each piece to its own stock and condition", async () => {
  const pool = createPool({ status: "In Use", locationId: "4", current });
  const result = await returnAssets({
    date: "2026-10-01", reason: "เปลี่ยนเครื่อง",
    items: [{ assetId: "3", assignmentId: "10", condition: "repair", stockLocationId: "12" }],
  }, "8", pool);
  assert.deepEqual(result.items, [{ asset_id: "3", asset_code: "AMZAP26-NB-003", condition: "repair", stock_name: "Stock 12", shared: false, returned_by_user_id: "2" }]);
  const update = pool.calls.find((call) => String(call.sql).startsWith("UPDATE public.assets SET status=$2"));
  assert.deepEqual(update.values, ["3", "Repair", "12"]);
  assert.equal(pool.calls.filter((call) => call.sql === "COMMIT").length, 1);
});

test("returnAssets requires reason and rejects stale assignments with the asset code", async () => {
  const base = { date: "2026-10-01", reason: "คืน", items: [{ assetId: "3", assignmentId: "10", condition: "ready" }] };
  await assert.rejects(returnAssets({ ...base, reason: " " }, "8", createPool()), /เหตุผลการรับคืน/);
  await assert.rejects(returnAssets({ ...base, items: [] }, "8", createPool()), /อย่างน้อย 1/);
  await assert.rejects(returnAssets({ ...base, items: [{ ...base.items[0], condition: "lost" }] }, "8", createPool()), /สภาพเครื่อง/);
  const pool = createPool({ status: "In Use", locationId: "4", current: { ...current, id: "99" } });
  await assert.rejects(returnAssets(base, "8", pool), (error) => error.status === 409 && error.message.startsWith("AMZAP26-NB-003:"));
  assert.ok(pool.calls.some((call) => call.sql === "ROLLBACK"));
});
