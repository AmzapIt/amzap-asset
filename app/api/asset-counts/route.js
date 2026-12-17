import { assetWorkflowApi } from '@/lib/asset-workflow-api';
import { listCountSessions, createCountSession } from '@/lib/asset-counts';
export const runtime = 'nodejs';
export async function GET() {
  return assetWorkflowApi("count.view", async () => ({ sessions: await listCountSessions() }));
}
export async function POST(request) {
  return assetWorkflowApi("count.manage", async (account) => ({ session: await createCountSession(await request.json(), account.id) }),
    ({ session }) => ({ category: 'asset', action: 'เปิดรอบตรวจนับ', ref: `รอบตรวจนับ #${session?.id ?? ''}`,
      href: session?.id ? `/asset-counts/${session.id}` : null, }));
}
