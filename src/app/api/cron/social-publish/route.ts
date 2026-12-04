import { NextResponse } from 'next/server';
import { processScheduledSocialPosts } from '@/lib/social/scheduler';
import { processDueLeadReactivations } from '@/lib/leads/reactivation';
import { processPersonalEventReminders } from '@/lib/schedule-utils';

/**
 * Cron multi-tenant de Publicação Agendada e Sincronização de Métricas (Instagram & Facebook).
 * Chamado via Crontab ou pelo agendador interno: GET /api/cron/social-publish?token=bem_cron_token_secret_hostinger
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

    const [socialSummary, leadQueue, personalReminders] = await Promise.all([
      processScheduledSocialPosts({ syncEngagement: true }),
      processDueLeadReactivations(),
      processPersonalEventReminders(),
    ]);

    return NextResponse.json({
      ok: true,
      ...socialSummary,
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
