import { inventoryApi } from '@/lib/inventory-api';
import { releaseLicense } from '@/lib/license-inventory';

export const runtime = 'nodejs';
export async function POST(request, { params }) {
  const { id, assignmentId } = await params;
  return inventoryApi("license.manage", async account => (
    { result: await releaseLicense(id, assignmentId, await request.json(), account.id) }
  ), () => ({ category: 'license', action: 'คืนสิทธิ์ License', licenseId: id }));
}
