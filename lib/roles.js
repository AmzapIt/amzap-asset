// =========================================================
// จัดการ Role และสิทธิ์ (Settings → Role และสิทธิ์ · ต้องมีสิทธิ์ account.manage)
//
// - Admin: สิทธิ์ครบเสมอ แก้ชื่อ แก้สิทธิ์ หรือลบไม่ได้
// - IT Staff / Read-only (role ระบบ): แก้สิทธิ์และชื่อได้ ลบไม่ได้
// - Role ที่สร้างเพิ่ม: แก้ได้ทุกอย่าง ลบได้เมื่อไม่มีบัญชีใช้อยู่
// - สิทธิ์เฉพาะ Admin (account.manage) ให้ role อื่นไม่ได้
// - เปลี่ยนชื่อ role: บัญชีที่ใช้ role นั้นเปลี่ยนตามอัตโนมัติ (FK ON UPDATE CASCADE)
// =========================================================

import { ADMIN_ONLY_PERMISSIONS, ADMIN_ROLE, PERMISSION_KEYS, isPermission } from "./permissions.js";

export class RoleError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const fail = (message, status = 400) => {
  throw new RoleError(message, status);
};

const ID = /^[1-9]\d{0,18}$/;

export function parseRoleId(value) {
  const text = typeof value === "string" ? value : "";
  if (!ID.test(text) || BigInt(text) > 9223372036854775807n) fail("ไม่พบ Role", 404);
  return text;
}

export function parseRoleName(value) {
  if (typeof value !== "string") fail("กรุณากรอกชื่อ Role");
  const name = value.replace(/\s+/g, " ").trim();
  if (!name) fail("กรุณากรอกชื่อ Role");
  if (name.length > 50) fail("ชื่อ Role ยาวได้ไม่เกิน 50 ตัวอักษร");
  if (/[\u0000-\u001f\u007f]/.test(name)) fail("ชื่อ Role มีตัวอักษรที่ใช้ไม่ได้");
  if (name.toLowerCase() === ADMIN_ROLE.toLowerCase()) fail("ชื่อ Admin สงวนไว้สำหรับ role ผู้ดูแลระบบ");
  return name;
}

export function parseDescription(value) {
  if (value == null) return null;
  if (typeof value !== "string") fail("คำอธิบายไม่ถูกต้อง");
  const text = value.trim();
  if (text.length > 200) fail("คำอธิบายยาวได้ไม่เกิน 200 ตัวอักษร");
  return text || null;
}

// คืนรายการสิทธิ์ที่ไม่ซ้ำ เรียงตามลำดับใน catalog
export function parsePermissionList(value) {
  if (!Array.isArray(value)) fail("รายการสิทธิ์ไม่ถูกต้อง");
  const wanted = new Set();
  for (const key of value) {
    if (typeof key !== "string" || !isPermission(key)) fail("มีสิทธิ์ที่ระบบไม่รู้จัก");
    if (ADMIN_ONLY_PERMISSIONS.includes(key)) fail("สิทธิ์จัดการบัญชีผู้ใช้ให้ได้เฉพาะ Admin");
    wanted.add(key);
  }
  return PERMISSION_KEYS.filter((key) => wanted.has(key));
}

function body(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("ข้อมูลคำขอไม่ถูกต้อง");
  return value;
}

export function parseCreateRole(value) {
  const input = body(value);
  return {
    name: parseRoleName(input.name),
    description: parseDescription(input.description),
    permissions: parsePermissionList(input.permissions ?? []),
  };
}

// ส่งเฉพาะช่องที่จะแก้ (name / description / permissions)
export function parseUpdateRole(value) {
  const input = body(value);
  const update = {};
  if ("name" in input) update.name = parseRoleName(input.name);
  if ("description" in input) update.description = parseDescription(input.description);
  if ("permissions" in input) update.permissions = parsePermissionList(input.permissions);
  if (!Object.keys(update).length) fail("ไม่มีข้อมูลที่จะแก้ไข");
  return update;
}

function databaseError(error) {
  if (error?.code === "23505") return new RoleError("มี Role ชื่อนี้อยู่แล้ว", 409);
  if (error?.code === "23503") return new RoleError("ยังมีบัญชีผู้ใช้ใช้ Role นี้อยู่ ย้ายบัญชีไป Role อื่นก่อน", 409);
  return error;
}

export async function listRoles(db) {
  const result = await db.query(
    `SELECT r.id::text, r.name, r.description, r.is_system,
            COALESCE((SELECT array_agg(rp.permission ORDER BY rp.permission)
                      FROM public.role_permissions rp WHERE rp.role_id = r.id), '{}') AS permissions,
            (SELECT COUNT(*)::int FROM public.app_accounts a WHERE a.role = r.name) AS account_count,
            (SELECT COUNT(*)::int FROM public.app_accounts a WHERE a.role = r.name AND a.is_active) AS active_count
     FROM public.roles r
     ORDER BY (r.name = $1) DESC, r.is_system DESC, r.created_at, r.id`,
    [ADMIN_ROLE],
  );
  return result.rows.map((row) => ({
    ...row,
    // Admin ได้ทุกสิทธิ์เสมอ (ไม่ได้เก็บในตาราง)
    permissions: row.name === ADMIN_ROLE ? [...PERMISSION_KEYS] : row.permissions.filter(isPermission),
  }));
}

async function writePermissions(client, roleId, permissions) {
  await client.query("DELETE FROM public.role_permissions WHERE role_id = $1", [roleId]);
  if (permissions.length) {
    await client.query(
      `INSERT INTO public.role_permissions (role_id, permission)
       SELECT $1, unnest($2::varchar[])`,
      [roleId, permissions],
    );
  }
}

async function inTransaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw databaseError(error);
  } finally {
    client.release();
  }
}

export async function createRole(pool, value) {
  const input = parseCreateRole(value);
  return inTransaction(pool, async (client) => {
    const role = (await client.query(
      `INSERT INTO public.roles (name, description, is_system)
       VALUES ($1, $2, false)
       RETURNING id::text, name`,
      [input.name, input.description],
    )).rows[0];
    await writePermissions(client, role.id, input.permissions);
    return { ...role, permissions: input.permissions };
  });
}

// คืน { before, after } สำหรับเขียน Log
export async function updateRole(pool, id, value) {
  const roleId = parseRoleId(id);
  const update = parseUpdateRole(value);
  return inTransaction(pool, async (client) => {
    const current = (await client.query(
      `SELECT r.id::text, r.name, r.description, r.is_system,
              COALESCE((SELECT array_agg(rp.permission) FROM public.role_permissions rp WHERE rp.role_id = r.id), '{}') AS permissions
       FROM public.roles r WHERE r.id = $1 FOR UPDATE`,
      [roleId],
    )).rows[0];
    if (!current) fail("ไม่พบ Role", 404);
    if (current.name === ADMIN_ROLE) fail("Role Admin มีสิทธิ์ครบเสมอ แก้ไขไม่ได้");

    const name = update.name ?? current.name;
    const description = "description" in update ? update.description : current.description;
    if (name !== current.name || description !== current.description) {
      await client.query("UPDATE public.roles SET name = $2, description = $3 WHERE id = $1", [roleId, name, description]);
    }
    if (update.permissions) await writePermissions(client, roleId, update.permissions);
    return {
      before: current,
      after: { id: roleId, name, description, permissions: update.permissions ?? current.permissions },
    };
  });
}

export async function deleteRole(pool, id) {
  const roleId = parseRoleId(id);
  return inTransaction(pool, async (client) => {
    const role = (await client.query(
      "SELECT id::text, name, is_system FROM public.roles WHERE id = $1 FOR UPDATE",
      [roleId],
    )).rows[0];
    if (!role) fail("ไม่พบ Role", 404);
    if (role.is_system) fail("Role ของระบบลบไม่ได้");
    const used = (await client.query(
      "SELECT COUNT(*)::int AS count FROM public.app_accounts WHERE role = $1",
      [role.name],
    )).rows[0].count;
    if (used) fail(`ยังมีบัญชีผู้ใช้ ${used} บัญชีใช้ Role นี้อยู่ ย้ายบัญชีไป Role อื่นก่อน`, 409);
    await client.query("DELETE FROM public.roles WHERE id = $1", [roleId]);
    return role;
  });
}

// สรุปสิทธิ์ที่เปลี่ยน สำหรับ Log: "+asset.receive, -asset.edit"
export function permissionDiff(before = [], after = []) {
  const old = new Set(before);
  const next = new Set(after);
  return [
    ...after.filter((key) => !old.has(key)).map((key) => `+${key}`),
    ...before.filter((key) => !next.has(key)).map((key) => `-${key}`),
  ].join(", ");
}
