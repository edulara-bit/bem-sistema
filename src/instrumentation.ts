const globalScheduler = globalThis as typeof globalThis & {
  __bemReminderSchedulerStarted?: boolean;
  __bemReminderRunning?: boolean;
  __bemSocialRunning?: boolean;
  __bemSchedulerTick?: number;
};

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureAiTables } = await import('@/lib/ai/init-db');
    await ensureAiTables();

    if (!globalScheduler.__bemReminderSchedulerStarted) {
      globalScheduler.__bemReminderSchedulerStarted = true;
      globalScheduler.__bemSchedulerTick = 0;

      const runRemindersCycle = async () => {
        if (globalScheduler.__bemReminderRunning) return;
        globalScheduler.__bemReminderRunning = true;
        try {
          const { processAllScheduledReminders } = await import('@/lib/reminders');
          const result = await processAllScheduledReminders();
          if (result.totalSent > 0 || result.leadReactivationsSent > 0) {
            console.log(
              `[BEM Scheduler] Lembretes enviados: ${result.totalSent} | Retomadas: ${result.leadReactivationsSent}`
            );
          }
        } catch (err) {
          console.error('[BEM Scheduler] Erro ao processar lembretes:', err);
        } finally {
          globalScheduler.__bemReminderRunning = false;
        }
      };

      const runSocialCycle = async (syncEngagement: boolean) => {
        if (globalScheduler.__bemSocialRunning) return;
        globalScheduler.__bemSocialRunning = true;
        try {
          const { processScheduledSocialPosts } = await import('@/lib/social/scheduler');
          const result = await processScheduledSocialPosts({ syncEngagement });
          if (result.publishResults.length > 0 || result.newInteractions > 0) {
            console.log(
              `[BEM Scheduler] Posts publicados: ${result.publishedCount}/${result.publishResults.length} | Novas interações: ${result.newInteractions}`
            );
          }
        } catch (err) {
          console.error('[BEM Scheduler] Erro ao processar publicações agendadas:', err);
        } finally {
          globalScheduler.__bemSocialRunning = false;
        }
      };

      const runAllCycles = () => {
        const tick = (globalScheduler.__bemSchedulerTick || 0) + 1;
        globalScheduler.__bemSchedulerTick = tick;
        const syncEngagement = tick === 1 || tick % 3 === 0; // a cada 15 min sincroniza métricas/interações

        void runRemindersCycle();
        void runSocialCycle(syncEngagement);
      };

      // Primeira varredura 30s após o boot do servidor e depois a cada 5 minutos
      const initialTimer = setTimeout(runAllCycles, 30 * 1000);
      initialTimer.unref?.();

      const intervalTimer = setInterval(runAllCycles, 5 * 60 * 1000);
      intervalTimer.unref?.();
    }
  }
}
