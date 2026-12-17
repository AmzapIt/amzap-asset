import { assetWorkflowApi } from '@/lib/asset-workflow-api';
import { requisitionRef, updateRequisition } from '@/lib/asset-requisitions';

export const runtime = 'nodejs';

export async function PATCH(request, { params }) {
  const { id } = await params;
  return assetWorkflowApi("requisition.manage", async (account) => ({
    requisition: await updateRequisition(id, await request.json(), account.id),
  }), async ({ requisition }) => ({ category: 'document', action: 'แก้ไขใบขอเบิก', ...await requisitionRef(id),
    detail: `ฉบับแก้ไขครั้งที่ ${requisition?.revisionNo ?? '-'}` }));
}
