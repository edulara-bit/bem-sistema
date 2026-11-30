import { prisma } from '@/lib/prisma';
import { decryptText } from '@/lib/crypto';
import { callGeminiText, retrieveBemKnowledge } from '@/lib/ai/rag';
import { DEFAULT_BEM_CORE_PHILOSOPHY } from '@/lib/ai/init-db';
import { sendWhatsAppMessage } from '@/lib/whatsapp';

const GRAPH_API_BASE = 'https://graph.facebook.com/v21.0';

export type AdAiVerdict = 'scale' | 'keep' | 'optimize' | 'pause';

/**
 * Garante o formato oficial "act_123456789" exigido pela Meta Marketing API.
 */
export function normalizeAdAccountId(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  const digitsOnly = cleaned.replace(/^act_/i, '').replace(/\D/g, '');
  if (!digitsOnly) return null;
  return `act_${digitsOnly}`;
}

function computeHeuristicVerdict(params: {
  spend: number;
  clicks: number;
  ctr: number;
  resultsCount: number;
  costPerResult: number;
  status: string;
}): { verdict: AdAiVerdict; recommendation: string } {
  if (params.spend < 15) {
    return {
      verdict: 'keep',
      recommendation:
        'Em fase inicial de aprendizado (menos de R$ 15 investidos). Aguarde acumular mais impressões antes de alterar.',
    };
  }

  if (params.resultsCount === 0 && params.clicks < 4 && params.spend >= 35) {
    return {
      verdict: 'pause',
      recommendation:
        'Investimento sem retorno de conversas ou cliques qualificados. Recomendado pausar e testar um Post Campeão como criativo.',
    };
  }

  if (params.ctr > 0 && params.ctr < 0.85 && params.spend >= 25) {
    return {
      verdict: 'optimize',
      recommendation:
        'Taxa de cliques (CTR) abaixo de 0,85%. Teste uma capa mais direta na dor emocional ou troque para carrossel educativo.',
    };
  }

  if (
    (params.resultsCount >= 3 && params.costPerResult > 0 && params.costPerResult <= 18) ||
    (params.ctr >= 1.6 && params.clicks >= 12)
  ) {
    return {
      verdict: 'scale',
      recommendation:
        'Excelente tração e custo saudável! Você pode escalar o orçamento diário em +20% com segurança.',
    };
  }

  return {
    verdict: 'keep',
    recommendation:
      'Desempenho equilibrado dentro da faixa esperada. Mantenha ativa e acompanhe os contatos no Funil.',
  };
}

/**
 * Sincroniza todas as campanhas e métricas dos últimos 30 dias da Conta de Anúncios Meta do consultório.
 */
export async function syncMetaAdCampaignsForTenant(tenantId: string): Promise<{
  syncedCount: number;
  error?: string;
}> {
  const account = await prisma.socialAccount.findUnique({ where: { tenantId } });
  if (!account || !account.accessTokenEnc || account.status !== 'connected') {
    return { syncedCount: 0, error: 'Conecte primeiro sua conta Meta na aba Conexão Meta.' };
  }

  const actId = normalizeAdAccountId(account.adAccountId);
  if (!actId) {
    return {
      syncedCount: 0,
      error:
        'Informe o ID da sua Conta de Anúncios na aba "Conexão Meta" (ex: 351596738) para sincronizar campanhas.',
    };
  }

  let accessToken = '';
  try {
    accessToken = decryptText(account.accessTokenEnc);
  } catch {
    return { syncedCount: 0, error: 'Token Meta inválido.' };
  }

  try {
    // 1. Lista campanhas da Conta de Anúncios
    const campUrl = `${GRAPH_API_BASE}/${actId}/campaigns?fields=id,name,status,effective_status,objective,daily_budget,lifetime_budget&limit=35&access_token=${encodeURIComponent(
      accessToken
    )}`;
    const campRes = await fetch(campUrl, { signal: AbortSignal.timeout(15000) });
    const campData = await campRes.json();

    if (!campRes.ok || campData?.error) {
      return {
        syncedCount: 0,
        error:
          campData?.error?.message ||
          'A Meta recusou leitura da Conta de Anúncios. Verifique se o Token possui as permissões ads_read e ads_management.',
      };
    }

    const remoteCampaigns: any[] = Array.isArray(campData?.data) ? campData.data : [];

    // 2. Busca insights consolidados dos últimos 30 dias por campanha em uma única chamada
    const insightsMap = new Map<string, any>();
    try {
      const insUrl = `${GRAPH_API_BASE}/${actId}/insights?level=campaign&date_preset=last_30d&fields=campaign_id,spend,impressions,reach,clicks,cpc,ctr,actions&limit=50&access_token=${encodeURIComponent(
        accessToken
      )}`;
      const insRes = await fetch(insUrl, { signal: AbortSignal.timeout(15000) });
      const insData = await insRes.json();
      if (insRes.ok && Array.isArray(insData?.data)) {
        for (const row of insData.data) {
          if (row?.campaign_id) {
            insightsMap.set(String(row.campaign_id), row);
          }
        }
      }
    } catch {
      // Insights podem vir vazios se conta ainda não gastou nos últimos 30 dias
    }

    let syncedCount = 0;

    for (const rc of remoteCampaigns) {
      const extId = String(rc.id);
      const ins = insightsMap.get(extId);

      const spend = Number(ins?.spend || 0);
      const impressions = Number(ins?.impressions || 0);
      const reach = Number(ins?.reach || 0);
      const clicks = Number(ins?.clicks || 0);
      const ctr = Number(ins?.ctr || 0);
      const cpc = Number(ins?.cpc || 0);

      let convResults = 0;
      if (Array.isArray(ins?.actions)) {
        for (const act of ins.actions) {
          const t = String(act?.action_type || '');
          if (
            t === 'onsite_conversion.messaging_conversation_started_7d' ||
            t === 'onsite_conversion.total_messaging_connection' ||
            t === 'lead' ||
            t === 'offsite_conversion.fb_pixel_lead'
          ) {
            convResults += Number(act?.value || 0);
          }
        }
        if (convResults === 0) {
          const linkClick = ins.actions.find((a: any) => a?.action_type === 'link_click');
          if (linkClick) convResults = Number(linkClick.value || 0);
        }
      }

      const costPerResult = convResults > 0 ? spend / convResults : 0;
      const dailyBudgetBrl = rc.daily_budget ? Number(rc.daily_budget) / 100 : 20;
      const normStatus =
        String(rc.effective_status || rc.status || 'PAUSED').toUpperCase() === 'ACTIVE'
          ? 'ACTIVE'
          : 'PAUSED';

      const heur = computeHeuristicVerdict({
        spend,
        clicks,
        ctr,
        resultsCount: convResults,
        costPerResult,
        status: normStatus,
      });

      const existing = await prisma.socialAdCampaign.findFirst({
        where: { tenantId, externalCampaignId: extId },
      });

      if (existing) {
        await prisma.socialAdCampaign.update({
          where: { id: existing.id },
          data: {
            name: String(rc.name || existing.name),
            objective: String(rc.objective || existing.objective),
            status: normStatus,
            dailyBudget: rc.daily_budget ? dailyBudgetBrl : existing.dailyBudget,
            spend,
            impressions,
            reach,
            clicks,
            ctr,
            cpc,
            resultsCount: convResults,
            costPerResult,
            aiVerdict: existing.aiVerdict || heur.verdict,
            aiRecommendation: existing.aiRecommendation || heur.recommendation,
            metricsSyncedAt: new Date(),
            lastError: null,
          },
        });
      } else {
        await prisma.socialAdCampaign.create({
          data: {
            tenantId,
            externalCampaignId: extId,
            name: String(rc.name || 'Campanha Meta Ads'),
            objective: String(rc.objective || 'OUTCOME_TRAFFIC'),
            status: normStatus,
            dailyBudget: dailyBudgetBrl,
            spend,
            impressions,
            reach,
            clicks,
            ctr,
            cpc,
            resultsCount: convResults,
            costPerResult,
            aiVerdict: heur.verdict,
            aiRecommendation: heur.recommendation,
            metricsSyncedAt: new Date(),
          },
        });
      }

      syncedCount++;
    }

    return { syncedCount };
  } catch (err: any) {
    return {
      syncedCount: 0,
      error: err?.message || 'Erro de conexão ao consultar Meta Marketing API.',
    };
  }
}

/**
 * Gera estratégia completa de anúncio B.E.M. (Nome, Copy Ética Persuasiva, Headline do Botão,
 * Público-Alvo e Orçamento sugerido) a partir de um Post Campeão ou tema livre.
 */
export async function generateBemAdBlueprintWithAi(params: {
  tenantId: string;
  postId?: string;
  customGoal?: string;
  toneId?: string;
}): Promise<{
  campaignName: string;
  adHeadline: string;
  adCopy: string;
  targetSummary: string;
  ageMin: number;
  ageMax: number;
  recommendedDailyBudget: number;
}> {
  const [tenant, selectedPost] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: params.tenantId } }),
    params.postId
      ? prisma.socialPost.findFirst({
          where: { id: params.postId, tenantId: params.tenantId },
        })
      : Promise.resolve(null),
  ]);

  const seedQuery =
    params.customGoal ||
    selectedPost?.title ||
    selectedPost?.caption?.slice(0, 120) ||
    'ansiedade bloqueios emocionais bioenergetica sessao online';

  const [rag, tone] = await Promise.all([
    retrieveBemKnowledge({
      tenantId: params.tenantId,
      agentSlug: 'marketing',
      query: seedQuery,
      topK: 3,
    }),
    params.toneId
      ? prisma.aiTonePreset.findFirst({
          where: { id: params.toneId, tenantId: params.tenantId },
        })
      : prisma.aiTonePreset.findFirst({
          where: { tenantId: params.tenantId },
          orderBy: [{ sortOrder: 'asc' }],
        }),
  ]);

  const philosophy = tenant?.aiCorePhilosophy || DEFAULT_BEM_CORE_PHILOSOPHY;
  const systemInstruction = `${philosophy}
---
Você é o Estrategista de Tráfego Pago Ético (Meta Ads) para terapeutas da metodologia B.E.M. ("${
    tenant?.name || 'Consultório B.E.M.'
  }").
${tone ? `Adote o TOM DE CONVERSA (${tone.name}): ${tone.prompt}` : ''}
Diretrizes obrigatórias das Políticas de Anúncios da Meta (Saúde & Bem-estar):
- NUNCA use perguntas diretas acusatórias que geram bloqueio na Meta (evite "Você sofre de depressão?" -> prefira "Quando o cansaço emocional parece não passar mesmo descansando...").
- Não prometa cura milagrosa; gere identificação elegante e convide para chamar no WhatsApp e conhecer como funciona a sessão.`;

  const prompt = `${rag.formattedContext}

Monte a estrutura ideal de uma campanha patrocinada de Clique para WhatsApp / Agendamento.
${
  selectedPost
    ? `Post base selecionado: "${selectedPost.title}"\nLegenda original: "${selectedPost.caption.slice(
        0,
        400
      )}"`
    : `Objetivo/Tema informado: "${seedQuery}"`
}

Retorne OBRIGATORIAMENTE um JSON válido:
{
  "campaignName": "[BEM WhatsApp] Nome claro da campanha",
  "adHeadline": "Chamada curta do botão (máx 38 caracteres, ex: Fale Comigo no WhatsApp)",
  "adCopy": "Texto principal do anúncio compatível com políticas Meta Ads (3 parágrafos curtos + chamada acolhedora)",
  "targetSummary": "Descrição enxuta do público sugerido (ex: Mulheres e Homens 28–55 anos • Brasil Online • Interesses Autoconhecimento, Bem-estar e Terapia)",
  "ageMin": 28,
  "ageMax": 58,
  "recommendedDailyBudget": 25
}`;

  const raw = await callGeminiText({
    prompt,
    systemInstruction,
    jsonMode: true,
  });

  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      return {
        campaignName: String(
          parsed.campaignName || `[BEM WhatsApp] ${selectedPost?.title || 'Captação Sessão'}`
        ),
        adHeadline: String(parsed.adHeadline || 'Agende sua Sessão no WhatsApp').slice(0, 45),
        adCopy: String(parsed.adCopy || selectedPost?.caption || ''),
        targetSummary: String(
          parsed.targetSummary ||
            'Brasil • 28 a 58 anos • Interesses em Autoconhecimento e Saúde Integrativa'
        ),
        ageMin: Math.max(18, Math.min(60, Number(parsed.ageMin || 28))),
        ageMax: Math.max(25, Math.min(65, Number(parsed.ageMax || 58))),
        recommendedDailyBudget: Math.max(10, Number(parsed.recommendedDailyBudget || 25)),
      };
    } catch {
      // fallback abaixo
    }
  }

  return {
    campaignName: `[BEM WhatsApp] ${selectedPost?.title || 'Atendimento Bioenergético'}`,
    adHeadline: 'Converse Comigo pelo WhatsApp',
    adCopy:
      selectedPost?.caption ||
      'Sente que o seu corpo permanece em estado de alerta mesmo quando você tenta descansar?\n\nNa abordagem B.E.M., identificamos e acolhemos os bloqueios emocionais e bioenergéticos que sustentam o desgaste.\n\nToque em "Saiba mais" para conversar diretamente no WhatsApp e conhecer como funciona a sessão.',
    targetSummary: 'Brasil (Online) • 28 a 58 anos • Saúde Emocional & Autoconsciência',
    ageMin: 28,
    ageMax: 58,
    recommendedDailyBudget: 25,
  };
}

/**
 * Cria uma campanha no banco do consultório e, quando solicitado, publica diretamente na Meta Marketing API
 * (Campanha + Conjunto de Anúncios segmentado + Criativo com link direto para o WhatsApp do terapeuta).
 */
export async function createOrBoostMetaCampaign(params: {
  tenantId: string;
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
}): Promise<{
  campaignId: string;
  publishedOnMeta: boolean;
  warning?: string;
}> {
  const [tenant, account, sourcePost] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: params.tenantId } }),
    prisma.socialAccount.findUnique({ where: { tenantId: params.tenantId } }),
    params.postId
      ? prisma.socialPost.findFirst({
          where: { id: params.postId, tenantId: params.tenantId },
        })
      : Promise.resolve(null),
  ]);

  if (!tenant) throw new Error('Consultório não encontrado.');

  // Monta URL direta de clique para o WhatsApp do terapeuta (ou página pública de agendamento)
  const cleanPhone = (tenant.whatsapp || '').replace(/\D/g, '').replace(/^0+/, '');
  const fullPhone =
    cleanPhone && !cleanPhone.startsWith('55') && cleanPhone.length >= 10
      ? `55${cleanPhone}`
      : cleanPhone;

  const appBase =
    process.env.NEXT_PUBLIC_APP_URL && !process.env.NEXT_PUBLIC_APP_URL.includes('localhost')
      ? process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '')
      : 'https://bem.edulara.com.br';

  const destinationUrl = fullPhone
    ? `https://wa.me/${fullPhone}?text=${encodeURIComponent(
        `Olá, ${tenant.name}! Vi sua publicação e gostaria de saber mais sobre a sessão B.E.M.`
      )}`
    : `${appBase}/agendar?slug=${tenant.slug}`;

  const actId = normalizeAdAccountId(account?.adAccountId);
  let externalCampaignId: string | null = null;
  let externalAdSetId: string | null = null;
  let externalAdId: string | null = null;
  let metaWarning: string | undefined;

  if (params.publishToMeta) {
    if (!account?.accessTokenEnc || !actId || !account.fbPageId) {
      metaWarning =
        'Plano de campanha salvo no sistema! Para enviar direto à Meta Ads, verifique se o ID da Conta de Anúncios e a Página FB estão preenchidos na aba Conexão Meta.';
    } else {
      try {
        const accessToken = decryptText(account.accessTokenEnc);
        const desiredStatus = params.startActive ? 'ACTIVE' : 'PAUSED';

        // Passo 1: Criar Campanha (OUTCOME_TRAFFIC — aceita link wa.me universal sem exigir WABA Cloud API)
        const campRes = await fetch(`${GRAPH_API_BASE}/${actId}/campaigns`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: params.name,
            objective: 'OUTCOME_TRAFFIC',
            status: desiredStatus,
            special_ad_categories: ['NONE'],
            is_adset_budget_sharing_enabled: false,
            access_token: accessToken,
          }),
        });
        const campData = await campRes.json();

        if (!campRes.ok || !campData?.id) {
          throw new Error(
            campData?.error?.error_user_msg ||
              campData?.error?.message ||
              'Permissão ads_management necessária no Token Meta para criar campanhas via API.'
          );
        }
        externalCampaignId = String(campData.id);

        // Passo 2: Criar Conjunto de Anúncios (AdSet) em centavos BRL
        const budgetCents = Math.max(1000, Math.round(params.dailyBudget * 100));
        const adSetRes = await fetch(`${GRAPH_API_BASE}/${actId}/adsets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `${params.name} - Público Principal`,
            campaign_id: externalCampaignId,
            daily_budget: budgetCents,
            billing_event: 'IMPRESSIONS',
            optimization_goal: 'LINK_CLICKS',
            bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
            destination_type: 'WEBSITE',
            targeting: {
              geo_locations: { countries: ['BR'] },
              age_min: Math.max(18, params.ageMin || 26),
              age_max: Math.min(65, params.ageMax || 58),
            },
            status: desiredStatus,
            access_token: accessToken,
          }),
        });
        const adSetData = await adSetRes.json();

        if (!adSetRes.ok || !adSetData?.id) {
          throw new Error(
            adSetData?.error?.error_user_msg ||
              adSetData?.error?.message ||
              'Campanha criada no Gerenciador, mas o Conjunto de Anúncios exigiu revisão manual no Meta Ads.'
          );
        }
        externalAdSetId = String(adSetData.id);

        // Passo 3: Criar AdCreative (usando primeira imagem pública do Post Campeão se disponível)
        let pictureUrl: string | undefined;
        if (sourcePost?.mediaUrlsJson) {
          try {
            const urls = JSON.parse(sourcePost.mediaUrlsJson);
            if (Array.isArray(urls) && urls[0]?.startsWith('https://')) {
              pictureUrl = urls[0];
            }
          } catch {
            // ignore
          }
        }

        const linkData: Record<string, any> = {
          link: destinationUrl,
          message: params.adCopy,
          name: params.adHeadline,
          call_to_action: {
            type: 'LEARN_MORE',
            value: { link: destinationUrl },
          },
        };
        if (pictureUrl) {
          linkData.picture = pictureUrl;
        }

        const objectStorySpec: Record<string, any> = {
          page_id: account.fbPageId,
          link_data: linkData,
        };
        if (account.igUserId) {
          objectStorySpec.instagram_actor_id = account.igUserId;
        }

        const creativeRes = await fetch(`${GRAPH_API_BASE}/${actId}/adcreatives`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `Criativo - ${params.name}`,
            object_story_spec: objectStorySpec,
            access_token: accessToken,
          }),
        });
        const creativeData = await creativeRes.json();

        if (creativeRes.ok && creativeData?.id) {
          const adRes = await fetch(`${GRAPH_API_BASE}/${actId}/ads`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: `Anúncio - ${params.name}`,
              adset_id: externalAdSetId,
              creative: { creative_id: String(creativeData.id) },
              status: desiredStatus,
              access_token: accessToken,
            }),
          });
          const adData = await adRes.json();
          if (adRes.ok && adData?.id) {
            externalAdId = String(adData.id);
          } else {
            metaWarning =
              adData?.error?.error_user_msg ||
              adData?.error?.message ||
              'Campanha e Conjunto criados na Meta! Finalize apenas a seleção da mídia no Gerenciador de Anúncios.';
          }
        } else {
          metaWarning =
            creativeData?.error?.error_user_msg ||
            creativeData?.error?.message ||
            'Campanha e Conjunto criados na Meta! Associe o post criativo no Gerenciador de Anúncios.';
        }
      } catch (err: any) {
        metaWarning = err?.message || 'Plano salvo localmente; verifique permissões Meta Ads.';
      }
    }
  }

  const saved = await prisma.socialAdCampaign.create({
    data: {
      tenantId: params.tenantId,
      postId: params.postId || null,
      externalCampaignId,
      externalAdSetId,
      externalAdId,
      name: params.name.trim(),
      objective: 'OUTCOME_TRAFFIC',
      status: externalCampaignId ? (params.startActive ? 'ACTIVE' : 'PAUSED') : 'DRAFT',
      dailyBudget: params.dailyBudget,
      targetSummary: params.targetSummary,
      adHeadline: params.adHeadline,
      adCopy: params.adCopy,
      whatsappDestinationUrl: destinationUrl,
      aiVerdict: 'keep',
      aiRecommendation: externalCampaignId
        ? 'Campanha criada! Recomendado acompanhar as primeiras 48h antes de alterar orçamento.'
        : 'Plano estruturado pela IA pronto para ativação.',
      lastError: metaWarning || null,
    },
  });

  return {
    campaignId: saved.id,
    publishedOnMeta: Boolean(externalCampaignId),
    warning: metaWarning,
  };
}

/**
 * Pausa ou Ativa uma campanha em 1 clique diretamente na Meta Marketing API.
 */
export async function toggleMetaCampaignStatus(params: {
  tenantId: string;
  campaignId: string;
  nextStatus: 'ACTIVE' | 'PAUSED';
}): Promise<{ success: boolean; error?: string }> {
  const [account, camp] = await Promise.all([
    prisma.socialAccount.findUnique({ where: { tenantId: params.tenantId } }),
    prisma.socialAdCampaign.findFirst({
      where: { id: params.campaignId, tenantId: params.tenantId },
    }),
  ]);

  if (!camp) return { success: false, error: 'Campanha não localizada.' };

  if (camp.externalCampaignId && account?.accessTokenEnc) {
    try {
      const accessToken = decryptText(account.accessTokenEnc);
      const res = await fetch(`${GRAPH_API_BASE}/${camp.externalCampaignId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: params.nextStatus,
          access_token: accessToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || data?.error) {
        return {
          success: false,
          error:
            data?.error?.error_user_msg ||
            data?.error?.message ||
            'Não foi possível alterar o status na Meta Ads.',
        };
      }
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro de rede na Meta API.' };
    }
  }

  await prisma.socialAdCampaign.update({
    where: { id: camp.id },
    data: { status: params.nextStatus, lastError: null },
  });

  return { success: true };
}

/**
 * Atualiza o orçamento diário (R$) da campanha/conjunto.
 */
export async function updateMetaCampaignDailyBudget(params: {
  tenantId: string;
  campaignId: string;
  newDailyBudget: number;
}): Promise<{ success: boolean; error?: string }> {
  const cleanBudget = Math.max(6, Number(params.newDailyBudget || 20));
  const [account, camp] = await Promise.all([
    prisma.socialAccount.findUnique({ where: { tenantId: params.tenantId } }),
    prisma.socialAdCampaign.findFirst({
      where: { id: params.campaignId, tenantId: params.tenantId },
    }),
  ]);

  if (!camp) return { success: false, error: 'Campanha não encontrada.' };

  const targetMetaObjectId = camp.externalAdSetId || camp.externalCampaignId;
  if (targetMetaObjectId && account?.accessTokenEnc) {
    try {
      const accessToken = decryptText(account.accessTokenEnc);
      const res = await fetch(`${GRAPH_API_BASE}/${targetMetaObjectId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          daily_budget: Math.round(cleanBudget * 100),
          access_token: accessToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || data?.error) {
        // Alguns conjuntos gerenciados no nível do AdSet exigem edição no AdSet; se não tivermos externalAdSetId, avisa amigavelmente
        return {
          success: false,
          error:
            data?.error?.error_user_msg ||
            data?.error?.message ||
            'Esta campanha gerencia o orçamento dentro do Conjunto de Anúncios no Meta Ads.',
        };
      }
    } catch (err: any) {
      return { success: false, error: err?.message || 'Falha ao atualizar orçamento.' };
    }
  }

  await prisma.socialAdCampaign.update({
    where: { id: camp.id },
    data: { dailyBudget: cleanBudget },
  });

  return { success: true };
}

/**
 * Copiloto de Performance IA: analisa todas as campanhas do consultório cruzando com Leads captados
 * nos últimos 30 dias, atualiza o veredito individual e opcionalmente envia resumo no WhatsApp!
 */
export async function analyzeAdPortfolioWithAi(params: {
  tenantId: string;
  sendToWhatsApp?: boolean;
}): Promise<{
  executiveSummary: string;
  priorityActions: string[];
  whatsappSent: boolean;
}> {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [tenant, account, campaigns, socialLeadsCount, convertedLeadsCount] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: params.tenantId } }),
    prisma.socialAccount.findUnique({ where: { tenantId: params.tenantId } }),
    prisma.socialAdCampaign.findMany({
      where: { tenantId: params.tenantId },
      orderBy: [{ status: 'asc' }, { spend: 'desc' }],
    }),
    prisma.lead.count({
      where: {
        tenantId: params.tenantId,
        source: { in: ['instagram', 'facebook'] },
        createdAt: { gte: thirtyDaysAgo },
      },
    }),
    prisma.lead.count({
      where: {
        tenantId: params.tenantId,
        source: { in: ['instagram', 'facebook'] },
        stage: { in: ['scheduled', 'converted'] },
        createdAt: { gte: thirtyDaysAgo },
      },
    }),
  ]);

  if (campaigns.length === 0) {
    return {
      executiveSummary:
        'Nenhuma campanha cadastrada ou sincronizada ainda. Clique em "Sincronizar Meta Ads" ou crie sua primeira campanha a partir de um Post Campeão.',
      priorityActions: [
        'Escolha seu post orgânico com mais salvamentos e clique em "Impulsionar Post Campeão".',
        'Comece com R$ 20 a R$ 25/dia direcionando para conversa no WhatsApp.',
      ],
      whatsappSent: false,
    };
  }

  const totalSpend = campaigns.reduce((s, c) => s + (c.spend || 0), 0);
  const totalResults = campaigns.reduce((s, c) => s + (c.resultsCount || 0), 0);

  const prompt = `Você é o Gestor de Tráfego Sênior e Copiloto Financeiro do consultório terapêutico "${
    tenant?.name || 'B.E.M.'
  }" (ticket médio da sessão: R$ ${(tenant?.consultationPrice || 220).toFixed(2)}).

DADOS REAIS DOS ÚLTIMOS 30 DIAS:
- Investimento total em anúncios: R$ ${totalSpend.toFixed(2)}
- Resultados/Conversas atribuídas na Meta: ${totalResults}
- Leads de Instagram/Facebook registrados no Funil BEM: ${socialLeadsCount} (${convertedLeadsCount} já agendados/convertidos)

CAMPANHAS:
${campaigns
  .map(
    (c) =>
      `- ID "${c.id}" | Nome: "${c.name}" | Status: ${c.status} | Orçamento/dia: R$ ${c.dailyBudget.toFixed(
        2
      )} | Gasto: R$ ${c.spend.toFixed(2)} | Alcance: ${c.reach} | Cliques: ${
        c.clicks
      } | CTR: ${c.ctr.toFixed(2)}% | Resultados: ${
        c.resultsCount
      } | Custo/Resultado: R$ ${c.costPerResult.toFixed(2)}`
  )
  .join('\n')}

Analise objetivamente e retorne um JSON válido:
{
  "executiveSummary": "Diagnóstico executivo claro (2 a 3 frases) dizendo se o investimento está saudável e o que merece atenção",
  "priorityActions": [
    "Ação prática 1 (ex: Pausar campanha X ou aumentar orçamento da campanha Y)",
    "Ação prática 2"
  ],
  "campaignUpdates": [
    {
      "id": "id da campanha",
      "verdict": "scale | keep | optimize | pause",
      "recommendation": "Orientação curta e direta para este anúncio"
    }
  ]
}`;

  let executiveSummary = `Nos últimos 30 dias, foram investidos R$ ${totalSpend.toFixed(
    2
  )} gerando ${totalResults} conversas/cliques qualificados e ${socialLeadsCount} leads no Funil.`;
  let priorityActions: string[] = [
    'Mantenha ativas apenas as campanhas com CTR acima de 1% e custo por conversa inferior a R$ 18.',
    'Use a aba Interações & IA para responder em poucos minutos quem comentou nos anúncios.',
  ];

  const raw = await callGeminiText({ prompt, jsonMode: true });
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed.executiveSummary) executiveSummary = String(parsed.executiveSummary);
      if (Array.isArray(parsed.priorityActions) && parsed.priorityActions.length > 0) {
        priorityActions = parsed.priorityActions.map((x: any) => String(x));
      }
      if (Array.isArray(parsed.campaignUpdates)) {
        const validVerdicts: AdAiVerdict[] = ['scale', 'keep', 'optimize', 'pause'];
        for (const upd of parsed.campaignUpdates) {
          if (!upd?.id) continue;
          const v: AdAiVerdict = validVerdicts.includes(upd.verdict) ? upd.verdict : 'keep';
          await prisma.socialAdCampaign.updateMany({
            where: { id: String(upd.id), tenantId: params.tenantId },
            data: {
              aiVerdict: v,
              aiRecommendation: upd.recommendation ? String(upd.recommendation) : undefined,
            },
          });
        }
      }
    } catch {
      // mantém resumo heurístico
    }
  }

  let whatsappSent = false;
  if (params.sendToWhatsApp && tenant) {
    const targetPhone = (account?.whatsappNotifyPhone || tenant.whatsapp || '').trim();
    if (targetPhone) {
      const instanceName = `bem_${tenant.slug.toLowerCase().replace(/[^a-z0-9_]/g, '')}`;
      const reportText = [
        `📊 * Diagnóstico Meta Ads — ${tenant.name}*`,
        `💰 Investido (30d): *R$ ${totalSpend.toFixed(2)}*`,
        `💬 Conversas/Resultados: *${totalResults}*`,
        `🎯 Leads no Funil BEM: *${socialLeadsCount}*`,
        ``,
        `🧠 *Resumo do Copiloto IA:*`,
        executiveSummary,
        ``,
        `✅ *Próximas Ações Recomendadas:*`,
        ...priorityActions.map((a, idx) => `${idx + 1}. ${a}`),
      ].join('\n');

      const waRes = await sendWhatsAppMessage(instanceName, targetPhone, reportText);
      whatsappSent = waRes.success;
    }
  }

  return { executiveSummary, priorityActions, whatsappSent };
}
