import { auth } from '@/auth';
import { query } from '@/lib/db';
import { redirect } from 'next/navigation';
import { AssetWorkflowError } from './asset-scan.js';
import { logActivity } from './activity-log.js';
import { loadAccountPermissions } from './permissions.js';

// permission (ถ้าระบุ): ชื่อสิทธิ์ที่ต้องมี ไม่มี → 403
export async function workflowAccount(permission = null) {
  const session = await auth();
  if (!session?.user?.id) throw new AssetWorkflowError('กรุณาเข้าสู่ระบบ', 401);
  const account = await loadAccountPermissions({ query }, session.user.id);
  if (!account?.is_active) throw new AssetWorkflowError('บัญชีไม่สามารถเข้าใช้งานได้', 403);
  if (account.must_change_password) throw new AssetWorkflowError('กรุณาเปลี่ยนรหัสผ่านก่อนใช้งาน', 403);
  if (permission && !account.can(permission)) throw new AssetWorkflowError('บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้', 403);
  return account;
}

// หน้าเว็บ: ยังไม่ล็อกอิน → /login · ต้องเปลี่ยนรหัสผ่าน → /account/password
// permission (ถ้าระบุ): ไม่มีสิทธิ์ → กลับ Dashboard · ส่ง array = มีข้อใดข้อหนึ่งก็พอ
export async function workflowPageAccount(permission = null) {
  let account;
  try { account = await workflowAccount(); }
  catch (error) {
    if (error instanceof AssetWorkflowError) redirect(error.message.includes('เปลี่ยนรหัสผ่าน') ? '/account/password' : '/login');
    throw error;
  }
  const required = [permission].flat().filter(Boolean);
  if (required.length && !required.some((key) => account.can(key))) redirect('/');
  return account;
}

// describe(result, account) → entry ของ Log การใช้งาน (หรือ null) บันทึกหลังทำรายการสำเร็จเท่านั้น
export async function writeActivity(describe, result, accountId) {
  if (!describe) return;
  try {
    const entries = [await describe(result)].flat().filter(Boolean);
    for (const entry of entries) await logActivity({ ...entry, accountId });
  } catch (error) {
    console.error('Activity log describe failed', error);
  }
}

// permission: ชื่อสิทธิ์ที่ต้องมี (lib/permissions.js) หรือ null = แค่ล็อกอิน
export async function assetWorkflowApi(permission, handler, describe = null) {
  try {
    const account = await workflowAccount();
    if (permission && !account.can(permission)) throw new AssetWorkflowError('บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้', 403);
    const result = await handler(account);
    await writeActivity(describe, result, account.id);
    return Response.json({ success: true, ...result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof AssetWorkflowError) return Response.json({ success: false, error: error.message }, { status: error.status });
    if (error instanceof SyntaxError) return Response.json({ success: false, error: 'ข้อมูลคำขอไม่ถูกต้อง' }, { status: 400 });
    console.error('Asset workflow request failed:', error);
    return Response.json({ success: false, error: ['42P01','42703'].includes(error.code)
      ? 'ระบบส่วนนี้ยังไม่พร้อม กรุณาให้ IT อัปเดตฐานข้อมูลเวอร์ชันล่าสุด'
      : 'ไม่สามารถดำเนินการได้ กรุณาลองใหม่' }, { status: 503 });
  }
}
