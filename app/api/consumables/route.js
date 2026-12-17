import { inventoryApi } from '@/lib/inventory-api';
import { createConsumable, getConsumableInventory } from '@/lib/consumable-inventory';

export const runtime = 'nodejs';
export async function GET() {
  return inventoryApi("accessory.view", () => getConsumableInventory());
}
export async function POST(request) {
  return inventoryApi("accessory.manage", async account => ({ result: await createConsumable(await request.json(), account.id) }),
    ({ result }) => ({ category: 'consumable', action: 'เพิ่ม Consumables', consumableId: result?.id }));
}
