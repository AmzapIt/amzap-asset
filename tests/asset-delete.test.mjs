import test from "node:test";
import assert from "node:assert/strict";
import { AssetDeleteError, deleteAsset, deleteBlockers, parseDeleteRequest } from "../lib/asset-delete.js";

const asset = { id: "5", asset_code: "NB-0005", asset_name: "Notebook", serial_number: "SN1" };
const body = { reason: "บันทึกซ้ำ", confirmCode: "NB-0005" };

function fakePool({ found = asset, blockers = { open_assignment: 0, in_use: 0 }, failOn } = {}) {
  const calls = [];
  const client = {
    async query(sql, values) {
      const head = sql.trim().replace(/\s+/g, " ");
      calls.push({ head, values });
      if (failOn && head.startsWith(failOn)) throw Object.assign(new Error("fk"), { code: "23503" });
      if (head.includes("FOR UPDATE")) return { rows: found ? [found] : [] };
      if (head.includes("open_assignment")) return { rows: [blockers] };
      if (head.startsWith("SELECT to_jsonb(a)")) return { rows: [{ row: { id: 5, asset_code: "NB-0005" } }] };
      if (head.startsWith("INSERT INTO public.deleted_assets")) return { rows: [{ id: "77" }] };
      return { rows: [] };
    },
    release() { calls.push({ head: "release" }); },
  };
  return { pool: { connect: async () => client }, calls };
}

const heads = (calls) => calls.map((c) => c.head);

test("ลบไม่ได้เฉพาะเครื่องที่มีคนถืออยู่", () => {
  assert.deepEqual(deleteBlockers({ open_assignment: 0, in_use: 0 }), []);
  assert.deepEqual(deleteBlockers({ open_assignment: 1, in_use: 1 }).map((b) => b.key), ["open_assignment", "in_use"]);
});

test("ต้องมีเหตุผลและพิมพ์รหัสยืนยันตรง", () => {
  assert.equal(parseDeleteRequest({ reason: "  ซ้ำ ", confirmCode: "NB-0005" }, asset), "ซ้ำ");
  assert.throws(() => parseDeleteRequest({ reason: "", confirmCode: "NB-0005" }, asset), /เหตุผล/);
  assert.throws(() => parseDeleteRequest({ reason: "ซ้ำ", confirmCode: "NB-0006" }, asset), /ไม่ตรง/);
  assert.throws(() => parseDeleteRequest({ reason: "x".repeat(501), confirmCode: "NB-0005" }, asset), /500/);
});

test("ลบสำเร็จ: เก็บสำเนาก่อน ลบตารางลูกก่อน Asset และ commit ครั้งเดียว", async () => {
  const { pool, calls } = fakePool();
  const result = await deleteAsset(pool, "5", body, "3");
  assert.equal(result.archiveId, "77");
  assert.equal(result.reason, "บันทึกซ้ำ");

  const h = heads(calls);
  const insert = h.findIndex((x) => x.startsWith("INSERT INTO public.deleted_assets"));
  const firstDelete = h.findIndex((x) => x.startsWith("DELETE"));
  const assetDelete = h.indexOf("DELETE FROM public.assets WHERE id=$1");
  assert.ok(insert > 0 && insert < firstDelete, "snapshot ต้องบันทึกก่อนลบ");
  assert.equal(assetDelete, h.lastIndexOf(h.filter((x) => x.startsWith("DELETE")).at(-1)), "ลบ Asset เป็นขั้นสุดท้าย");
  assert.deepEqual([h[0], h.at(-2), h.at(-1)], ["BEGIN", "COMMIT", "release"]);

  const snapshot = JSON.parse(calls[insert].values[5]);
  assert.equal(snapshot.asset.asset_code, "NB-0005");
  assert.ok(Array.isArray(snapshot.asset_assignments) && Array.isArray(snapshot.license_events));
  assert.equal(calls[insert].values[6], "3");
});

test("มีคนถืออยู่ → 409 ไม่เก็บสำเนาและไม่ลบ", async () => {
  const { pool, calls } = fakePool({ blockers: { open_assignment: 1, in_use: 1 } });
  await assert.rejects(deleteAsset(pool, "5", body, "3"), (error) => {
    assert.ok(error instanceof AssetDeleteError);
    assert.equal(error.status, 409);
    return true;
  });
  assert.ok(!heads(calls).some((x) => x.startsWith("DELETE") || x.startsWith("INSERT")));
  assert.ok(heads(calls).includes("ROLLBACK"));
});

test("รหัสยืนยันผิด → 400 ไม่ลบ", async () => {
  const { pool, calls } = fakePool();
  await assert.rejects(deleteAsset(pool, "5", { reason: "ซ้ำ", confirmCode: "X" }, "3"), (e) => e.status === 400);
  assert.ok(!heads(calls).some((x) => x.startsWith("DELETE")));
});

test("ติด foreign key ระหว่างลบ → rollback และแจ้ง 409", async () => {
  const { pool, calls } = fakePool({ failOn: "DELETE FROM public.assets" });
  await assert.rejects(deleteAsset(pool, "5", body, "3"), (e) => e.status === 409);
  assert.ok(heads(calls).includes("ROLLBACK"));
  assert.ok(!heads(calls).includes("COMMIT"));
});

test("ไม่พบ Asset → 404", async () => {
  const { pool } = fakePool({ found: null });
  await assert.rejects(deleteAsset(pool, "99", body, "3"), (e) => e.status === 404);
});
