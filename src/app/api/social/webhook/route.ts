import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { syncSocialInteractionsForTenant } from '@/lib/social/interactions';

/**
 * Endpoint Oficial de Webhook da Meta (Instagram & Facebook Pages) — Multi-Consultório.
 * URL para configurar no Meta for Developers: https://bem.edulara.com.br/api/social/webhook
 * Verify Token padrão: bem_meta_webhook_verify_2026 (ou META_WEBHOOK_VERIFY_TOKEN no .env)
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  const expectedToken =
    process.env.META_WEBHOOK_VERIFY_TOKEN || 'bem_meta_webhook_verify_2026';

  if (mode === 'subscribe' && token === expectedToken && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return NextResponse.json({ error: 'Falha na verificação do Webhook Meta.' }, { status: 403 });
}

export async function POST(request: NextRequest) {
  try {
    const payload = await request.json();
    const entries = Array.isArray(payload?.entry) ? payload.entry : [];

    const externalAccountIds = entries
      .map((e: any) => String(e?.id || '').trim())
      .filter(Boolean);

    if (externalAccountIds.length > 0) {
      const matchedAccounts = await prisma.socialAccount.findMany({
        where: {
          status: 'connected',
          OR: [
            { igUserId: { in: externalAccountIds } },
            { fbPageId: { in: externalAccountIds } },
          ],
          tenant: { isActive: true, socialModuleEnabled: true },
        },
        select: { tenantId: true },
      });

      for (const acc of matchedAccounts) {
        await syncSocialInteractionsForTenant(acc.tenantId);
      }
    }

    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ received: true });
  }
}
