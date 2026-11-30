import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { publishSocialPostNow, syncSocialMetricsForTenant } from '@/lib/social/meta-graph';
import { syncSocialInteractionsForTenant } from '@/lib/social/interactions';
import { syncMetaAdCampaignsForTenant } from '@/lib/social/meta-ads';
import { processDueLeadReactivations } from '@/lib/leads/reactivation';
import { processPersonalEventReminders } from '@/lib/schedule-utils';

/**
 * Cron multi-tenant de Publicação Agendada e Sincronização de Métricas (Instagram & Facebook).
 * Chamado via Crontab: GET /api/cron/social-publish?token=bem_cron_token_secret_hostinger
 */
export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET || 'bem_cron_token_secret_hostinger';

    if (authHeader !== `Bearer ${cronSecret}`) {
      const url = new URL(request.url);
      const queryToken = url.searchParams.get('token');
      if (queryToken !== cronSecret) {
        return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
      }
    }

    const now = new Date();
    const duePosts = await prisma.socialPost.findMany({
      where: {
        status: 'scheduled',
        scheduledFor: { lte: now },
        tenant: { isActive: true, socialModuleEnabled: true },
      },
      orderBy: { scheduledFor: 'asc' },
      take: 15,
    });

    const publishResults: any[] = [];
    const touchedTenants = new Set<string>();

    for (const post of duePosts) {
      touchedTenants.add(post.tenantId);
      const res = await publishSocialPostNow(post.tenantId, post.id);
      publishResults.push({
        postId: post.id,
        title: post.title,
        success: res.success,
        igPermalink: res.igPermalink || null,
        error: res.error || null,
      });
    }

    // Sincroniza métricas das contas conectadas ativas
    const connectedAccounts = await prisma.socialAccount.findMany({
      where: {
        status: 'connected',
        tenant: { isActive: true, socialModuleEnabled: true },
      },
      select: { tenantId: true },
      take: 20,
    });

    let metricsSynced = 0;
    let newInteractions = 0;
    let alertsSent = 0;

    for (const acc of connectedAccounts) {
      const m = await syncSocialMetricsForTenant(acc.tenantId);
      metricsSynced += m.updatedCount;

      const inter = await syncSocialInteractionsForTenant(acc.tenantId);
      newInteractions += inter.newCount;
      alertsSent += inter.alertsSentCount;

      await syncMetaAdCampaignsForTenant(acc.tenantId);
    }

    const [leadQueue, personalReminders] = await Promise.all([
      processDueLeadReactivations(),
      processPersonalEventReminders(),
    ]);

    return NextResponse.json({
      ok: true,
      publishedCount: publishResults.filter((r) => r.success).length,
      publishResults,
      metricsSynced,
      newInteractions,
      alertsSent,
      leadReactivationsSent: leadQueue.sentCount,
      personalEventRemindersSent: personalReminders.sentCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro no processamento agendado de redes sociais.' },
      { status: 500 }
    );
  }
}
