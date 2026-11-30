'use server';

import fs from 'node:fs';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getCurrentTenant } from '@/lib/current-tenant';
import { getCurrentUserContext } from '@/lib/admin-guard';
import { encryptText } from '@/lib/crypto';
import { ensureAiTables } from '@/lib/ai/init-db';
import {
  discoverMetaAccountsFromToken,
  generateBemSocialPostDraft,
  getSocialMediaStorageDir,
  publishSocialPostNow,
  refineSocialLayoutWithAi,
  SocialLayoutAssetMeta,
  SocialLayoutConfigMeta,
  suggestWeeklySocialTopics,
  syncSocialMetricsForTenant,
} from '@/lib/social/meta-graph';
import {
  analyzeAndSuggestSocialReply,
  convertInteractionToCrmLead,
  regenerateInteractionReplyWithTone,
  replyToSocialInteraction,
  syncSocialInteractionsForTenant,
} from '@/lib/social/interactions';
import {
  analyzeAdPortfolioWithAi,
  createOrBoostMetaCampaign,
  generateBemAdBlueprintWithAi,
  syncMetaAdCampaignsForTenant,
  toggleMetaCampaignStatus,
  updateMetaCampaignDailyBudget,
} from '@/lib/social/meta-ads';
import { sendWhatsAppMessage } from '@/lib/whatsapp';

async function requireSocialEnabledTenant() {
  const [tenant, userCtx] = await Promise.all([
    getCurrentTenant(),
    getCurrentUserContext(),
  ]);
  if (!tenant) throw new Error('Consultório não autenticado.');
  if (!(tenant as any).socialModuleEnabled && !userCtx?.isSuperAdmin) {
    throw new Error('O módulo de Redes Sociais não está habilitado para este consultório.');
  }
  await ensureAiTables(tenant.id);
  return tenant;
}

export async function discoverMetaAccountsAction(rawToken: string) {
  await requireSocialEnabledTenant();
  return await discoverMetaAccountsFromToken(rawToken);
}

export async function saveSocialAccountConnectionAction(payload: {
  fbPageId: string;
  fbPageName: string;
  igUserId?: string | null;
  igUsername?: string | null;
  accessToken?: string;
  adAccountId?: string;
  brandPrimaryColor?: string;
  brandAccentColor?: string;
  brandBgColor?: string;
  brandHandle?: string;
  brandHeaderMode?: string;
}) {
  const tenant = await requireSocialEnabledTenant();

  const existing = await prisma.socialAccount.findUnique({
    where: { tenantId: tenant.id },
  });

  const tokenTrimmed = (payload.accessToken || '').trim();
  const accessTokenEnc = tokenTrimmed
    ? encryptText(tokenTrimmed)
    : existing?.accessTokenEnc || null;

  const isConnected = Boolean(accessTokenEnc && (payload.igUserId || payload.fbPageId));

  await prisma.socialAccount.upsert({
    where: { tenantId: tenant.id },
    create: {
      tenantId: tenant.id,
      fbPageId: payload.fbPageId.trim() || null,
      fbPageName: payload.fbPageName.trim() || null,
      igUserId: payload.igUserId?.trim() || null,
      igUsername: payload.igUsername?.trim() || null,
      accessTokenEnc,
      adAccountId: payload.adAccountId?.trim() || null,
      brandPrimaryColor: payload.brandPrimaryColor || '#1F4D36',
      brandAccentColor: payload.brandAccentColor || '#EBF3ED',
      brandBgColor: payload.brandBgColor || '#FBF9F5',
      brandHandle: payload.brandHandle?.trim() || payload.igUsername?.trim() || tenant.instagram || null,
      brandHeaderMode: payload.brandHeaderMode || 'name',
      status: isConnected ? 'connected' : 'disconnected',
      lastVerifiedAt: isConnected ? new Date() : null,
      lastError: null,
    },
    update: {
      fbPageId: payload.fbPageId.trim() || existing?.fbPageId || null,
      fbPageName: payload.fbPageName.trim() || existing?.fbPageName || null,
      igUserId: payload.igUserId !== undefined ? payload.igUserId?.trim() || null : existing?.igUserId,
      igUsername:
        payload.igUsername !== undefined ? payload.igUsername?.trim() || null : existing?.igUsername,
      accessTokenEnc,
      adAccountId:
        payload.adAccountId !== undefined
          ? payload.adAccountId?.trim() || null
          : existing?.adAccountId,
      brandPrimaryColor: payload.brandPrimaryColor || existing?.brandPrimaryColor || '#1F4D36',
      brandAccentColor: payload.brandAccentColor || existing?.brandAccentColor || '#EBF3ED',
      brandBgColor: payload.brandBgColor || existing?.brandBgColor || '#FBF9F5',
      brandHandle:
        payload.brandHandle !== undefined
          ? payload.brandHandle?.trim() || null
          : existing?.brandHandle,
      brandHeaderMode: payload.brandHeaderMode || existing?.brandHeaderMode || 'name',
      status: isConnected ? 'connected' : 'disconnected',
      lastVerifiedAt: isConnected ? new Date() : existing?.lastVerifiedAt,
      lastError: null,
    },
  });

  revalidatePath('/redes-sociais');
  return { success: true };
}

export async function disconnectSocialAccountAction() {
  const tenant = await requireSocialEnabledTenant();

  await prisma.socialAccount.updateMany({
    where: { tenantId: tenant.id },
    data: {
      accessTokenEnc: null,
      status: 'disconnected',
    },
  });

  revalidatePath('/redes-sociais');
  return { success: true };
}

export async function generateSocialDraftWithAiAction(payload: {
  topic: string;
  format: 'carousel' | 'single_image' | 'reels_script';
  toneId?: string;
}) {
  const tenant = await requireSocialEnabledTenant();
  if (!payload.topic || payload.topic.trim().length < 3) {
    throw new Error('Informe um tema para o Agente B.E.M. criar a publicação.');
  }

  return await generateBemSocialPostDraft({
    tenantId: tenant.id,
    topic: payload.topic.trim(),
    format: payload.format,
    toneId: payload.toneId,
  });
}

export async function suggestWeeklyGridAction() {
  const tenant = await requireSocialEnabledTenant();
  return await suggestWeeklySocialTopics(tenant.id);
}

export async function triggerImmediatePublishAction(postId: string) {
  const tenant = await requireSocialEnabledTenant();
  const res = await publishSocialPostNow(tenant.id, postId);
  revalidatePath('/redes-sociais');
  return res;
}

export async function rescheduleSocialPostAction(payload: {
  postId: string;
  dateStr: string;
  timeStr: string;
}) {
  const tenant = await requireSocialEnabledTenant();
  const dt = new Date(`${payload.dateStr}T${payload.timeStr}:00-03:00`);
  if (Number.isNaN(dt.getTime())) {
    throw new Error('Data ou horário inválido.');
  }

  await prisma.socialPost.updateMany({
    where: { id: payload.postId, tenantId: tenant.id },
    data: {
      status: 'scheduled',
      scheduledFor: dt,
      errorMsg: null,
    },
  });

  revalidatePath('/redes-sociais');
  return { success: true };
}

export async function deleteSocialPostAction(postId: string) {
  const tenant = await requireSocialEnabledTenant();

  await prisma.socialPost.deleteMany({
    where: { id: postId, tenantId: tenant.id },
  });

  try {
    const dir = getSocialMediaStorageDir(tenant.id, postId);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch {
    // ignore
  }

  revalidatePath('/redes-sociais');
  return { success: true };
}

export async function syncTenantSocialMetricsAction() {
  const tenant = await requireSocialEnabledTenant();
  const res = await syncSocialMetricsForTenant(tenant.id);
  revalidatePath('/redes-sociais');
  return res;
}

export async function refineSocialLayoutWithAiAction(payload: {
  currentLayout: SocialLayoutConfigMeta;
  userPrompt?: string;
  assets: SocialLayoutAssetMeta[];
}) {
  const tenant = await requireSocialEnabledTenant();
  return await refineSocialLayoutWithAi({
    tenantName: tenant.name,
    hasTenantLogo: Boolean(tenant.logoUrl),
    currentLayout: payload.currentLayout,
    userPrompt: payload.userPrompt,
    assets: payload.assets,
  });
}

// ============================================================================
// FASE 2: CENTRAL DE INTERAÇÕES, RESPOSTAS IA & ALERTAS WHATSAPP
// ============================================================================

export async function syncSocialInteractionsAction() {
  const tenant = await requireSocialEnabledTenant();
  const res = await syncSocialInteractionsForTenant(tenant.id);
  revalidatePath('/redes-sociais');
  return res;
}

export async function replyToInteractionAction(payload: {
  interactionId: string;
  replyText: string;
}) {
  const tenant = await requireSocialEnabledTenant();
  const res = await replyToSocialInteraction({
    tenantId: tenant.id,
    interactionId: payload.interactionId,
    replyText: payload.replyText,
  });
  revalidatePath('/redes-sociais');
  return res;
}

export async function regenerateInteractionReplyAction(payload: {
  interactionId: string;
  toneId?: string;
}) {
  const tenant = await requireSocialEnabledTenant();
  const res = await regenerateInteractionReplyWithTone({
    tenantId: tenant.id,
    interactionId: payload.interactionId,
    toneId: payload.toneId,
  });
  revalidatePath('/redes-sociais');
  return res;
}

export async function ignoreInteractionAction(interactionId: string) {
  const tenant = await requireSocialEnabledTenant();
  await prisma.socialInteraction.updateMany({
    where: { id: interactionId, tenantId: tenant.id },
    data: { status: 'ignored' },
  });
  revalidatePath('/redes-sociais');
  return { success: true };
}

export async function deleteInteractionAction(interactionId: string) {
  const tenant = await requireSocialEnabledTenant();
  await prisma.socialInteraction.deleteMany({
    where: { id: interactionId, tenantId: tenant.id },
  });
  revalidatePath('/redes-sociais');
  return { success: true };
}

export async function convertInteractionToLeadAction(payload: {
  interactionId: string;
  phoneOptional?: string;
}) {
  const tenant = await requireSocialEnabledTenant();
  const res = await convertInteractionToCrmLead({
    tenantId: tenant.id,
    interactionId: payload.interactionId,
    phoneOptional: payload.phoneOptional,
  });
  revalidatePath('/redes-sociais');
  revalidatePath('/captacao');
  return res;
}

export async function saveInteractionAutomationSettingsAction(payload: {
  whatsappNotifyMode: 'leads_questions' | 'all' | 'none';
  whatsappNotifyPhone?: string;
  autoReplyPraise: boolean;
  defaultToneId?: string;
}) {
  const tenant = await requireSocialEnabledTenant();

  await prisma.socialAccount.upsert({
    where: { tenantId: tenant.id },
    create: {
      tenantId: tenant.id,
      whatsappNotifyMode: payload.whatsappNotifyMode,
      whatsappNotifyPhone: payload.whatsappNotifyPhone?.trim() || null,
      autoReplyPraise: payload.autoReplyPraise,
      defaultToneId: payload.defaultToneId || null,
    },
    update: {
      whatsappNotifyMode: payload.whatsappNotifyMode,
      whatsappNotifyPhone: payload.whatsappNotifyPhone?.trim() || null,
      autoReplyPraise: payload.autoReplyPraise,
      defaultToneId: payload.defaultToneId || null,
    },
  });

  revalidatePath('/redes-sociais');
  return { success: true };
}

export async function simulateIncomingInteractionAction(payload: {
  sampleText?: string;
}) {
  const tenant = await requireSocialEnabledTenant();
  const account = await prisma.socialAccount.findUnique({
    where: { tenantId: tenant.id },
  });

  const text =
    payload.sampleText?.trim() ||
    'Olá! Vi esse post e me identifiquei muito com essa tensão constante no peito. Como funciona a sessão com você e você atende online?';

  const ai = await analyzeAndSuggestSocialReply({
    tenantId: tenant.id,
    platform: 'instagram',
    interactionType: 'comment',
    authorName: '@paciente.exemplo',
    content: text,
    postExcerpt: 'Publicação de demonstração (Simulador B.E.M.)',
    toneId: account?.defaultToneId || undefined,
  });

  let alertSent = false;
  const targetPhone = (account?.whatsappNotifyPhone || tenant.whatsapp || '').trim();
  if (targetPhone && (account?.whatsappNotifyMode || 'leads_questions') !== 'none') {
    const instanceName = `bem_${tenant.slug.toLowerCase().replace(/[^a-z0-9_]/g, '')}`;
    const waRes = await sendWhatsAppMessage(
      instanceName,
      targetPhone,
      [
        `🔔 *Teste de Alerta Redes Sociais B.E.M.*`,
        `🔥 *Potencial Paciente Detectado*`,
        `👤 De: *@paciente.exemplo* (Simulação)`,
        `💬 Comentou: _"${text}"_`,
        ``,
        `🧠 *Análise IA:* ${ai.analysis}`,
        `✍️ *Sugestão pronta:* "${ai.suggestedReply}"`,
      ].join('\n')
    );
    alertSent = waRes.success;
  }

  await prisma.socialInteraction.create({
    data: {
      tenantId: tenant.id,
      platform: 'instagram',
      interactionType: 'comment',
      externalId: `sim_${Date.now()}`,
      mediaCaptionExcerpt: 'Simulação de teste de triagem IA e alerta WhatsApp',
      authorName: '@paciente.exemplo',
      content: text,
      category: ai.category,
      aiAnalysis: ai.analysis,
      aiSuggestedReply: ai.suggestedReply,
      status: 'pending',
      whatsappAlertSent: alertSent,
    },
  });

  revalidatePath('/redes-sociais');
  return { success: true, alertSent };
}

// ============================================================================
// FASE 3: GESTOR & COPILOTO IA DE CAMPANHAS PAGAS (META ADS)
// ============================================================================

export async function syncMetaAdCampaignsAction() {
  const tenant = await requireSocialEnabledTenant();
  const res = await syncMetaAdCampaignsForTenant(tenant.id);
  revalidatePath('/redes-sociais');
  return res;
}

export async function generateAdBlueprintWithAiAction(payload: {
  postId?: string;
  customGoal?: string;
  toneId?: string;
}) {
  const tenant = await requireSocialEnabledTenant();
  return await generateBemAdBlueprintWithAi({
    tenantId: tenant.id,
    postId: payload.postId,
    customGoal: payload.customGoal,
    toneId: payload.toneId,
  });
}

export async function createOrBoostCampaignAction(payload: {
  postId?: string;
  name: string;
  dailyBudget: number;
  ageMin: number;
  ageMax: number;
  targetSummary: string;
  adHeadline: string;
  adCopy: string;
  publishToMeta: boolean;
  startActive: boolean;
}) {
  const tenant = await requireSocialEnabledTenant();
  const res = await createOrBoostMetaCampaign({
    tenantId: tenant.id,
    ...payload,
  });
  revalidatePath('/redes-sociais');
  return res;
}

export async function toggleCampaignStatusAction(payload: {
  campaignId: string;
  nextStatus: 'ACTIVE' | 'PAUSED';
}) {
  const tenant = await requireSocialEnabledTenant();
  const res = await toggleMetaCampaignStatus({
    tenantId: tenant.id,
    campaignId: payload.campaignId,
    nextStatus: payload.nextStatus,
  });
  revalidatePath('/redes-sociais');
  return res;
}

export async function updateCampaignDailyBudgetAction(payload: {
  campaignId: string;
  newDailyBudget: number;
}) {
  const tenant = await requireSocialEnabledTenant();
  const res = await updateMetaCampaignDailyBudget({
    tenantId: tenant.id,
    campaignId: payload.campaignId,
    newDailyBudget: payload.newDailyBudget,
  });
  revalidatePath('/redes-sociais');
  return res;
}

export async function deleteAdCampaignAction(campaignId: string) {
  const tenant = await requireSocialEnabledTenant();
  await prisma.socialAdCampaign.deleteMany({
    where: { id: campaignId, tenantId: tenant.id },
  });
  revalidatePath('/redes-sociais');
  return { success: true };
}

export async function analyzeAdPortfolioWithAiAction(sendToWhatsApp?: boolean) {
  const tenant = await requireSocialEnabledTenant();
  const res = await analyzeAdPortfolioWithAi({
    tenantId: tenant.id,
    sendToWhatsApp,
  });
  revalidatePath('/redes-sociais');
  return res;
}
