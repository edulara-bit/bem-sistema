import { prisma } from '@/lib/prisma';
import { decryptText } from '@/lib/crypto';
import { getLiveWhatsAppState, sendWhatsAppMessage } from '@/lib/whatsapp';
import { processDueLeadReactivations } from '@/lib/leads/reactivation';
import { processPersonalEventReminders } from '@/lib/schedule-utils';

export interface ReminderDetail {
  tenant?: string;
  patient?: string;
  phone?: string;
  event?: string;
  type: string;
  time?: string;
  status: 'sent' | 'failed';
  error?: string;
}

function resolveInstanceName(tenant: { slug: string; whatsappInstanceName: string | null }): string {
  return (
    tenant.whatsappInstanceName ||
    `bem_${tenant.slug.toLowerCase().replace(/[^a-z0-9_]/g, '')}`
  );
}

/**
 * Garante que a instância do WhatsApp está realmente aberta na Evolution API
 * e mantém `tenant.whatsappStatus` sincronizado no banco de dados.
 */
async function ensureTenantWhatsAppOpen(tenant: {
  id: string;
  slug: string;
  whatsappInstanceName: string | null;
  whatsappStatus: string;
}): Promise<{ open: boolean; instanceName: string; liveState: string }> {
  const instanceName = resolveInstanceName(tenant);
  const live = await getLiveWhatsAppState(instanceName);

  if (live.state === 'open') {
    if (tenant.whatsappStatus !== 'open' || tenant.whatsappInstanceName !== instanceName) {
      await prisma.tenant
        .update({
          where: { id: tenant.id },
          data: {
            whatsappStatus: 'open',
            whatsappInstanceName: instanceName,
          },
        })
        .catch(() => {});
    }
    return { open: true, instanceName, liveState: 'open' };
  }

  return { open: false, instanceName, liveState: live.state };
}

/**
 * Executa os lembretes de 24h e 2h para um consultório específico.
 */
export async function runAppointmentRemindersForTenant(tenantId: string): Promise<{
  totalSent: number;
  results: ReminderDetail[];
}> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant || !tenant.isActive) {
    return { totalSent: 0, results: [] };
  }

  const conn = await ensureTenantWhatsAppOpen(tenant);
  if (!conn.open) {
    return { totalSent: 0, results: [] };
  }

  const now = new Date();
  const results: ReminderDetail[] = [];
  let totalSent = 0;

  // ==========================================
  // 1. LEMBRETE DE 24 HORAS ANTES
  // ==========================================
  if (tenant.whatsappAutoReminder) {
    const start24h = new Date(now.getTime() + 12 * 60 * 60 * 1000);
    const end24h = new Date(now.getTime() + 28 * 60 * 60 * 1000);

    const appointments24h = await prisma.appointment.findMany({
      where: {
        tenantId: tenant.id,
        status: { in: ['scheduled', 'confirmed'] },
        reminderSent: false,
        scheduledAt: { gte: start24h, lte: end24h },
      },
      include: { patient: true },
    });

    for (const app of appointments24h) {
      const phone = decryptText(app.patient.phoneEnc);
      if (!phone) continue;

      const dateStr = new Date(app.scheduledAt).toLocaleDateString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
      });
      const timeStr = new Date(app.scheduledAt).toLocaleTimeString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
      });
      const modalityStr = app.modality === 'online' ? 'Online' : 'Presencial';

      let msg =
        tenant.whatsappReminderText ||
        'Olá, {{paciente}}! Passando para confirmar nossa sessão de {{tipo}} amanhã, dia {{data}} às {{hora}}. Aguardo você!';

      msg = msg
        .replace(/\{\{paciente\}\}|\{paciente\}/g, app.patient.name.split(' ')[0])
        .replace(/\{\{terapeuta\}\}|\{terapeuta\}/g, tenant.name)
        .replace(/\{\{data\}\}|\{data\}/g, dateStr)
        .replace(/\{\{hora\}\}|\{\{horario\}\}|\{hora\}|\{horario\}/g, timeStr)
        .replace(/\{\{tipo\}\}|\{\{modalidade\}\}|\{tipo\}|\{modalidade\}/g, modalityStr);

      const sendRes = await sendWhatsAppMessage(conn.instanceName, phone, msg);
      if (sendRes.success) {
        await prisma.appointment.update({
          where: { id: app.id },
          data: { reminderSent: true },
        });
        totalSent++;
        results.push({
          tenant: tenant.name,
          patient: app.patient.name,
          phone,
          type: '24h',
          time: `${dateStr} às ${timeStr}`,
          status: 'sent',
        });
      } else {
        results.push({
          tenant: tenant.name,
          patient: app.patient.name,
          phone,
          type: '24h',
          time: `${dateStr} às ${timeStr}`,
          error: sendRes.error,
          status: 'failed',
        });
      }
    }
  }

  // ==========================================
  // 2. LEMBRETE DE 2 HORAS ANTES (COM LINK DO MEET)
  // ==========================================
  if (tenant.whatsappSend2hReminder) {
    const end2h = new Date(now.getTime() + 2.5 * 60 * 60 * 1000);

    const appointments2h = await prisma.appointment.findMany({
      where: {
        tenantId: tenant.id,
        status: { in: ['scheduled', 'confirmed'] },
        reminder2hSent: false,
        scheduledAt: { gte: now, lte: end2h },
      },
      include: { patient: true },
    });

    for (const app of appointments2h) {
      const phone = decryptText(app.patient.phoneEnc);
      if (!phone) continue;

      const dateStr = new Date(app.scheduledAt).toLocaleDateString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
      });
      const timeStr = new Date(app.scheduledAt).toLocaleTimeString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
      });

      const meetLink =
        app.meetingUrl || tenant.meetingUrlDefault || 'https://meet.google.com/sua-sala';

      const localInstruction =
        app.modality === 'online'
          ? `Acesse a nossa sala online pelo link: ${meetLink}`
          : `Nosso consultório fica no endereço: ${tenant.address || 'Consultório do Terapeuta'}`;

      let msg =
        tenant.whatsappReminder2hText ||
        'Olá, {{paciente}}! Nossa sessão começa em 2 horas (às {{hora}}). {{instrucoes_local}} Nos vemos em breve!';

      msg = msg
        .replace(/\{\{paciente\}\}|\{paciente\}/g, app.patient.name.split(' ')[0])
        .replace(/\{\{terapeuta\}\}|\{terapeuta\}/g, tenant.name)
        .replace(/\{\{data\}\}|\{data\}/g, dateStr)
        .replace(/\{\{hora\}\}|\{\{horario\}\}|\{hora\}|\{horario\}/g, timeStr)
        .replace(/\{\{instrucoes_local\}\}|\{instrucoes_local\}/g, localInstruction)
        .replace(/\{\{link\}\}|\{link\}/g, meetLink);

      // Garante que em sessões online o link do Meet esteja sempre presente mesmo se o template foi editado sem a variável
      if (app.modality === 'online' && !/https?:\/\//i.test(msg)) {
        msg = `${msg.trim()}\n\n🔗 Link da sala online: ${meetLink}`;
      }

      const sendRes = await sendWhatsAppMessage(conn.instanceName, phone, msg);
      if (sendRes.success) {
        await prisma.appointment.update({
          where: { id: app.id },
          data: { reminder2hSent: true },
        });
        totalSent++;
        results.push({
          tenant: tenant.name,
          patient: app.patient.name,
          phone,
          type: '2h',
          time: `Hoje às ${timeStr}`,
          status: 'sent',
        });
      } else {
        results.push({
          tenant: tenant.name,
          patient: app.patient.name,
          phone,
          type: '2h',
          time: `Hoje às ${timeStr}`,
          error: sendRes.error,
          status: 'failed',
        });
      }
    }
  }

  return { totalSent, results };
}

/**
 * Executa o ciclo completo de lembretes para todos os consultórios ativos.
 */
export async function processAllScheduledReminders() {
  const now = new Date();
  const tenants = await prisma.tenant.findMany({
    where: {
      isActive: true,
      OR: [{ whatsappStatus: 'open' }, { whatsappInstanceName: { not: null } }],
    },
    select: { id: true },
  });

  let totalAppointmentSent = 0;
  const allDetails: any[] = [];

  for (const t of tenants) {
    const res = await runAppointmentRemindersForTenant(t.id);
    totalAppointmentSent += res.totalSent;
    allDetails.push(...res.results);
  }

  const [leadQueue, personalReminders] = await Promise.all([
    processDueLeadReactivations(),
    processPersonalEventReminders(),
  ]);

  return {
    success: true,
    timestamp: now.toISOString(),
    totalSent: totalAppointmentSent + personalReminders.sentCount,
    personalEventsSent: personalReminders.sentCount,
    leadReactivationsSent: leadQueue.sentCount,
    details: [...allDetails, ...personalReminders.details],
  };
}
