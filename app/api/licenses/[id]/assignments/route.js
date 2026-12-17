import { inventoryApi } from '@/lib/inventory-api';
import { assignLicense } from '@/lib/license-inventory';

export const runtime = 'nodejs';
export async function POST(request, { params }) {
  const { id } = await params;
  let body;
  return inventoryApi("license.manage", async account => ({ result: await assignLicense(id, body = await request.json(), account.id) }),
    () => ({ category: 'license', action: 'จ่ายสิทธิ์ License', licenseId: id,
      employeeId: body?.target_type === 'user' ? body.target_id : null,
      detail: body?.target_type === 'asset' ? `ให้ Asset #${body.target_id}` : null }));
}
