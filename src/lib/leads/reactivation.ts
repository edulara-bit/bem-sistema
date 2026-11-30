import { prisma } from '@/lib/prisma';
import { decryptText } from '@/lib/crypto';
import { callGeminiText, retrieveBemKnowledge } from '@/lib/ai/rag';
import { DEFAULT_BEM_CORE_PHILOSOPHY } from '@/lib/ai/init-db';
import { sendWhatsAppMessage } from '@/lib/whatsapp';

export type ReactivationAngle =
  | 'warm_checkin'
  | 'schedule_opening'
  | 'bem_insight'
  | 'first_contact';

export interface ParsedBulkLead {
  name: string;
  phone: string;
  demand?: string;
}

export function normalizePhoneDigits(raw: string): string {
  return String(raw || '')
    .replace(/\D/g, '')
    .replace(/^0+/, '');
}

/**
 * Extrai lista de leads (Nome, Telefone e Observação opcional) a partir de texto colado ou CSV.
 * Aceita separadores vírgula, ponto-e-vírgula, tabulação ou traço.
 */
export function parseBulkLeadsText(rawText: string): ParsedBulkLead[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedBulkLead[] = [];
  const seenPhones = new Set<string>();

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (
      (lower.includes('nome') && (lower.includes('telefone') || lower.includes('celular') || lower.includes('whatsapp'))) ||
      (lower.startsWith('name') && lower.includes('phone'))
    ) {
      continue;
    }

    // Tenta dividir por ; , \t ou " - "
    const parts = line
      .split(/[;\t,]|(?:\s+-\s+)/)
      .map((p) => p.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean);

    let name = '';
    let phone = '';
    let demand = '';

    if (parts.length >= 2) {
      // Descobre qual coluna tem o telefone (8+ dígitos)
      const phoneIdx = parts.findIndex((p) => normalizePhoneDigits(p).length >= 8);
      if (phoneIdx !== -1) {
        phone = normalizePhoneDigits(parts[phoneIdx]);
        const remaining = parts.filter((_, idx) => idx !== phoneIdx);
        name = remaining[0] || '';
        demand = remaining.slice(1).join(' - ');
      }
    } else {
      // Linha livre ex: "Maria Silva 19 99999-8888"
      const phoneMatch = line.match(/(\+?\d[\d\s().-]{7,}\d)/);
      if (phoneMatch) {
        phone = normalizePhoneDigits(phoneMatch[1]);
        name = line
          .replace(phoneMatch[1], '')
          .replace(/^[-,;:\s]+|[-,;:\s]+$/g, '')
          .trim();
      }
    }

    if (!phone || phone.length < 10) continue;
    if (!name) name = 'Contato WhatsApp';

    const dedupKey = phone.startsWith('55') && phone.length >= 12 ? phone.slice(2) : phone;
    if (seenPhones.has(dedupKey)) continue;
    seenPhones.add(dedupKey);

    results.push({
      name,
      phone,
      demand: demand || undefined,
    });
  }

  return results;
}

/**
 * Gera mensagem acolhedora e ética de retomada (ou primeiro contato) no WhatsApp,
 * personalizada com o primeiro nome do lead, Tom de Conversa do consultório e Base B.E.M.
 */
export async function generateBemLeadReactivationMessage(params: {
  tenantId: string;
  leadName: string;
  demand?: string | null;
  modality?: string;
  angle: ReactivationAngle;
  toneId?: string;
  variationHint?: number;
}): Promise<string> {
  const firstName = (params.leadName || 'Olá').trim().split(/\s+/)[0];

  const [tenant, tone, agentCfg, rag] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: params.tenantId } }),
    params.toneId
      ? prisma.aiTonePreset.findFirst({
          where: { id: params.toneId, tenantId: params.tenantId },
        })
      : prisma.aiTonePreset.findFirst({
          where: { tenantId: params.tenantId },
          orderBy: [{ sortOrder: 'asc' }],
        }),
    prisma.aiAgentConfig.findFirst({
      where: { tenantId: params.tenantId, slug: 'expansao' },
    }),
    retrieveBemKnowledge({
      tenantId: params.tenantId,
      agentSlug: 'expansao',
      query: params.demand || 'acolhimento bioenergetica equilibrio emocional sessao',
      topK: 2,
    }),
  ]);

  const therapistName = tenant?.name || 'Terapeuta B.E.M.';
  const philosophy = tenant?.aiCorePhilosophy || DEFAULT_BEM_CORE_PHILOSOPHY;

  const angleInstructions: Record<ReactivationAngle, string> = {
    warm_checkin:
      'RETOMADA LEVE DE CUIDADO: A pessoa conversou com o terapeuta há algum tempo pelo WhatsApp, mas a conversa esfriou e ela não chegou a agendar. Escreva uma mensagem super humana, sem tom de venda ou cobrança ("oi sumido" é proibido), apenas lembrando gentilmente da conversa anterior, perguntando como ela tem se sentido ultimamente e deixando a porta aberta caso sinta que é um bom momento.',
    schedule_opening:
      'ABERTURA DE HORÁRIOS: A pessoa demonstrou interesse tempos atrás. Diga com leveza e naturalidade que você estava organizando a agenda desta semana, lembrou da conversa de vocês e quis avisar que abriu alguns horários pontuais caso faça sentido retomar agora.',
    bem_insight:
      'TOQUE BIOENERGÉTICO B.E.M.: Retome o contato trazendo uma brevíssima reflexão acolhedora sobre escutar os sinais do corpo/emoções no dia a dia (conectada discretamente ao contexto, se houver, sem ser invasivo) e pergunte como ela está.',
    first_contact:
      'PRIMEIRO ACOLHIMENTO: Novo interessado que acabou de deixar contato. Acolha com calor humano, valide a busca e convide para alinhar o melhor horário para a sessão.',
  };

  const systemInstruction = `${philosophy}
---
${agentCfg?.systemPrompt || ''}
Você está redigindo uma mensagem individual de WhatsApp em nome de "${therapistName}".
${tone ? `Adote estritamente o TOM DE CONVERSA (${tone.name}): ${tone.prompt}` : ''}
Regras obrigatórias:
- Escreva APENAS o texto final da mensagem pronta para enviar no WhatsApp (sem aspas em volta, sem títulos e sem explicações).
- Mensagem curta, fluida e genuína (2 a 3 parágrafos curtos, parecendo digitada pessoalmente pelo terapeuta no WhatsApp).
- Se NÃO houver demanda/contexto anotado, NÃO invente sintomas; fale de forma acolhedora e aberta.
${
  params.variationHint !== undefined
    ? `- Use variação natural de vocabulário #${(params.variationHint % 5) + 1} para soar espontâneo.`
    : ''
}`;

  const prompt = `${rag.formattedContext}

DADOS DO CONTATO:
- Primeiro nome: ${firstName}
- Nome completo: ${params.leadName}
- Contexto/Anotação anterior: ${
    params.demand && params.demand.trim()
      ? `"${params.demand.trim()}"`
      : 'Sem anotação específica (apenas sabemos que demonstrou interesse tempos atrás)'
  }
- Modalidade preferida: ${params.modality === 'in_person' ? 'Presencial' : 'Online ou Presencial'}

ESTRATÉGIA ESCOLHIDA:
${angleInstructions[params.angle]}`;

  const generated = await callGeminiText({
    prompt,
    systemInstruction,
  });

  if (generated && generated.trim().length > 20) {
    return generated.trim().replace(/^["']|["']$/g, '');
  }

  // Fallbacks naturais e elegantes caso a API de IA oscile
  if (params.angle === 'schedule_opening') {
    return `Olá, ${firstName}! Tudo bem com você?\n\nEstava organizando os horários de atendimento desta semana aqui no consultório e lembrei da nossa conversa um tempo atrás.\n\nComo você tem passado? Se sentir que agora é um bom momento para olharmos para você com calma, me avise por aqui que te passo as opções livres.`;
  }
  if (params.angle === 'bem_insight') {
    return `Olá, ${firstName}! Espero que esteja tudo bem por aí.\n\nHoje lembrei da nossa conversa anterior e quis passar para saber como você tem se sentido ultimamente. Muitas vezes na correria acabamos deixando nossos próprios sinais em segundo plano.\n\nSe fizer sentido retomarmos nossa conversa sem pressa, fico por aqui à disposição!`;
  }
  if (params.angle === 'first_contact') {
    return `Olá, ${firstName}! Que alegria receber seu contato aqui no consultório.\n\nVi seu interesse em conhecer a sessão e será um prazer te ouvir e explicar como trabalhamos. Qual período do dia costuma ficar mais tranquilo para você?`;
  }

  return `Olá, ${firstName}! Tudo bem por aí?\n\nLembrei da nossa conversa um tempo atrás aqui no WhatsApp e passei apenas para saber como você tem estado ultimamente.\n\nSem qualquer pressa — se sentir que posso te ajudar neste momento, é só me chamar por aqui!`;
}

/**
 * Processa envios pendentes vencidos da Fila Segura de Retomada de Leads (respeitando cadência anti-bloqueio).
 * Chamado automaticamente pelos Crons da VPS e pelo monitor ao vivo da tela /captacao.
 */
export async function processDueLeadReactivations(onlyTenantId?: string): Promise<{
  sentCount: number;
  failedCount: number;
  remainingInQueue: number;
}> {
  const now = new Date();

  const dueLeads = await prisma.lead.findMany({
    where: {
      ...(onlyTenantId ? { tenantId: onlyTenantId } : {}),
      reactivationStatus: 'queued',
      reactivationScheduledAt: { lte: now },
      tenant: { isActive: true },
    },
    include: { tenant: true },
    orderBy: { reactivationScheduledAt: 'asc' },
    take: onlyTenantId ? 1 : 4, // Máximo 1 por consultório por ciclo curto para cadência ultra segura
  });

  let sentCount = 0;
  let failedCount = 0;
  const processedTenants = new Set<string>();

  for (const lead of dueLeads) {
    // Garante no máximo 1 disparo por consultório por chamada para nunca enviar rajada
    if (processedTenants.has(lead.tenantId)) continue;
    processedTenants.add(lead.tenantId);

    const phone = decryptText(lead.phoneEnc);
    const msg = (lead.reactivationMessage || '').trim();
    const instanceName =
      lead.tenant.whatsappInstanceName ||
      `bem_${lead.tenant.slug.toLowerCase().replace(/[^a-z0-9_]/g, '')}`;

    if (!phone || !msg) {
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          reactivationStatus: 'failed',
          reactivationError: 'Telefone ou mensagem ausente.',
        },
      });
      failedCount++;
      continue;
    }

    const res = await sendWhatsAppMessage(instanceName, phone, msg);
    if (res.success) {
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          reactivationStatus: 'sent',
          reactivationError: null,
          lastContactedAt: new Date(),
          stage:
            lead.stage === 'cold_lead' || lead.stage === 'new_lead'
              ? 'contacted'
              : lead.stage,
        },
      });
      sentCount++;
    } else {
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          reactivationStatus: 'failed',
          reactivationError:
            res.error || 'WhatsApp desconectado. Verifique o QR Code em Configurações.',
        },
      });
      failedCount++;
    }
  }

  const remainingInQueue = await prisma.lead.count({
    where: {
      ...(onlyTenantId ? { tenantId: onlyTenantId } : {}),
      reactivationStatus: 'queued',
    },
  });

  return { sentCount, failedCount, remainingInQueue };
}
