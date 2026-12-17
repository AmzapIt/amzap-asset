import { assetWorkflowApi } from '@/lib/asset-workflow-api';
import { recordCountCheck } from '@/lib/asset-counts';
export const runtime = 'nodejs';
export async function POST(request, { params }) {
  const { id, itemId } = await params;
  return assetWorkflowApi("count.manage", async (account) => (
    { item: await recordCountCheck(id, itemId, await request.json(), account.id) }
  ), ({ item }) => ({ category: 'asset', action: 'ตรวจนับ Asset', assetId: item?.asset_id,
    detail: [`รอบตรวจนับ #${id}`, item?.result].filter(Boolean).join(' · ') }));
}
