import { prisma } from '@/lib/prisma';
import { getCurrentTenant } from '@/lib/current-tenant';
import { decryptText } from '@/lib/crypto';
import { ensureAiTables } from '@/lib/ai/init-db';
import { getLiveWhatsAppState } from '@/lib/whatsapp';
import { CaptacaoView } from './CaptacaoView';

export const metadata = {
  title: 'Captação, Retomada & CRM de Leads — BEM',
  description:
    'Funil de captação, importação de contatos esfriados do WhatsApp e retomada humanizada com IA.',
};

export default async function CaptacaoPage() {
  const tenant = await getCurrentTenant();

  if (!tenant) return <div>Consultório não autenticado.</div>;

  await ensureAiTables(tenant.id);

  const instanceName =
    tenant.whatsappInstanceName ||
    `bem_${tenant.slug.toLowerCase().replace(/[^a-z0-9_]/g, '')}`;

  let whatsappConnected = tenant.whatsappStatus === 'open';
  try {
    const live = await getLiveWhatsAppState(instanceName);
    whatsappConnected = live.state === 'open';
  } catch {
    // mantém último status conhecido
  }

  const [rawLeads, tonePresets] = await Promise.all([
    prisma.lead.findMany({
      where: { tenantId: tenant.id },
      orderBy: [{ createdAt: 'desc' }],
    }),
    prisma.aiTonePreset.findMany({
      where: { tenantId: tenant.id },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    }),
  ]);

  const leads = rawLeads.map((l) => ({
    id: l.id,
    name: l.name,
    phone: decryptText(l.phoneEnc),
    email: l.emailEnc ? decryptText(l.emailEnc) : null,
    demand: l.demand,
    notes: l.notes || '',
    preferredTime: l.preferredTime,
    modality: l.modality,
    stage: l.stage,
    source: l.source,
    createdAt: new Date(l.createdAt).toLocaleDateString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
    }),
    lastContactedDisplay: (l as any).lastContactedAt
      ? new Date((l as any).lastContactedAt).toLocaleString('pt-BR', {
          timeZone: 'America/Sao_Paulo',
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null,
    reactivationStatus: ((l as any).reactivationStatus || 'idle') as
      | 'idle'
      | 'queued'
      | 'sent'
      | 'failed',
    reactivationScheduledDisplay: (l as any).reactivationScheduledAt
      ? new Date((l as any).reactivationScheduledAt).toLocaleTimeString('pt-BR', {
          timeZone: 'America/Sao_Paulo',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null,
    reactivationMessage: (l as any).reactivationMessage || null,
    reactivationError: (l as any).reactivationError || null,
  }));

  const publicUrl = `${
    process.env.NEXT_PUBLIC_APP_URL || 'https://bem.edulara.com.br'
  }/agendar?slug=${tenant.slug}`;

  return (
    <CaptacaoView
      leads={leads}
      publicUrl={publicUrl}
      whatsappConnected={whatsappConnected}
      tonePresets={tonePresets.map((t) => ({ id: t.id, name: t.name }))}
    />
  );
}
