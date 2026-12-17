import { inventoryApi } from '@/lib/inventory-api';
import { moveConsumable } from '@/lib/consumable-inventory';

export const runtime = 'nodejs';

const ACTIONS = { receive: 'รับเข้า Consumables', issue: 'เบิก Consumables', adjust: 'ปรับยอด Consumables (ตรวจนับ)' };

export async function POST(request, { params }) {
  const { id } = await params;
  let body;
  return inventoryApi("accessory.manage", async account => ({ result: await moveConsumable(id, body = await request.json(), account.id) }),
    () => ({ category: 'consumable', action: ACTIONS[body?.action] || 'ปรับยอด Consumables', consumableId: id,
      employeeId: body?.action === 'issue' ? body.user_id : null,
      detail: body?.action === 'adjust' ? `ยอดที่นับได้ ${body.new_quantity}` : `${body?.quantity ?? ''} หน่วย` }));
}
