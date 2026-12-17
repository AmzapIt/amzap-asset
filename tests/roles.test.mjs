import assert from "node:assert/strict";
import test from "node:test";
import {
  RoleError,
  createRole,
  deleteRole,
  listRoles,
  parseCreateRole,
  parseRoleName,
  parseUpdateRole,
  permissionDiff,
  updateRole,
} from "../lib/roles.js";
import { PERMISSION_KEYS } from "../lib/permissions.js";

function fakePool(handler) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, " ").trim();
      calls.push({ sql: normalized, params });
      return handler(normalized, params) ?? { rows: [] };
    },
    release() {},
  };
  return { calls, query: client.query, async connect() { return client; } };
}

const ran = (pool, start) => pool.calls.some((call) => call.sql.startsWith(start));

test("ชื่อ Role: ตัดช่องว่าง ห้ามว่าง ห้ามยาวเกิน ห้ามใช้ชื่อ Admin", () => {
  assert.equal(parseRoleName("  หัวหน้า   แผนก "), "หัวหน้า แผนก");
  assert.throws(() => parseRoleName("   "), RoleError);
  assert.throws(() => parseRoleName("x".repeat(51)), RoleError);
  assert.throws(() => parseRoleName("admin"), /สงวน/);
  assert.throws(() => parseRoleName("a\u0007b"), RoleError);
});

test("สิทธิ์: ไม่รู้จักหรือเป็นสิทธิ์เฉพาะ Admin ให้ไม่ได้ · ตัดซ้ำและเรียงตาม catalog", () => {
  assert.throws(() => parseCreateRole({ name: "A", permissions: ["asset.fly"] }), /ไม่รู้จัก/);
  assert.throws(() => parseCreateRole({ name: "A", permissions: ["account.manage"] }), /เฉพาะ Admin/);
  const input = parseCreateRole({ name: "A", permissions: ["report.export", "asset.view", "asset.view"] });
  assert.deepEqual(input.permissions, ["asset.view", "report.export"]);
  assert.throws(() => parseUpdateRole({}), /ไม่มีข้อมูล/);
});

test("listRoles: Admin ได้ทุกสิทธิ์ และตัดสิทธิ์ที่ไม่รู้จักออก", async () => {
  const pool = fakePool(() => ({ rows: [
    { id: "1", name: "Admin", permissions: [], is_system: true, account_count: 2, active_count: 2 },
    { id: "2", name: "IT Staff", permissions: ["asset.view", "old.key"], is_system: true, account_count: 0, active_count: 0 },
  ] }));
  const roles = await listRoles(pool);
  assert.deepEqual(roles[0].permissions, [...PERMISSION_KEYS]);
  assert.deepEqual(roles[1].permissions, ["asset.view"]);
});

test("createRole บันทึก role และสิทธิ์ใน transaction เดียว", async () => {
  const pool = fakePool((sql) => sql.startsWith("INSERT INTO public.roles") ? { rows: [{ id: "9", name: "หัวหน้า" }] } : null);
  const role = await createRole(pool, { name: "หัวหน้า", permissions: ["asset.view"] });
  assert.equal(role.id, "9");
  assert.ok(ran(pool, "BEGIN") && ran(pool, "COMMIT"));
  const insert = pool.calls.find((call) => call.sql.startsWith("INSERT INTO public.role_permissions"));
  assert.deepEqual(insert.params, ["9", ["asset.view"]]);
});

test("createRole ชื่อซ้ำ → 409", async () => {
  const pool = fakePool((sql) => {
    if (sql.startsWith("INSERT INTO public.roles")) throw Object.assign(new Error("dup"), { code: "23505" });
  });
  await assert.rejects(createRole(pool, { name: "IT Staff", permissions: [] }), (error) => error.status === 409);
  assert.ok(ran(pool, "ROLLBACK"));
});

const roleRow = (row) => (sql) => sql.startsWith("SELECT r.id::text, r.name") ? { rows: [row] } : null;

test("updateRole: Admin แก้ไม่ได้", async () => {
  const pool = fakePool(roleRow({ id: "1", name: "Admin", description: null, is_system: true, permissions: [] }));
  await assert.rejects(updateRole(pool, "1", { permissions: [] }), /Admin/);
  assert.equal(ran(pool, "DELETE FROM public.role_permissions"), false);
});

test("updateRole: เปลี่ยนสิทธิ์แทนที่ทั้งชุด และคืนค่าก่อน/หลังสำหรับ Log", async () => {
  const pool = fakePool(roleRow({ id: "2", name: "IT Staff", description: null, is_system: true, permissions: ["asset.view", "asset.edit"] }));
  const { before, after } = await updateRole(pool, "2", { permissions: ["asset.view", "employee.create"] });
  assert.ok(ran(pool, "DELETE FROM public.role_permissions"));
  assert.equal(ran(pool, "UPDATE public.roles"), false);
  assert.equal(permissionDiff(before.permissions, after.permissions), "+employee.create, -asset.edit");
});

test("updateRole: เปลี่ยนชื่อโดยไม่แตะสิทธิ์", async () => {
  const pool = fakePool(roleRow({ id: "2", name: "IT Staff", description: null, is_system: true, permissions: ["asset.view"] }));
  const { after } = await updateRole(pool, "2", { name: "ทีม IT" });
  assert.equal(after.name, "ทีม IT");
  assert.deepEqual(after.permissions, ["asset.view"]);
  assert.ok(ran(pool, "UPDATE public.roles"));
  assert.equal(ran(pool, "DELETE FROM public.role_permissions"), false);
});

test("deleteRole: role ระบบลบไม่ได้ · มีบัญชีใช้อยู่ลบไม่ได้ · ว่างแล้วลบได้", async () => {
  const system = fakePool((sql) => sql.startsWith("SELECT id::text, name, is_system") ? { rows: [{ id: "2", name: "IT Staff", is_system: true }] } : null);
  await assert.rejects(deleteRole(system, "2"), /ระบบ/);

  const used = fakePool((sql) => {
    if (sql.startsWith("SELECT id::text, name, is_system")) return { rows: [{ id: "5", name: "หัวหน้า", is_system: false }] };
    if (sql.startsWith("SELECT COUNT(*)")) return { rows: [{ count: 3 }] };
  });
  await assert.rejects(deleteRole(used, "5"), (error) => error.status === 409 && /3 บัญชี/.test(error.message));
  assert.equal(ran(used, "DELETE FROM public.roles"), false);

  const free = fakePool((sql) => {
    if (sql.startsWith("SELECT id::text, name, is_system")) return { rows: [{ id: "5", name: "หัวหน้า", is_system: false }] };
    if (sql.startsWith("SELECT COUNT(*)")) return { rows: [{ count: 0 }] };
  });
  assert.equal((await deleteRole(free, "5")).name, "หัวหน้า");
  assert.ok(ran(free, "DELETE FROM public.roles") && ran(free, "COMMIT"));
});

test("Role ID ไม่ถูกต้อง → 404", async () => {
  await assert.rejects(deleteRole(fakePool(() => null), "abc"), (error) => error.status === 404);
});
