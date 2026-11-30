'use server';

import { revalidatePath } from 'next/cache';
import { prisma, getTenantDb } from '@/lib/prisma';
import { getCurrentTenant } from '@/lib/current-tenant';
import { decryptText, encryptText } from '@/lib/crypto';
import { sendWhatsAppMessage } from '@/lib/whatsapp';
import { ensureAiTables } from '@/lib/ai/init-db';
import {
  generateBemLeadReactivationMessage,
  normalizePhoneDigits,
  parseBulkLeadsText,
  processDueLeadReactivations,
  type ReactivationAngle,
} from '@/lib/leads/reactivation';

async function requireTenant() {
  const tenant = await getCurrentTenant();
  if (!tenant) throw new Error('Consultório não autenticado.');
  await ensureAiTables(tenant.id);
  return tenant;
}

function phoneKey(raw: string): string {
  const d = normalizePhoneDigits(raw);
  return d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
}

export async function updateLeadStageAction(leadId: string, stage: string) {
  const tenant = await requireTenant();
  await prisma.lead.updateMany({
    where: { id: leadId, tenantId: tenant.id },
    data: { stage },
  });

  revalidatePath('/captacao');
  revalidatePath('/');
  return { success: true };
}

export async function createManualLeadAction(payload: {
  name: string;
  phone: string;
  demand?: string;
  stage?: string;
  modality?: string;
}) {
  const tenant = await requireTenant();
  const cleanName = String(payload.name || '').trim();
  const cleanPhone = normalizePhoneDigits(payload.phone);

  if (!cleanName || cleanPhone.length < 10) {
    throw new Error('Informe o nome e um número de celular/WhatsApp válido (com DDD).');
  }

  // Evita duplicidade por número dentro do mesmo consultório
  const existingLeads = await prisma.lead.findMany({
    where: { tenantId: tenant.id },
    select: { id: true, name: true, phoneEnc: true },
  });

  const targetKey = phoneKey(cleanPhone);
  const duplicate = existingLeads.find((l) => phoneKey(decryptText(l.phoneEnc)) === targetKey);
  if (duplicate) {
    throw new Error(`Este número já está cadastrado na sua lista como "${duplicate.name}".`);
  }

  await prisma.lead.create({
    data: {
      tenantId: tenant.id,
      name: cleanName,
      phoneEnc: encryptText(cleanPhone),
      demand: payload.demand?.trim() || null,
      modality: payload.modality || 'online',
      stage: payload.stage || 'cold_lead',
      source: payload.stage === 'cold_lead' ? 'whatsapp_antigo' : 'manual',
    },
  });

  revalidatePath('/captacao');
  return { success: true };
}

export async function importBulkLeadsAction(payload: {
  rawText: string;
  targetStage?: string;
}) {
  const tenant = await requireTenant();
  const parsed = parseBulkLeadsText(payload.rawText);

  if (parsed.length === 0) {
    throw new Error(
      'Nenhum contato válido (Nome + Celular com DDD) foi identificado nas linhas informadas.'
    );
  }

  const existingLeads = await prisma.lead.findMany({
    where: { tenantId: tenant.id },
    select: { phoneEnc: true },
  });
  const existingKeys = new Set(existingLeads.map((l) => phoneKey(decryptText(l.phoneEnc))));

  let importedCount = 0;
  let skippedDuplicates = 0;
  const stage = payload.targetStage || 'cold_lead';

  for (const item of parsed) {
    const key = phoneKey(item.phone);
    if (existingKeys.has(key)) {
      skippedDuplicates++;
      continue;
    }
    existingKeys.add(key);

    await prisma.lead.create({
      data: {
        tenantId: tenant.id,
        name: item.name,
        phoneEnc: encryptText(item.phone),
        demand: item.demand || null,
        modality: 'online',
        stage,
        source: 'whatsapp_antigo',
      },
    });
    importedCount++;
  }

  revalidatePath('/captacao');
  return {
    success: true,
    importedCount,
    skippedDuplicates,
  };
}

export async function deleteLeadAction(leadId: string) {
  const tenant = await requireTenant();
  await prisma.lead.deleteMany({
    where: { id: leadId, tenantId: tenant.id },
  });
  revalidatePath('/captacao');
  return { success: true };
}

export async function updateLeadDetailsAction(payload: {
  leadId: string;
  name: string;
  phone: string;
  email?: string;
  demand?: string;
  notes?: string;
  modality?: string;
  preferredTime?: string;
  stage?: string;
  source?: string;
}) {
  const tenant = await requireTenant();
  const cleanName = String(payload.name || '').trim();
  const cleanPhone = normalizePhoneDigits(payload.phone);

  if (!cleanName || cleanPhone.length < 10) {
    throw new Error('Informe o nome e um número de celular/WhatsApp válido (com DDD).');
  }

  const existing = await prisma.lead.findFirst({
    where: { id: payload.leadId, tenantId: tenant.id },
  });
  if (!existing) {
    throw new Error('Lead não localizado neste consultório.');
  }

  // Checa duplicidade de telefone com outros leads do mesmo consultório
  const otherLeads = await prisma.lead.findMany({
    where: { tenantId: tenant.id, id: { not: existing.id } },
    select: { id: true, name: true, phoneEnc: true },
  });
  const targetKey = phoneKey(cleanPhone);
  const dup = otherLeads.find((l) => phoneKey(decryptText(l.phoneEnc)) === targetKey);
  if (dup) {
    throw new Error(`Este número já pertence a outro lead cadastrado ("${dup.name}").`);
  }

  const cleanEmail = String(payload.email || '').trim();

  await prisma.lead.update({
    where: { id: existing.id },
    data: {
      name: cleanName,
      phoneEnc: encryptText(cleanPhone),
      emailEnc: cleanEmail ? encryptText(cleanEmail) : null,
      demand: payload.demand?.trim() || null,
      notes: payload.notes?.trim() || null,
      modality: payload.modality || existing.modality,
      preferredTime: payload.preferredTime?.trim() || null,
      stage: payload.stage || existing.stage,
      source: payload.source || existing.source,
    },
  });

  revalidatePath('/captacao');
  return { success: true };
}

export async function convertLeadToPatientAction(leadId: string) {
  const tenant = await requireTenant();
  const db = getTenantDb(tenant.id);
  const lead = await db.leads.findUnique(leadId);

  if (!lead) throw new Error('Lead não encontrado.');

  const combinedNotes = [
    `Captado via ${lead.source}.`,
    lead.demand ? `Demanda inicial: ${lead.demand}` : '',
    lead.notes ? `Histórico/Anotações da Captação: ${lead.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const patient = await db.patients.create({
    name: lead.name,
    phoneEnc: lead.phoneEnc,
    emailEnc: lead.emailEnc,
    notes: combinedNotes,
    status: 'active',
  });

  await db.leads.updateStage(leadId, 'converted');

  revalidatePath('/captacao');
  revalidatePath('/pacientes');
  revalidatePath('/agenda');
  revalidatePath('/');

  return { success: true, patientId: patient.id };
}

export async function generateSmartLeadMessageAction(payload: {
  leadName: string;
  demand?: string | null;
  modality?: string;
  angle: ReactivationAngle;
  toneId?: string;
}) {
  const tenant = await requireTenant();
  return await generateBemLeadReactivationMessage({
    tenantId: tenant.id,
    leadName: payload.leadName,
    demand: payload.demand,
    modality: payload.modality,
    angle: payload.angle,
    toneId: payload.toneId,
  });
}

export async function sendDirectLeadWhatsAppAction(payload: {
  leadId: string;
  message: string;
}) {
  const tenant = await requireTenant();
  const cleanMsg = String(payload.message || '').trim();
  if (!cleanMsg) throw new Error('Escreva a mensagem antes de enviar.');

  const lead = await prisma.lead.findFirst({
    where: { id: payload.leadId, tenantId: tenant.id },
  });
  if (!lead) throw new Error('Contato não encontrado neste consultório.');

  const phone = decryptText(lead.phoneEnc);
  if (!phone) throw new Error('Número de telefone inválido.');

  const instanceName =
    tenant.whatsappInstanceName ||
    `bem_${tenant.slug.toLowerCase().replace(/[^a-z0-9_]/g, '')}`;

  const res = await sendWhatsAppMessage(instanceName, phone, cleanMsg);
  if (!res.success) {
    return {
      success: false,
      error:
        res.error ||
        'Não foi possível enviar pelo WhatsApp conectado. Verifique a conexão em Configurações ou use o botão "Abrir WhatsApp Web".',
    };
  }

  await prisma.lead.update({
    where: { id: lead.id },
    data: {
      lastContactedAt: new Date(),
      reactivationStatus: 'sent',
      reactivationMessage: cleanMsg,
      reactivationError: null,
      stage:
        lead.stage === 'cold_lead' || lead.stage === 'new_lead'
          ? 'contacted'
          : lead.stage,
    },
  });

  revalidatePath('/captacao');
  return { success: true };
}

export async function markLeadManualWhatsAppOpenedAction(leadId: string, message?: string) {
  const tenant = await requireTenant();
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, tenantId: tenant.id },
  });
  if (!lead) return { success: false };

  await prisma.lead.update({
    where: { id: lead.id },
    data: {
      lastContactedAt: new Date(),
      reactivationMessage: message || lead.reactivationMessage,
      stage:
        lead.stage === 'cold_lead' || lead.stage === 'new_lead'
          ? 'contacted'
          : lead.stage,
    },
  });

  revalidatePath('/captacao');
  return { success: true };
}

/**
 * Enfileira um lote seguro de leads esfriados (ex: 10 a 15 pessoas) gerando uma mensagem personalizada
 * para cada nome e escalonando os disparos (ex: 1 a cada 4 minutos) para proteger o número de WhatsApp.
 */
export async function enqueueBulkReactivationAction(payload: {
  leadIds: string[];
  angle: ReactivationAngle;
  toneId?: string;
  intervalMinutes: number;
}) {
  const tenant = await requireTenant();
  const safeInterval = Math.max(3, Math.min(20, Number(payload.intervalMinutes || 4)));

  if (!Array.isArray(payload.leadIds) || payload.leadIds.length === 0) {
    throw new Error('Selecione ao menos 1 contato para enfileirar a retomada.');
  }

  const leads = await prisma.lead.findMany({
    where: {
      tenantId: tenant.id,
      id: { in: payload.leadIds.slice(0, 25) },
    },
  });

  const nowMs = Date.now();
  let queuedCount = 0;

  for (let i = 0; i < leads.length; i++) {
    const l = leads[i];
    const combinedContext = [l.demand, l.notes].filter(Boolean).join(' | ');
    const msg = await generateBemLeadReactivationMessage({
      tenantId: tenant.id,
      leadName: l.name,
      demand: combinedContext || null,
      modality: l.modality,
      angle: payload.angle,
      toneId: payload.toneId,
      variationHint: i,
    });

    // Adiciona leve jitter natural de 0 a 35 segundos além do intervalo escolhido
    const jitterMs = (i % 4) * 9000;
    const scheduledAt = new Date(nowMs + i * safeInterval * 60 * 1000 + jitterMs);

    await prisma.lead.update({
      where: { id: l.id },
      data: {
        reactivationStatus: 'queued',
        reactivationScheduledAt: scheduledAt,
        reactivationMessage: msg,
        reactivationError: null,
      },
    });
    queuedCount++;
  }

  // Já dispara o 1º item da fila imediatamente se estiver no horário
  await processDueLeadReactivations(tenant.id);

  revalidatePath('/captacao');
  return { success: true, queuedCount };
}

export async function cancelReactivationQueueAction() {
  const tenant = await requireTenant();
  await prisma.lead.updateMany({
    where: { tenantId: tenant.id, reactivationStatus: 'queued' },
    data: {
      reactivationStatus: 'idle',
      reactivationScheduledAt: null,
    },
  });
  revalidatePath('/captacao');
  return { success: true };
}
