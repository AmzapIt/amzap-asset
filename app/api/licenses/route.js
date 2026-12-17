import { inventoryApi } from '@/lib/inventory-api';
import { createLicense, getLicenseInventory } from '@/lib/license-inventory';

export const runtime = 'nodejs';
export async function GET() {
  return inventoryApi("license.view", account => getLicenseInventory(undefined, { includePrivate: account.can("license.key") }));
}
export async function POST(request) {
  return inventoryApi("license.manage", async account => ({ result: await createLicense(await request.json(), account.id) }),
    ({ result }) => ({ category: 'license', action: 'เพิ่ม License', licenseId: result?.id }));
}
