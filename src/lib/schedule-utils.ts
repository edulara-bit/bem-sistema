import { prisma } from './prisma';
import { sendWhatsAppMessage } from './whatsapp';

export interface PersonalEventSlotInfo {
  id: string;
  title: string;
  description?: string | null;
  dateStr: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  notifyWhatsapp: boolean;
}

export interface TimeSlot {
  time: string;
  available: boolean;
  reason?: 'booked' | 'blocked' | 'past' | 'holiday' | 'personal_event';
  blockReason?: string | null;
  appointment?: {
    id: string;
    patientName: string;
    modality: string;
    status: string;
    price?: number;
    durationMin?: number;
    notes?: string | null;
  };
  personalEvent?: PersonalEventSlotInfo;
}

export interface DaySchedule {
  date: string; // YYYY-MM-DD
  dayOfWeek: number; // 0 = Domingo, 1 = Segunda, ...
  dayName: string;
  formattedDate: string;
  isHoliday: boolean;
  holidayReason?: string | null;
  slots: TimeSlot[];
  totalAvailable: number;
}

export const DEFAULT_WEEK_HOURS: Record<number, string[]> = {
  1: ['08:00', '09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00'], // Segunda
  2: ['08:00', '09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00'], // Terça
  3: ['08:00', '09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00'], // Quarta
  4: ['08:00', '09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00'], // Quinta
  5: ['08:00', '09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00'], // Sexta
  6: [], // Sábado
  0: [], // Domingo
};

export const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const DAY_NAMES_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

let personalEventSchemaEnsured = false;

export async function ensurePersonalEventSchema() {
  if (personalEventSchemaEnsured) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PersonalEvent" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "tenantId" TEXT NOT NULL,
        "title" TEXT NOT NULL,
        "description" TEXT,
        "startAt" DATETIME NOT NULL,
        "endAt" DATETIME NOT NULL,
        "durationMinutes" INTEGER NOT NULL DEFAULT 60,
        "notifyWhatsapp" BOOLEAN NOT NULL DEFAULT true,
        "reminder24hSent" BOOLEAN NOT NULL DEFAULT false,
        "reminder2hSent" BOOLEAN NOT NULL DEFAULT false,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PersonalEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "PersonalEvent_tenantId_startAt_endAt_idx" ON "PersonalEvent"("tenantId", "startAt", "endAt")`
    );
    personalEventSchemaEnsured = true;
  } catch {
    // silencioso
  }
}

/**
 * Converte qualquer Date para YYYY-MM-DD e HH:mm estritamente no fuso horário de São Paulo (America/Sao_Paulo).
 */
export function formatAppointmentDateTime(dateInput: Date | string) {
  const d = new Date(dateInput);
  const formatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(d);
  const p: Record<string, string> = {};
  parts.forEach((pt) => {
    p[pt.type] = pt.value;
  });

  const dateStr = `${p.year}-${p.month}-${p.day}`; // YYYY-MM-DD
  const timeStr = `${p.hour}:${p.minute}`; // HH:mm
  const displayDate = `${p.day}/${p.month}/${p.year}`;

  return { dateStr, timeStr, displayDate };
}

export function formatDurationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `${h}h${m.toString().padStart(2, '0')}`;
  if (h > 0) return `${h} ${h === 1 ? 'hora' : 'horas'}`;
  return `${m} min`;
}

/**
 * Verifica se um slot de atendimento (ex: 19:00 com 50min de duração) colide com um intervalo [startAt, endAt).
 * Ex: Evento das 19:00 às 22:00 (3h) bloqueia 19:00, 20:00 e 21:00 e mantém 22:00 livre.
 */
export function doesSlotOverlapInterval(
  dateStr: string,
  timeStr: string,
  startAt: Date,
  endAt: Date,
  slotDurationMinutes = 50
): boolean {
  const slotStart = new Date(`${dateStr}T${timeStr}:00-03:00`);
  const slotEnd = new Date(slotStart.getTime() + slotDurationMinutes * 60 * 1000);
  return slotStart < endAt && slotEnd > startAt;
}

export function normalizeHourToken(raw: string): string | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const colonMatch = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (colonMatch) {
    const hh = Number(colonMatch[1]);
    const mm = Number(colonMatch[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
    }
    return null;
  }
  const hMatch = clean.match(/^(\d{1,2})h(\d{2})?$/i);
  if (hMatch) {
    const hh = Number(hMatch[1]);
    const mm = Number(hMatch[2] || '0');
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
    }
  }
  return null;
}

/**
 * Obtém os horários configurados para os dias da semana de um terapeuta.
 */
export async function getTenantWeeklyRules(tenantId: string) {
  const rules = await prisma.availabilityRule.findMany({
    where: { tenantId },
  });

  const config: Record<number, { enabled: boolean; hours: string[] }> = {};
  for (let d = 0; d <= 6; d++) {
    const rule = rules.find((r) => r.dayOfWeek === d);
    if (rule) {
      config[d] = {
        enabled: rule.enabled,
        hours: rule.hours
          ? rule.hours
              .split(',')
              .map((h) => normalizeHourToken(h))
              .filter((h): h is string => Boolean(h))
          : [],
      };
    } else {
      const defaultHours = DEFAULT_WEEK_HOURS[d] || [];
      config[d] = {
        enabled: defaultHours.length > 0,
        hours: defaultHours,
      };
    }
  }

  return config;
}

/**
 * Retorna os dias e horários para agendamento online do paciente (Exatamente 30 dias / 1 mês).
 * Ancorado 100% em America/Sao_Paulo e bloqueando eventos pessoais, sessões e feriados.
 */
export async function getPatientBookingAvailability(tenantId: string): Promise<DaySchedule[]> {
  await ensurePersonalEventSchema();
  const weeklyRules = await getTenantWeeklyRules(tenantId);

  const now = new Date();
  const { dateStr: startStr } = formatAppointmentDateTime(now);
  const rangeStart = new Date(`${startStr}T00:00:00-03:00`);
  const baseNoon = new Date(`${startStr}T12:00:00-03:00`);
  const lastDayNoon = new Date(baseNoon.getTime() + 30 * 24 * 60 * 60 * 1000);
  const { dateStr: endStr } = formatAppointmentDateTime(lastDayNoon);
  const rangeEnd = new Date(rangeStart.getTime() + 32 * 24 * 60 * 60 * 1000);

  const [blockedDates, blockedSlots, appointments, personalEvents] = await Promise.all([
    prisma.blockedDate.findMany({
      where: { tenantId, date: { gte: startStr, lte: endStr } },
    }),
    prisma.blockedSlot.findMany({
      where: { tenantId, date: { gte: startStr, lte: endStr } },
    }),
    prisma.appointment.findMany({
      where: {
        tenantId,
        scheduledAt: { gte: rangeStart, lt: rangeEnd },
        status: { notIn: ['cancelled'] },
      },
      include: { patient: true },
    }),
    prisma.personalEvent.findMany({
      where: {
        tenantId,
        endAt: { gt: rangeStart },
        startAt: { lt: rangeEnd },
      },
    }),
  ]);

  const blockedDatesMap = new Map(
    blockedDates.map((b) => [b.date, b.reason || 'Data indisponível'])
  );
  const blockedSlotsSet = new Set(blockedSlots.map((s) => `${s.date}_${s.time}`));

  const bookedSlotsMap = new Map<string, any>();
  for (const app of appointments) {
    const { dateStr, timeStr } = formatAppointmentDateTime(app.scheduledAt);
    bookedSlotsMap.set(`${dateStr}_${timeStr}`, app);
  }

  const days: DaySchedule[] = [];

  for (let i = 0; i <= 30; i++) {
    const dayNoon = new Date(baseNoon.getTime() + i * 24 * 60 * 60 * 1000);
    const { dateStr, displayDate } = formatAppointmentDateTime(dayNoon);
    const dayOfWeek = dayNoon.getUTCDay();
    const dayRule = weeklyRules[dayOfWeek] || { enabled: false, hours: [] };
    const isHoliday = blockedDatesMap.has(dateStr);
    const holidayReason = blockedDatesMap.get(dateStr) || null;

    const slots: TimeSlot[] = [];

    if (dayRule.enabled && !isHoliday) {
      for (const time of dayRule.hours) {
        const slotKey = `${dateStr}_${time}`;
        const slotStart = new Date(`${dateStr}T${time}:00-03:00`);
        if (Number.isNaN(slotStart.getTime())) continue;

        const isPast = slotStart <= now;

        const hasPersonalConflict = personalEvents.some((ev) =>
          doesSlotOverlapInterval(dateStr, time, ev.startAt, ev.endAt, 50)
        );
        const hasAppointmentOverlap = appointments.some((app) => {
          const appEnd = new Date(
            new Date(app.scheduledAt).getTime() + (app.durationMin || 50) * 60 * 1000
          );
          return doesSlotOverlapInterval(dateStr, time, app.scheduledAt, appEnd, 50);
        });

        if (isPast) {
          slots.push({ time, available: false, reason: 'past' });
        } else if (bookedSlotsMap.has(slotKey) || hasAppointmentOverlap) {
          slots.push({ time, available: false, reason: 'booked' });
        } else if (blockedSlotsSet.has(slotKey) || hasPersonalConflict) {
          slots.push({ time, available: false, reason: 'blocked' });
        } else {
          slots.push({ time, available: true });
        }
      }
    }

    days.push({
      date: dateStr,
      dayOfWeek,
      dayName: DAY_NAMES_SHORT[dayOfWeek],
      formattedDate: displayDate.slice(0, 5),
      isHoliday,
      holidayReason,
      slots,
      totalAvailable: slots.filter((s) => s.available).length,
    });
  }

  return days;
}

/**
 * Retorna os dados completos da semana para o painel do terapeuta (/agenda),
 * exibindo sessões, horários livres, bloqueios manuais e Eventos Pessoais (inclusive fora do horário padrão).
 */
export async function getAdminWeeklySchedule(tenantId: string, weekStartDateStr: string) {
  await ensurePersonalEventSchema();
  const weeklyRules = await getTenantWeeklyRules(tenantId);

  const weekStart = new Date(`${weekStartDateStr}T00:00:00-03:00`);
  const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);

  const { dateStr: startStr } = formatAppointmentDateTime(weekStart);
  const { dateStr: endStr } = formatAppointmentDateTime(new Date(weekEnd.getTime() - 1000));

  const [blockedDates, blockedSlots, appointments, personalEvents] = await Promise.all([
    prisma.blockedDate.findMany({
      where: { tenantId, date: { gte: startStr, lte: endStr } },
    }),
    prisma.blockedSlot.findMany({
      where: { tenantId, date: { gte: startStr, lte: endStr } },
    }),
    prisma.appointment.findMany({
      where: {
        tenantId,
        scheduledAt: { gte: weekStart, lt: weekEnd },
        status: { notIn: ['cancelled'] },
      },
      include: { patient: true },
    }),
    prisma.personalEvent.findMany({
      where: {
        tenantId,
        endAt: { gt: weekStart },
        startAt: { lt: weekEnd },
      },
      orderBy: { startAt: 'asc' },
    }),
  ]);

  const blockedDatesMap = new Map(
    blockedDates.map((b) => [b.date, b.reason || 'Dia Bloqueado'])
  );
  const blockedSlotsMap = new Map(blockedSlots.map((s) => [`${s.date}_${s.time}`, s]));

  const bookedSlotsMap = new Map<string, any>();
  for (const app of appointments) {
    const { dateStr, timeStr } = formatAppointmentDateTime(app.scheduledAt);
    bookedSlotsMap.set(`${dateStr}_${timeStr}`, app);
  }

  const allHoursSet = new Set<string>();
  for (let day = 0; day <= 6; day++) {
    const rule = weeklyRules[day];
    if (rule?.enabled) {
      rule.hours.forEach((h) => allHoursSet.add(h));
    }
  }

  const days: DaySchedule[] = [];

  for (let i = 0; i < 7; i++) {
    const dayDate = new Date(weekStart.getTime() + i * 24 * 60 * 60 * 1000 + 12 * 60 * 60 * 1000);
    const { dateStr, displayDate } = formatAppointmentDateTime(dayDate);
    const dayOfWeek = dayDate.getDay();
    const dayRule = weeklyRules[dayOfWeek] || { enabled: false, hours: [] };
    const isHoliday = blockedDatesMap.has(dateStr);
    const holidayReason = blockedDatesMap.get(dateStr) || null;

    // Monta conjunto de horários do dia: horários do expediente + horários ocupados por Eventos Pessoais nesse dia
    const dayTimeSet = new Set<string>(dayRule.enabled ? dayRule.hours : []);

    for (const ev of personalEvents) {
      let cursor = new Date(ev.startAt.getTime());
      let safety = 0;
      while (cursor < ev.endAt && safety < 24) {
        const parts = formatAppointmentDateTime(cursor);
        if (parts.dateStr === dateStr) {
          dayTimeSet.add(parts.timeStr);
          allHoursSet.add(parts.timeStr);
        }
        cursor = new Date(cursor.getTime() + 60 * 60 * 1000);
        safety++;
      }
    }

    // Também garante que sessões manuais marcadas fora do expediente padrão apareçam na grade
    for (const app of appointments) {
      const parts = formatAppointmentDateTime(app.scheduledAt);
      if (parts.dateStr === dateStr) {
        dayTimeSet.add(parts.timeStr);
        allHoursSet.add(parts.timeStr);
      }
    }

    const sortedDayHours = Array.from(dayTimeSet).sort();
    const slots: TimeSlot[] = [];

    for (const time of sortedDayHours) {
      const slotKey = `${dateStr}_${time}`;
      const app = bookedSlotsMap.get(slotKey);
      const matchedEvent = personalEvents.find((ev) =>
        doesSlotOverlapInterval(dateStr, time, ev.startAt, ev.endAt, 50)
      );
      const overlappingAppointment =
        !app &&
        appointments.find((existingApp) => {
          const appEnd = new Date(
            new Date(existingApp.scheduledAt).getTime() +
              (existingApp.durationMin || 50) * 60 * 1000
          );
          return doesSlotOverlapInterval(dateStr, time, existingApp.scheduledAt, appEnd, 50);
        });
      const blockedSlotItem = blockedSlotsMap.get(slotKey);
      const isBlocked = Boolean(blockedSlotItem) || isHoliday;

      if (app) {
        slots.push({
          time,
          available: false,
          reason: 'booked',
          appointment: {
            id: app.id,
            patientName: app.patient.name,
            modality: app.modality,
            status: app.status,
            price: app.price,
            durationMin: app.durationMin,
            notes: app.notes || null,
          },
        });
      } else if (overlappingAppointment) {
        slots.push({
          time,
          available: false,
          reason: 'blocked',
          blockReason: `Em atendimento (${overlappingAppointment.patient.name} • ${overlappingAppointment.durationMin || 50} min)`,
        });
      } else if (matchedEvent) {
        const startParts = formatAppointmentDateTime(matchedEvent.startAt);
        const endParts = formatAppointmentDateTime(matchedEvent.endAt);
        slots.push({
          time,
          available: false,
          reason: 'personal_event',
          personalEvent: {
            id: matchedEvent.id,
            title: matchedEvent.title,
            description: matchedEvent.description,
            dateStr: startParts.dateStr,
            startTime: startParts.timeStr,
            endTime: endParts.timeStr,
            durationMinutes: matchedEvent.durationMinutes,
            notifyWhatsapp: matchedEvent.notifyWhatsapp,
          },
        });
      } else if (isBlocked) {
        slots.push({
          time,
          available: false,
          reason: isHoliday ? 'holiday' : 'blocked',
          blockReason: blockedSlotItem?.reason || null,
        });
      } else {
        slots.push({
          time,
          available: true,
        });
      }
    }

    days.push({
      date: dateStr,
      dayOfWeek,
      dayName: DAY_NAMES[dayOfWeek],
      formattedDate: `${displayDate.slice(0, 5)}`,
      isHoliday,
      holidayReason,
      slots,
      totalAvailable: slots.filter((s) => s.available && dayRule.hours.includes(s.time)).length,
    });
  }

  return {
    weekStartStr: startStr,
    weekEndStr: endStr,
    allHours: Array.from(allHoursSet).sort(),
    days,
    weeklyRules,
  };
}

/**
 * Envia lembretes automáticos (24 horas antes e 2 horas antes) para o próprio WhatsApp do terapeuta
 * sobre seus Eventos Pessoais agendados.
 */
export async function processPersonalEventReminders(onlyTenantId?: string): Promise<{
  sentCount: number;
  details: any[];
}> {
  await ensurePersonalEventSchema();
  const now = new Date();
  const start24h = new Date(now.getTime() + 12 * 60 * 60 * 1000);
  const end24h = new Date(now.getTime() + 28 * 60 * 60 * 1000);
  const end2h = new Date(now.getTime() + 2.5 * 60 * 60 * 1000);

  const tenants = await prisma.tenant.findMany({
    where: {
      isActive: true,
      ...(onlyTenantId ? { id: onlyTenantId } : {}),
    },
  });

  let sentCount = 0;
  const details: any[] = [];

  for (const tenant of tenants) {
    const therapistPhone = (tenant.whatsapp || '').trim();
    if (!therapistPhone) continue;

    const instanceName =
      tenant.whatsappInstanceName ||
      `bem_${tenant.slug.toLowerCase().replace(/[^a-z0-9_]/g, '')}`;

    const firstName = tenant.name.split(' ')[0];

    // 1. LEMBRETE 24 HORAS ANTES DO EVENTO PESSOAL
    const events24h = await prisma.personalEvent.findMany({
      where: {
        tenantId: tenant.id,
        notifyWhatsapp: true,
        reminder24hSent: false,
        startAt: { gte: start24h, lte: end24h },
      },
    });

    for (const ev of events24h) {
      const startParts = formatAppointmentDateTime(ev.startAt);
      const endParts = formatAppointmentDateTime(ev.endAt);
      const msg = [
        `📌 *Lembrete Pessoal na sua Agenda (Amanhã)*`,
        `Olá, ${firstName}! Passando para lembrar do compromisso reservado na sua agenda:`,
        ``,
        `🗓️ *${ev.title}*`,
        `📅 Data: *${startParts.displayDate}*`,
        `⏰ Horário: *${startParts.timeStr} às ${endParts.timeStr}* (${formatDurationLabel(
          ev.durationMinutes
        )})`,
        ev.description ? `📝 Detalhes: ${ev.description}` : '',
        ``,
        `🔒 *Os horários deste período já estão bloqueados para pacientes.*`,
      ]
        .filter(Boolean)
        .join('\n');

      const res = await sendWhatsAppMessage(instanceName, therapistPhone, msg);
      if (res.success) {
        await prisma.personalEvent.update({
          where: { id: ev.id },
          data: { reminder24hSent: true },
        });
        sentCount++;
        details.push({
          event: ev.title,
          type: 'pessoal_24h',
          time: `${startParts.displayDate} ${startParts.timeStr}`,
          status: 'sent',
        });
      }
    }

    // 2. LEMBRETE 2 HORAS ANTES DO EVENTO PESSOAL
    const events2h = await prisma.personalEvent.findMany({
      where: {
        tenantId: tenant.id,
        notifyWhatsapp: true,
        reminder2hSent: false,
        startAt: { gte: now, lte: end2h },
      },
    });

    for (const ev of events2h) {
      const startParts = formatAppointmentDateTime(ev.startAt);
      const endParts = formatAppointmentDateTime(ev.endAt);
      const msg = [
        `⏰ *Seu Compromisso Pessoal Começa em Breve!*`,
        `Olá, ${firstName}! Seu evento *${ev.title}* começa hoje às *${startParts.timeStr}* (reservado até ${endParts.timeStr}).`,
        ev.description ? `📝 ${ev.description}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const res = await sendWhatsAppMessage(instanceName, therapistPhone, msg);
      if (res.success) {
        await prisma.personalEvent.update({
          where: { id: ev.id },
          data: { reminder2hSent: true },
        });
        sentCount++;
        details.push({
          event: ev.title,
          type: 'pessoal_2h',
          time: `Hoje ${startParts.timeStr}`,
          status: 'sent',
        });
      }
    }
  }

  return { sentCount, details };
}
