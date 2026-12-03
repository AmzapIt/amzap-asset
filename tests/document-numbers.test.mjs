import assert from "node:assert/strict";
import test from "node:test";
import { documentYear, formatDocumentNumber, issueNumberedDocument, nextDocumentNumber, requisitionNumber } from "../lib/document-numbers.js";
import { decodeLogCursor, encodeLogCursor, parseLogFilters } from "../lib/activity-log.js";
import { returnFormDefinition } from "../lib/export-files.js";
import { handoverFilename, returnFormFilename } from "../lib/export-filename.js";

test("document numbers use prefix-year-sequence with at least four digits", () => {
  assert.equal(formatDocumentNumber("REQ", 2026, 1), "REQ-2026-0001");
  assert.equal(formatDocumentNumber("HO", 2026, 123), "HO-2026-0123");
  assert.equal(formatDocumentNumber("RT", 2027, 12345), "RT-2027-12345");
  for (const [prefix, year, seq] of [["XX", 2026, 1], ["REQ", 1999, 1], ["REQ", 2026, 0], ["REQ", 2026, 1.5]]) {
    assert.throws(() => formatDocumentNumber(prefix, year, seq));
  }
});

test("the document year follows Bangkok time, so a new sequence starts at Thai midnight", () => {
  assert.equal(documentYear(new Date("2026-12-31T16:59:59Z")), 2026);
  assert.equal(documentYear(new Date("2026-12-31T17:00:00Z")), 2027);
});

test("requisitions show the stored number and fall back to the legacy format", () => {
  assert.equal(requisitionNumber({ id: "7", document_no: "REQ-2026-0003" }), "REQ-2026-0003");
  assert.equal(requisitionNumber({ id: "42" }), "REQ-000042");
});

function fakePool({ recent = null, failRender = false } = {}) {
  const calls = [];
  let counter = 0;
  const client = {
    async query(sql, params = []) {
      const text = sql.replace(/\s+/g, " ").trim();
      calls.push(text);
      if (text.startsWith("INSERT INTO public.document_counters")) return { rows: [{ last_no: ++counter }] };
      if (text.startsWith("SELECT document_no FROM public.issued_documents")) return { rows: recent ? [{ document_no: recent }] : [] };
      if (text.startsWith("INSERT INTO public.issued_documents")) calls.push(["log", params]);
      return { rows: [] };
    },
    release() { calls.push("RELEASE"); },
  };
  return { calls, failRender, async connect() { return client; } };
}

test("next number increments the yearly counter inside the caller's transaction", async () => {
  const pool = fakePool();
  const client = await pool.connect();
  const year = documentYear();
  assert.equal(await nextDocumentNumber(client, "REQ"), `REQ-${year}-0001`);
  assert.equal(await nextDocumentNumber(client, "REQ"), `REQ-${year}-0002`);
});

test("issuing a form logs it, renders with the number and commits", async () => {
  const pool = fakePool();
  const { documentNo, result } = await issueNumberedDocument(pool, "HO",
    { userId: "5", userName: "สมชาย", assets: [{ id: "9", asset_code: "AMZAP26-NB-001" }], accountId: "1", details: { kind: "พนักงานใหม่" } },
    async (number) => `pdf:${number}`);
  assert.equal(documentNo, `HO-${documentYear()}-0001`);
  assert.equal(result, `pdf:${documentNo}`);
  const log = pool.calls.find((call) => Array.isArray(call) && call[0] === "log")[1];
  assert.deepEqual(log.slice(0, 6), ["HO", documentNo, "5", "สมชาย", ["9"], ["AMZAP26-NB-001"]]);
  assert.ok(pool.calls.includes("COMMIT"));
});

test("reopening the same form within the reprint window reuses its number", async () => {
  const pool = fakePool({ recent: "RT-2026-0007" });
  const { documentNo, reused } = await issueNumberedDocument(pool, "RT", { userId: "5", assets: [] }, async () => "pdf");
  assert.equal(documentNo, "RT-2026-0007");
  assert.equal(reused, true);
  assert.equal(pool.calls.some((call) => typeof call === "string" && call.startsWith("INSERT")), false);
});

test("a failed render rolls back so no number or log is kept", async () => {
  const pool = fakePool();
  await assert.rejects(issueNumberedDocument(pool, "RT", { userId: "5" }, async () => { throw new Error("pdf failed"); }), /pdf failed/);
  assert.ok(pool.calls.includes("ROLLBACK"));
  assert.equal(pool.calls.includes("COMMIT"), false);
  assert.equal(pool.calls.at(-1), "RELEASE");
});

test("only handover and return forms can be issued with a number", async () => {
  await assert.rejects(issueNumberedDocument(fakePool(), "REQ", {}, async () => "x"));
});

test("log filters drop invalid values and keep valid ones", () => {
  assert.deepEqual(parseLogFilters({ cat: "asset", from: "2026-12-01", to: "2026-11-01", q: "  NB  " }),
    { category: "asset", from: "2026-11-01", to: "2026-12-01", search: "NB", cursor: null });
  assert.deepEqual(parseLogFilters({ cat: "evil", from: "2026-02-30", to: ["x"], q: 5 }),
    { category: "", from: "", to: "", search: "", cursor: null });
  assert.equal(parseLogFilters({ q: "a".repeat(300) }).search.length, 100);
});

test("log cursors round-trip and reject tampered values", () => {
  const cursor = encodeLogCursor({ cursor_time: "2026-12-03T01:02:03.000000Z", id: "42" });
  assert.deepEqual(decodeLogCursor(cursor), { time: "2026-12-03T01:02:03.000000Z", id: "42" });
  for (const bad of ["not-base64", Buffer.from('{"time":"x","id":"1"}').toString("base64url"),
    Buffer.from('{"time":"2026-12-03T00:00:00Z","id":"1;DROP"}').toString("base64url")]) {
    assert.equal(decodeLogCursor(bad), null);
  }
});

test("the return form prints its document number and the filenames carry it", () => {
  const employee = { full_name: "สมชาย ใจดี", nickname: "บอย" };
  const text = JSON.stringify(returnFormDefinition(employee, [], [], "", "RT-2026-0001"));
  assert.ok(text.includes("เลขที่เอกสาร: RT-2026-0001"));
  assert.ok(returnFormFilename(employee, "RT-2026-0001").startsWith("AMZAP-RT-2026-0001-ใบคืนทรัพย์สิน-"));
  assert.ok(handoverFilename(employee, "HO-2026-0002").startsWith("AMZAP-HO-2026-0002-"));
  assert.equal(handoverFilename(employee), handoverFilename(employee, ""));
});
