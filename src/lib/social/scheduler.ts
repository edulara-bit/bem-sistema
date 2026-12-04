import { prisma } from '@/lib/prisma';
import { publishSocialPostNow, syncSocialMetricsForTenant } from '@/lib/social/meta-graph';
import { syncSocialInteractionsForTenant } from '@/lib/social/interactions';
import { syncMetaAdCampaignsForTenant } from '@/lib/social/meta-ads';

/**
 * Publica todos os posts agendados cujo horário (`scheduledFor`) já venceu.
 * Opcionalmente sincroniza métricas, comentários/Directs e campanhas Meta Ads.
 */
export async function processScheduledSocialPosts(options?: { syncEngagement?: boolean }) {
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

  const publishResults: Array<{
    postId: string;
    title: string;
    success: boolean;
    igPermalink: string | null;
    error: string | null;
  }> = [];

  for (const post of duePosts) {
    try {
      const res = await publishSocialPostNow(post.tenantId, post.id);
      publishResults.push({
        postId: post.id,
        title: post.title,
        success: res.success,
        igPermalink: res.igPermalink || null,
        error: res.error || null,
      });
    } catch (err: any) {
      publishResults.push({
        postId: post.id,
        title: post.title,
        success: false,
        igPermalink: null,
        error: err?.message || 'Erro inesperado ao publicar post agendado.',
      });
    }
  }

  let metricsSynced = 0;
  let newInteractions = 0;
  let alertsSent = 0;

  if (options?.syncEngagement) {
    const connectedAccounts = await prisma.socialAccount.findMany({
      where: {
        status: 'connected',
        tenant: { isActive: true, socialModuleEnabled: true },
      },
      select: { tenantId: true },
      take: 20,
    });

    for (const acc of connectedAccounts) {
      try {
        const m = await syncSocialMetricsForTenant(acc.tenantId);
        metricsSynced += m.updatedCount;

        const inter = await syncSocialInteractionsForTenant(acc.tenantId);
        newInteractions += inter.newCount;
        alertsSent += inter.alertsSentCount;

        await syncMetaAdCampaignsForTenant(acc.tenantId);
      } catch {
        // segue para os próximos consultórios
      }
    }
  }

  return {
    publishedCount: publishResults.filter((r) => r.success).length,
    publishResults,
    metricsSynced,
    newInteractions,
    alertsSent,
  };
}
