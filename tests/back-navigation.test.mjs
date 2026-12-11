import assert from "node:assert/strict";
import test from "node:test";
import { backTarget, nextNavStack, pageLabel, parseNavStack } from "../lib/back-navigation.js";

const visit = (stack, path, options) => nextNavStack(stack, { path, search: "" }, options);
const named = (stack, label) => [...stack.slice(0, -1), { ...stack.at(-1), label }];

test("back button names the page the user really came from", () => {
  let stack = named(visit([], "/assets"), "Assets");
  stack = visit(stack, "/assets/18");
  assert.deepEqual(backTarget(stack, "/assets/18"), { href: "/assets", label: "Assets", useHistory: true });

  // จากหน้าพนักงานเข้า Asset เดียวกัน ต้องกลับไปหน้าพนักงาน
  let fromUser = named(visit([], "/users/7"), "ทดสอบ ตัวอย่าง");
  fromUser = visit(fromUser, "/assets/18");
  assert.equal(backTarget(fromUser, "/assets/18").label, "ทดสอบ ตัวอย่าง");
});

test("browser back keeps history in step, but a saved edit going to the detail page does not", () => {
  let stack = named(visit([], "/assets"), "Assets");
  stack = named(visit(stack, "/assets/18"), "AMZAP26-NB-018");
  stack = visit(stack, "/assets/18/edit");
  assert.equal(backTarget(stack, "/assets/18/edit").label, "AMZAP26-NB-018");

  const pressedBack = visit(stack, "/assets/18", { popped: true });
  assert.deepEqual(backTarget(pressedBack, "/assets/18"), { href: "/assets", label: "Assets", useHistory: true });

  // บันทึกแล้วระบบพาไปหน้า Detail: ประวัติเบราว์เซอร์มีหน้า Edit คั่นอยู่ ต้องกดลิงก์แทน router.back()
  const saved = visit(stack, "/assets/18");
  assert.deepEqual(backTarget(saved, "/assets/18"), { href: "/assets", label: "Assets", useHistory: false });
});

test("pages opened directly fall back to their default, reloads do not add entries", () => {
  const direct = visit([], "/assets/18");
  assert.equal(backTarget(direct, "/assets/18"), null);
  assert.equal(visit(direct, "/assets/18").length, 1);
  assert.equal(backTarget(visit(direct, "/users"), "/assets/18"), null);
  assert.deepEqual(parseNavStack("not json"), []);
  assert.equal(visit([], "/x").length, 1);
  let long = [];
  for (let i = 0; i < 40; i++) long = visit(long, `/assets/${i}`);
  assert.equal(long.length, 30);
});

test("labels come from the page heading, trimmed, with menu names as a fallback", () => {
  assert.equal(pageLabel("  Users /\n Employees ", "/users"), "Users / Employees");
  assert.equal(pageLabel("ใบขอเบิก / เปลี่ยนทดแทนและคืนอุปกรณ์ RQ-2026-0001", "/x").length, 28);
  assert.equal(pageLabel("", "/assets"), "Assets");
  assert.equal(pageLabel("", "/asset-counts/5"), "ตรวจนับ Asset");
  assert.equal(pageLabel("", "/unknown"), "หน้าก่อน");
  assert.equal(backTarget(visit(visit([], "/assets"), "/assets/1"), "/assets/1").label, "Assets");
});
