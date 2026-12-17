import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ADMIN_ONLY_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
  hasPermission,
  isPermission,
  loadAccountPermissions,
  resolvePermissions,
} from "../lib/permissions.js";

// สิทธิ์เดิมก่อนมีระบบ Permission — ค่าเริ่มต้นต้องเท่าเดิมทุกข้อ
const LEGACY_IT_STAFF = [
  "asset.view", "asset.receive", "asset.edit", "asset.dispose", "asset.issue", "asset.return",
  "accessory.view", "accessory.manage", "license.view", "license.manage", "license.key",
  "employee.view", "offboarding.process", "label.print", "count.view", "count.manage",
  "verification.view", "verification.manage", "requisition.manage", "report.export", "master.manage",
];
const LEGACY_READ_ONLY = [
  "asset.view", "accessory.view", "license.view", "employee.view", "count.view",
  "verification.view", "report.export",
];

test("ค่าเริ่มต้นของ IT Staff และ Read-only เท่ากับสิทธิ์เดิม", () => {
  assert.deepEqual([...DEFAULT_ROLE_PERMISSIONS["IT Staff"]].sort(), [...LEGACY_IT_STAFF].sort());
  assert.deepEqual([...DEFAULT_ROLE_PERMISSIONS["Read-only"]].sort(), [...LEGACY_READ_ONLY].sort());
});

test("Admin ได้ทุกสิทธิ์เสมอ แม้ตารางไม่ได้ให้", () => {
  const admin = resolvePermissions("Admin", []);
  assert.equal(admin.size, PERMISSION_KEYS.length);
  assert.ok(hasPermission(admin, "account.manage"));
});

test("role อื่นได้เฉพาะสิทธิ์ที่ติ๊ก และให้สิทธิ์ Admin-only ไม่ได้", () => {
  const perms = resolvePermissions("HR", ["employee.create", "account.manage", "unknown.key"]);
  assert.deepEqual([...perms], ["employee.create"]);
  for (const key of ADMIN_ONLY_PERMISSIONS) assert.ok(!resolvePermissions("IT Staff", PERMISSION_KEYS).has(key));
});

test("ไม่มีตาราง (null) ใช้ค่าเริ่มต้น · role ไม่รู้จักไม่มีสิทธิ์", () => {
  assert.ok(resolvePermissions("IT Staff", null).has("asset.issue"));
  assert.equal(resolvePermissions("Ghost", null).size, 0);
});

test("ชื่อสิทธิ์ที่ไม่มีในรายการ ถือเป็นบั๊ก", () => {
  assert.throws(() => hasPermission(new Set(), "asset.fly"), /Unknown permission/);
});

test("loadAccountPermissions: ใช้สิทธิ์จากตาราง · role ไม่อยู่ในตาราง = ไม่มีสิทธิ์", async () => {
  const db = (row) => ({ query: async () => ({ rows: row ? [row] : [] }) });
  const base = { id: "4", is_active: true, must_change_password: false };
  const hr = await loadAccountPermissions(db({ ...base, role: "HR", role_found: true, granted: ["employee.view"] }), "4");
  assert.ok(hr.can("employee.view"));
  assert.ok(!hr.can("asset.issue"));
  const ghost = await loadAccountPermissions(db({ ...base, role: "Ghost", role_found: false, granted: [] }), "4");
  assert.ok(!ghost.can("asset.view"));
  assert.equal(await loadAccountPermissions(db(null), "4"), null);
});

test("loadAccountPermissions: ยังไม่ได้รัน migration → ใช้สิทธิ์เดิมตาม role", async () => {
  let calls = 0;
  const db = { query: async () => {
    calls += 1;
    if (calls === 1) throw Object.assign(new Error("missing"), { code: "42P01" });
    return { rows: [{ id: "2", role: "Read-only", is_active: true, must_change_password: false }] };
  } };
  const account = await loadAccountPermissions(db, "2");
  assert.ok(account.can("asset.view"));
  assert.ok(!account.can("asset.edit"));
});

// ---------------------------------------------------------
// ทุก API ต้องตรวจสิทธิ์ ยกเว้นรายการที่ต้องแค่ล็อกอิน (proxy บังคับล็อกอินแล้ว)
// ---------------------------------------------------------
const LOGIN_ONLY = new Set([
  "account/password POST", // เปลี่ยนรหัสผ่านของตัวเอง
  "assets/latest-code GET",
  "asset-registration-sites GET",
  "master/[kind] GET", // ตัวเลือกในฟอร์ม
  "settings/asset-subtypes GET",
  "settings/machine-specs GET",
  "users/active GET", // รายชื่อในตัวเลือกพนักงาน
]);

const GUARD = /(requirePermission\(\s*request\s*,\s*|assetWorkflowApi\(\s*|inventoryApi\(\s*|accessoryApi\(\s*request\s*,\s*|workflowAccount\(\s*)(?:"([a-z.]+)"|'([a-z.]+)'|null|\(?\[)/g;

function routeFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return entry.name === "route.js" ? [full] : [];
  });
}

function topLevelFunctions(source) {
  const parts = source.split(/(?=^(?:export )?(?:async )?function [A-Za-z]+)/m);
  return parts.map((part) => ({
    name: part.match(/^(?:export )?(?:async )?function ([A-Za-z]+)/)?.[1],
    exported: part.startsWith("export"),
    body: part,
  })).filter((fn) => fn.name);
}

test("ทุก API method มีการตรวจสิทธิ์ด้วยชื่อสิทธิ์ที่ถูกต้อง", () => {
  const missing = [];
  const badKeys = [];
  const files = routeFiles("app/api");
  assert.ok(files.length > 50);
  for (const file of files) {
    const route = path.relative("app/api", path.dirname(file)).replace(/\\/g, "/");
    const source = fs.readFileSync(file, "utf8");
    assert.ok(!/requireWrite/.test(source.replace(/\/\/.*$/gm, "")), `${route} ยังใช้ requireWrite`);
    const fns = topLevelFunctions(source);
    for (const fn of fns.filter((f) => f.exported && /^[A-Z]+$/.test(f.name))) {
      // รวม helper ในไฟล์เดียวกันที่ method เรียกใช้
      const helpers = fns.filter((f) => !f.exported && new RegExp(`\\b${f.name}\\(`).test(fn.body));
      const text = [fn.body, ...helpers.map((h) => h.body)].join("\n");
      const keys = [...text.matchAll(GUARD)];
      const id = `${route} ${fn.name}`;
      for (const match of keys) {
        const key = match[2] || match[3];
        if (key && !isPermission(key)) badKeys.push(`${id}: ${key}`);
      }
      const hasKey = keys.some((m) => m[2] || m[3]) || /\["return", "ready"\]/.test(text);
      if (!hasKey && !LOGIN_ONLY.has(id)) missing.push(id);
    }
  }
  assert.deepEqual(badKeys, [], "ชื่อสิทธิ์ไม่ถูกต้อง");
  assert.deepEqual(missing, [], "API ที่ยังไม่ตรวจสิทธิ์");
});

function sourceFiles(dir, match) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "api" ? [] : sourceFiles(full, match);
    return match(entry.name) ? [full] : [];
  });
}

// หน้าที่ไม่ต้องตรวจสิทธิ์: หน้าล็อกอิน และเปลี่ยนรหัสผ่านตัวเอง (ตรวจล็อกอินเองในหน้า)
const PUBLIC_PAGES = new Set(["login", "account/password"]);

test("ทุกหน้าเว็บตรวจสิทธิ์ฝั่ง Server (ยกเว้นหน้าที่ redirect อย่างเดียว)", () => {
  const missing = [];
  for (const file of sourceFiles("app", (name) => name === "page.js")) {
    const page = path.relative("app", path.dirname(file)).replace(/\\/g, "/");
    const source = fs.readFileSync(file, "utf8");
    if (PUBLIC_PAGES.has(page)) continue;
    assert.ok(!/^["']use client["']/m.test(source), `${page}/page.js เป็น Client Component ตรวจสิทธิ์ฝั่ง Server ไม่ได้`);
    const redirectOnly = /redirect\(/.test(source) && !/return\s*\(?\s*</.test(source);
    if (!redirectOnly && !/workflowPageAccount\(/.test(source)) missing.push(page || "/");
  }
  assert.deepEqual(missing, [], "หน้าที่ยังไม่ตรวจสิทธิ์");
});

test("ชื่อสิทธิ์ที่ใช้ในหน้าเว็บและเมนูสะกดถูกทุกจุด", () => {
  const bad = [];
  const pattern = /(?:\.can\(|workflowPageAccount\(|perm: )(\[[^\]]*\]|["'][^"']+["'])/g;
  for (const file of sourceFiles("app", (name) => /\.(js|tsx)$/.test(name))) {
    const source = fs.readFileSync(file, "utf8");
    for (const match of source.matchAll(pattern)) {
      for (const key of match[1].match(/["'][^"']+["']/g) ?? []) {
        if (!isPermission(key.slice(1, -1))) bad.push(`${file}: ${key}`);
      }
    }
  }
  // แท็บ Settings เก็บสิทธิ์เป็นช่องที่ 3
  const settings = fs.readFileSync("app/settings/SettingsNav.js", "utf8");
  for (const match of settings.matchAll(/\["\w+", "[^"]+", "([^"]+)"\]/g)) {
    if (!isPermission(match[1])) bad.push(`SettingsNav: ${match[1]}`);
  }
  assert.deepEqual(bad, []);
});
