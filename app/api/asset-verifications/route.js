import { assetWorkflowApi } from '@/lib/asset-workflow-api';
import { createVerificationRound, listVerificationRounds } from '@/lib/asset-verifications';

export const runtime = 'nodejs';

export async function GET() {
  return assetWorkflowApi("verification.view", async () => ({ rounds: await listVerificationRounds() }));
}

export async function POST(request) {
  return assetWorkflowApi("verification.manage", async (account) => ({
    round: await createVerificationRound(await request.json(), account.id),
  }), ({ round }) => ({ category: 'document', action: 'สร้างรอบตรวจยืนยันทรัพย์สิน',
    ref: round ? `${round.year}-${String(round.round_no).padStart(2, '0')}` : null,
    href: "/reports/verifications", detail: round?.title }));
}
