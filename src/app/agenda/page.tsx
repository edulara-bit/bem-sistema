import { prisma, getTenantDb } from '@/lib/prisma';
import { getCurrentTenant } from '@/lib/current-tenant';
import {
  ensurePersonalEventSchema,
  getAdminWeeklySchedule,
  getTenantWeeklyRules,
  formatAppointmentDateTime,
} from '@/lib/schedule-utils';
import { AgendaView } from './AgendaView';

function getMondayOfBrazilDate(dateInput = new Date()) {
  const { dateStr } = formatAppointmentDateTime(dateInput);
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const day = date.getUTCDay();
  const diff = date.getUTCDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(Date.UTC(y, m - 1, diff, 12, 0, 0));
  return monday.toISOString().split('T')[0];
}

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const tenant = await getCurrentTenant();
  if (!tenant) return <div>Tenant não encontrado.</div>;

  await ensurePersonalEventSchema();
  const { week } = await searchParams;

  let weekStartDateStr = week;
  if (!weekStartDateStr) {
    weekStartDateStr = getMondayOfBrazilDate(new Date());
  }

  const db = getTenantDb(tenant.id);
  const [appointments, rawPatients, personalEventsRaw] = await Promise.all([
    db.appointments.findMany() as Promise<any[]>,
    db.patients.findMany(),
    prisma.personalEvent.findMany({
      where: { tenantId: tenant.id },
      orderBy: { startAt: 'asc' },
    }),
  ]);

  const patients = rawPatients.map((p) => ({
    id: p.id,
    name: p.name,
  }));

  const personalEvents = personalEventsRaw.map((ev) => {
    const startParts = formatAppointmentDateTime(ev.startAt);
    const endParts = formatAppointmentDateTime(ev.endAt);
    return {
      id: ev.id,
      title: ev.title,
      description: ev.description || '',
      startAtIso: ev.startAt.toISOString(),
      dateStr: startParts.dateStr,
      displayDate: startParts.displayDate,
      startTime: startParts.timeStr,
      endTime: endParts.timeStr,
      durationMinutes: ev.durationMinutes,
      notifyWhatsapp: ev.notifyWhatsapp,
    };
  });

  const { dateStr: todayStr } = formatAppointmentDateTime(new Date());
  const weeklySchedule = await getAdminWeeklySchedule(tenant.id, weekStartDateStr);
  const blockedDates = (await db.blockedDates.findMany(todayStr)) as any[];
  const weeklyRules = await getTenantWeeklyRules(tenant.id);

  return (
    <AgendaView
      appointments={appointments}
      personalEvents={personalEvents}
      patients={patients}
      weeklySchedule={weeklySchedule}
      blockedDates={blockedDates}
      weeklyRules={weeklyRules}
      tenant={{
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        whatsapp: tenant.whatsapp,
        consultationPrice: tenant.consultationPrice,
        onlineDurationMin: tenant.onlineDurationMin,
        inPersonDurationMin: tenant.inPersonDurationMin,
      }}
    />
  );
}
