const globalScheduler = globalThis as typeof globalThis & {
  __bemReminderSchedulerStarted?: boolean;
  __bemReminderRunning?: boolean;
};

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureAiTables } = await import('@/lib/ai/init-db');
    await ensureAiTables();

    if (!globalScheduler.__bemReminderSchedulerStarted) {
      globalScheduler.__bemReminderSchedulerStarted = true;

      const runScheduledCycle = async () => {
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

      // Primeira varredura 30s após o boot do servidor e depois a cada 5 minutos
      const initialTimer = setTimeout(() => {
        void runScheduledCycle();
      }, 30 * 1000);
      initialTimer.unref?.();

      const intervalTimer = setInterval(() => {
        void runScheduledCycle();
      }, 5 * 60 * 1000);
      intervalTimer.unref?.();
    }
  }
}
