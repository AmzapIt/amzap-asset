import { assetWorkflowApi } from '@/lib/asset-workflow-api';
import { createRequisition, requisitionRef } from '@/lib/asset-requisitions';

export const runtime = 'nodejs';

export async function POST(request) {
  return assetWorkflowApi("requisition.manage", async (account) => ({
    requisition: await createRequisition(await request.json(), account.id),
  }), async ({ requisition }) => ({ category: 'document', action: 'สร้างใบขอเบิก', ...await requisitionRef(requisition?.id) }));
}
