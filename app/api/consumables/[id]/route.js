import { inventoryApi } from '@/lib/inventory-api';
import { updateConsumable } from '@/lib/consumable-inventory';

export const runtime = 'nodejs';
export async function PATCH(request, { params }) {
  const { id } = await params;
  return inventoryApi("accessory.manage", async account => ({ result: await updateConsumable(id, await request.json(), account.id) }),
    () => ({ category: 'consumable', action: 'แก้ไข Consumables', consumableId: id }));
}
