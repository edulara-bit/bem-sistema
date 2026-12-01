import { NextResponse } from 'next/server';
import { processAllScheduledReminders } from '@/lib/reminders';

/**
 * Endpoint de disparo automático de lembretes (chamado pelo Cron externo ou pelo agendador interno).
 * GET /api/cron/reminders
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

    const summary = await processAllScheduledReminders();
    return NextResponse.json(summary);
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
