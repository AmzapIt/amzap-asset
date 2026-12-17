import { inventoryApi } from '@/lib/inventory-api';
import { updateLicense } from '@/lib/license-inventory';

export const runtime = 'nodejs';
export async function PATCH(request, { params }) {
  const { id } = await params;
  let keyNote = null;
  return inventoryApi("license.manage", async account => {
    const body = await request.json();
    keyNote = typeof body?.product_key === 'string' && body.product_key.trim() ? 'เปลี่ยน Product Key'
      : body?.clear_product_key === true ? 'ลบ Product Key' : null;
    return { result: await updateLicense(id, body, account.id) };
  }, () => ({ category: 'license', action: 'แก้ไข License', licenseId: id, detail: keyNote }));
}
