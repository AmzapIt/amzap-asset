import { inventoryApi } from '@/lib/inventory-api';
import { getLicenseProductKey } from '@/lib/license-inventory';

export const runtime = 'nodejs';
// Product Keys are available only to Admin and IT Staff, never in list responses.
// Log บันทึกว่าใครเปิดดู Key ของ License ไหน แต่ไม่บันทึกตัว Key
export async function GET(_request, { params }) {
  const { id } = await params;
  return inventoryApi("license.key", async () => ({ productKey: await getLicenseProductKey(id) }),
    () => ({ category: 'license', action: 'เปิดดู Product Key', licenseId: id }));
}
