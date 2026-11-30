import assert from "node:assert/strict";
import test from "node:test";
import { searchEmployees } from "../lib/employee-search.js";

const employees = [
  { id: 1, employee_code: "AMZ-101", full_name: "สมชาย ใจดี", nickname: "บอย" },
  { id: 2, employee_code: "AMZ-102", full_name: "Suda Saelim", nickname: "May" },
];

test("employee picker searches full name, nickname, and employee code", () => {
  assert.deepEqual(searchEmployees(employees, "สมชาย").map((user) => user.id), [1]);
  assert.deepEqual(searchEmployees(employees, "บอย").map((user) => user.id), [1]);
  assert.deepEqual(searchEmployees(employees, "amz-102").map((user) => user.id), [2]);
  assert.deepEqual(searchEmployees(employees, "suda may").map((user) => user.id), [2]);
});

test("employee picker keeps the full list before searching", () => {
  assert.equal(searchEmployees(employees, "  "), employees);
  assert.deepEqual(searchEmployees(employees, "unknown"), []);
});

test("employee picker groups by company in Amzap, Memo, other order without codes", async () => {
  const { groupEmployeesByCompany } = await import("../lib/user-display.js");
  const groups = groupEmployeesByCompany([
    { id: 1, full_name: "A", location_name: "Memorize" },
    { id: 2, full_name: "B", location_name: "Amzap โรงงาน 1" },
    { id: 3, full_name: "C", location_name: null },
    { id: 4, full_name: "D", location_name: "Amzap" },
  ]);
  assert.deepEqual(groups.map((g) => [g.company, g.users.map((u) => u.id)]), [["Amzap", [2, 4]], ["Memo", [1]], ["อื่นๆ", [3]]]);
});

test("the unassigned option stays first with no company heading", async () => {
  const { groupEmployeesByCompany } = await import("../lib/user-display.js");
  const groups = groupEmployeesByCompany([{ id: 2, full_name: "B", location_name: "Amzap" }, { id: "unassigned", full_name: "ยังไม่มีผู้ครอบครอง" }]);
  assert.deepEqual(groups.map((g) => g.company), ["", "Amzap"]);
});
