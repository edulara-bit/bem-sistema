import { prisma } from '@/lib/prisma';
import { decryptText, encryptText } from '@/lib/crypto';
import { callGeminiText, retrieveBemKnowledge } from '@/lib/ai/rag';
import { DEFAULT_BEM_CORE_PHILOSOPHY } from '@/lib/ai/init-db';
import { sendWhatsAppMessage } from '@/lib/whatsapp';

const GRAPH_API_BASE = 'https://graph.facebook.com/v21.0';

export type InteractionCategory = 'hot_lead' | 'question' | 'praise' | 'spam';

function fallbackClassifyAndReply(params: {
  authorName: string;
  content: string;
  clinicName: string;
}): {
  category: InteractionCategory;
  analysis: string;
  suggestedReply: string;
} {
  const txt = (params.content || '').toLowerCase();
  const handleClean = params.authorName.replace(/^@/, '');

  const isSpam =
    txt.includes('ganhe dinheiro') ||
    txt.includes('cripto') ||
    txt.includes('seguidores') ||
    txt.includes('http://') ||
    txt.includes('t.me/');

  if (isSpam) {
    return {
      category: 'spam',
      analysis: 'Comentário promocional/irrelevante detectado.',
      suggestedReply: '',
    };
  }

  const isHotLead =
    txt.includes('valor') ||
    txt.includes('preço') ||
    txt.includes('preco') ||
    txt.includes('quanto custa') ||
    txt.includes('sessão') ||
    txt.includes('sessao') ||
    txt.includes('consulta') ||
    txt.includes('agenda') ||
    txt.includes('horário') ||
    txt.includes('horario') ||
    txt.includes('atende') ||
    txt.includes('online') ||
    txt.includes('presencial') ||
    txt.includes('preciso de ajuda') ||
    txt.includes('quero marcar') ||
    txt.includes('como funciona');

  if (isHotLead) {
    return {
      category: 'hot_lead',
      analysis: 'Potencial paciente demonstrando interesse direto em sessão ou informações de atendimento.',
      suggestedReply: `Olá, ${handleClean}! Que alegria receber sua mensagem. Te enviei as informações pelo Direct (ou se preferir, acesse o link de WhatsApp na nossa bio) para conversarmos com calma sobre o seu momento!`,
    };
  }

  const isQuestion =
    txt.includes('?') ||
    txt.includes('como ') ||
    txt.includes('por que') ||
    txt.includes('porque') ||
    txt.includes('qual ') ||
    txt.includes('dúvida') ||
    txt.includes('duvida');

  if (isQuestion) {
    return {
      category: 'question',
      analysis: 'Seguidor fazendo pergunta ou buscando esclarecimento sobre o tema.',
      suggestedReply: `Olá, ${handleClean}! Excelente pergunta. Na abordagem B.E.M., olhamos sempre para a raiz emocional que o corpo sinaliza. Se quiser me contar um pouco mais no Direct, será um prazer te orientar!`,
    };
  }

  return {
    category: 'praise',
    analysis: 'Comentário positivo de identificação ou agradecimento.',
    suggestedReply: `Muito obrigado pelo carinho, ${handleClean}! Que essa reflexão traga ainda mais consciência e leveza para o seu dia.`,
  };
}

/**
 * Classifica o comentário/mensagem e redige sugestão de resposta alinhada à Base B.E.M. e ao Tom do consultório.
 */
export async function analyzeAndSuggestSocialReply(params: {
  tenantId: string;
  platform: 'instagram' | 'facebook';
  interactionType: 'comment' | 'dm';
  authorName: string;
  content: string;
  postExcerpt?: string | null;
  toneId?: string | null;
}): Promise<{
  category: InteractionCategory;
  analysis: string;
  suggestedReply: string;
}> {
  const [tenant, account, rag] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: params.tenantId } }),
    prisma.socialAccount.findUnique({ where: { tenantId: params.tenantId } }),
    retrieveBemKnowledge({
      tenantId: params.tenantId,
      agentSlug: 'marketing',
      query: params.content,
      topK: 3,
    }),
  ]);

  const effectiveToneId = params.toneId || account?.defaultToneId || undefined;
  const selectedTone = effectiveToneId
    ? await prisma.aiTonePreset.findFirst({
        where: { id: effectiveToneId, tenantId: params.tenantId },
      })
    : await prisma.aiTonePreset.findFirst({
        where: { tenantId: params.tenantId },
        orderBy: [{ sortOrder: 'asc' }],
      });

  const clinicName = tenant?.name || 'Consultório B.E.M.';
  const philosophy = tenant?.aiCorePhilosophy || DEFAULT_BEM_CORE_PHILOSOPHY;

  const systemInstruction = `${philosophy}
---
Você é o Copiloto de Relacionamento e Triagem nas Redes Sociais do consultório "${clinicName}".
${
  selectedTone
    ? `Adote o seguinte TOM DE CONVERSA (${selectedTone.name}): ${selectedTone.prompt}`
    : ''
}
Regras importantes:
- Nunca exponha dados sensíveis nem faça diagnósticos clínicos nos comentários públicos.
- Se a pessoa perguntar preço, agenda, como funciona a sessão ou relatar um sofrimento querendo ajuda ("hot_lead"), acolha com empatia genuína e convide para chamar no Direct ou clicar no link da bio (WhatsApp) para conversar reservadamente.
- Mantenha a resposta concisa, calorosa e natural (ideal entre 120 e 280 caracteres para comentários).`;

  const prompt = `${rag.formattedContext}

Analise esta interação recebida no ${
    params.platform === 'instagram' ? 'Instagram' : 'Facebook'
  } (${params.interactionType === 'dm' ? 'Mensagem Direta' : 'Comentário Público'}):
- Autor: ${params.authorName}
- Contexto do Post: ${params.postExcerpt || 'Publicação da página'}
- Mensagem recebida: "${params.content}"

Classifique em uma das 4 categorias:
- "hot_lead": demonstra interesse em sessão, pergunta valores/agenda/endereço/online ou pede ajuda para uma dor emocional/física.
- "question": dúvida sobre o conteúdo/conceito bioenergético do post.
- "praise": elogio, gratidão, emoji ou identificação positiva simples.
- "spam": propaganda, link suspeito ou ofensa.

Retorne OBRIGATORIAMENTE um JSON válido:
{
  "category": "hot_lead | question | praise | spam",
  "analysis": "Resumo de 1 frase curta para o terapeuta sobre o que a pessoa deseja",
  "suggestedReply": "Texto pronto da resposta (vazio se for spam)"
}`;

  const raw = await callGeminiText({
    prompt,
    systemInstruction,
    jsonMode: true,
  });

  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const validCats: InteractionCategory[] = ['hot_lead', 'question', 'praise', 'spam'];
      const cat: InteractionCategory = validCats.includes(parsed?.category)
        ? parsed.category
        : 'praise';
      return {
        category: cat,
        analysis: String(parsed?.analysis || 'Interação analisada pelo agente B.E.M.'),
        suggestedReply: String(parsed?.suggestedReply || ''),
      };
    } catch {
      // fallback abaixo
    }
  }

  return fallbackClassifyAndReply({
    authorName: params.authorName,
    content: params.content,
    clinicName,
  });
}

/**
 * Envia aviso no WhatsApp do terapeuta quando uma nova interação relevante chega nas redes sociais.
 */
async function notifyTherapistOnWhatsApp(params: {
  tenantSlug: string;
  tenantWhatsapp: string | null;
  notifyMode: string;
  notifyPhone: string | null;
  platform: string;
  interactionType: string;
  authorName: string;
  content: string;
  category: InteractionCategory;
  aiAnalysis: string;
  aiSuggestedReply: string;
}): Promise<boolean> {
  if (params.notifyMode === 'none' || params.category === 'spam') return false;
  if (
    params.notifyMode === 'leads_questions' &&
    params.category !== 'hot_lead' &&
    params.category !== 'question'
  ) {
    return false;
  }

  const targetPhone = (params.notifyPhone || params.tenantWhatsapp || '').trim();
  if (!targetPhone) return false;

  const instanceName = `bem_${params.tenantSlug.toLowerCase().replace(/[^a-z0-9_]/g, '')}`;
  const catLabel =
    params.category === 'hot_lead'
      ? '🔥 *Potencial Paciente (Lead Quente)*'
      : params.category === 'question'
      ? '💬 *Dúvida de Seguidor*'
      : '💚 *Novo Comentário / Elogio*';

  const netLabel = params.platform === 'instagram' ? 'Instagram' : 'Facebook';
  const kindLabel = params.interactionType === 'dm' ? 'Direct' : 'Comentário';

  const msg = [
    `🔔 *Alerta Redes Sociais B.E.M.*`,
    `${catLabel}`,
    `📍 Canal: ${netLabel} (${kindLabel})`,
    `👤 De: *${params.authorName}*`,
    `💬 Escreveu: _"${params.content.slice(0, 280)}"_`,
    ``,
    `🧠 *Análise IA:* ${params.aiAnalysis}`,
    params.aiSuggestedReply
      ? `\n✍️ *Resposta sugerida:*\n"${params.aiSuggestedReply}"`
      : '',
    ``,
    `👉 Acesse *Redes Sociais > Interações* no sistema B.E.M. para responder em 1 clique.`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await sendWhatsAppMessage(instanceName, targetPhone, msg);
    return res.success;
  } catch {
    return false;
  }
}

/**
 * Envia a resposta oficial na Meta Graph API (comentário IG, comentário FB ou Direct)
 * e atualiza o status no banco do consultório.
 */
export async function replyToSocialInteraction(params: {
  tenantId: string;
  interactionId: string;
  replyText: string;
}): Promise<{ success: boolean; error?: string }> {
  const cleanReply = params.replyText.trim();
  if (!cleanReply) {
    return { success: false, error: 'Escreva o texto da resposta antes de enviar.' };
  }

  const [account, interaction] = await Promise.all([
    prisma.socialAccount.findUnique({ where: { tenantId: params.tenantId } }),
    prisma.socialInteraction.findFirst({
      where: { id: params.interactionId, tenantId: params.tenantId },
    }),
  ]);

  if (!interaction) {
    return { success: false, error: 'Interação não localizada neste consultório.' };
  }
  if (!account || !account.accessTokenEnc || account.status !== 'connected') {
    return {
      success: false,
      error: 'Conecte primeiro a conta Instagram/Facebook deste consultório.',
    };
  }

  let accessToken = '';
  try {
    accessToken = decryptText(account.accessTokenEnc);
  } catch {
    return { success: false, error: 'Falha ao ler token Meta criptografado.' };
  }

  try {
    if (interaction.externalId.startsWith('sim_')) {
      await prisma.socialInteraction.update({
        where: { id: interaction.id },
        data: {
          status: 'replied',
          replyText: cleanReply,
          repliedAt: new Date(),
        },
      });
      return { success: true };
    }

    if (interaction.interactionType === 'comment' && interaction.platform === 'instagram') {
      const res = await fetch(`${GRAPH_API_BASE}/${interaction.externalId}/replies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleanReply,
          access_token: accessToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || data?.error) {
        return {
          success: false,
          error:
            data?.error?.message ||
            'A API do Instagram recusou a resposta (verifique a permissão instagram_manage_comments no seu App Meta).',
        };
      }
    } else if (interaction.interactionType === 'comment' && interaction.platform === 'facebook') {
      const res = await fetch(`${GRAPH_API_BASE}/${interaction.externalId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleanReply,
          access_token: accessToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || data?.error) {
        return {
          success: false,
          error: data?.error?.message || 'Erro ao responder comentário na Página do Facebook.',
        };
      }
    } else if (interaction.interactionType === 'dm') {
      if (!account.fbPageId || !interaction.authorId) {
        return {
          success: false,
          error: 'ID do destinatário indisponível para envio automático de Direct.',
        };
      }
      const res = await fetch(`${GRAPH_API_BASE}/${account.fbPageId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { id: interaction.authorId },
          message: { text: cleanReply },
          messaging_type: 'RESPONSE',
          access_token: accessToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || data?.error) {
        return {
          success: false,
          error:
            data?.error?.message ||
            'Erro ao responder Direct (verifique a permissão instagram_manage_messages / pages_messaging).',
        };
      }
    }

    await prisma.socialInteraction.update({
      where: { id: interaction.id },
      data: {
        status: 'replied',
        replyText: cleanReply,
        repliedAt: new Date(),
      },
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Falha de rede ao responder na Meta.' };
  }
}

/**
 * Sincroniza comentários e mensagens diretas recentes do Instagram e Facebook do consultório,
 * executa a triagem com IA B.E.M., dispara alertas no WhatsApp e aplica resposta automática se ativa.
 */
export async function syncSocialInteractionsForTenant(tenantId: string): Promise<{
  newCount: number;
  autoRepliedCount: number;
  alertsSentCount: number;
  error?: string;
}> {
  const [tenant, account] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.socialAccount.findUnique({ where: { tenantId } }),
  ]);

  if (!tenant || !account || !account.accessTokenEnc || account.status !== 'connected') {
    return {
      newCount: 0,
      autoRepliedCount: 0,
      alertsSentCount: 0,
      error: 'Conta Meta não conectada neste consultório.',
    };
  }

  let accessToken = '';
  try {
    accessToken = decryptText(account.accessTokenEnc);
  } catch {
    return {
      newCount: 0,
      autoRepliedCount: 0,
      alertsSentCount: 0,
      error: 'Token Meta inválido.',
    };
  }

  const ownIgHandle = (account.igUsername || '').replace(/^@/, '').toLowerCase();
  const ownPageId = account.fbPageId || '';

  let newCount = 0;
  let autoRepliedCount = 0;
  let alertsSentCount = 0;

  interface CandidateInteraction {
    platform: 'instagram' | 'facebook';
    interactionType: 'comment' | 'dm';
    externalId: string;
    externalMediaId?: string;
    mediaPermalink?: string;
    mediaCaptionExcerpt?: string;
    authorName: string;
    authorId?: string;
    content: string;
    interactionAt: Date;
    alreadyRepliedText?: string | null;
  }

  const candidates: CandidateInteraction[] = [];

  // 1) COMENTÁRIOS DO INSTAGRAM (nos últimos 18 posts da conta — criados no BEM ou direto no celular!)
  if (account.igUserId) {
    try {
      const mediaUrl = `${GRAPH_API_BASE}/${account.igUserId}/media?fields=id,caption,permalink,comments_count,timestamp&limit=18&access_token=${encodeURIComponent(
        accessToken
      )}`;
      const mediaRes = await fetch(mediaUrl, { signal: AbortSignal.timeout(15000) });
      const mediaData = await mediaRes.json();

      if (mediaRes.ok && Array.isArray(mediaData?.data)) {
        for (const media of mediaData.data) {
          if (!media?.id || Number(media.comments_count || 0) === 0) continue;

          const commUrl = `${GRAPH_API_BASE}/${media.id}/comments?fields=id,text,username,timestamp,from,replies{id,text,username}&limit=25&access_token=${encodeURIComponent(
            accessToken
          )}`;
          const commRes = await fetch(commUrl, { signal: AbortSignal.timeout(12000) });
          const commData = await commRes.json();

          if (commRes.ok && Array.isArray(commData?.data)) {
            for (const c of commData.data) {
              const rawUser = String(c.username || c.from?.username || 'seguidor');
              if (ownIgHandle && rawUser.toLowerCase() === ownIgHandle) continue;
              if (!c.text || !String(c.text).trim()) continue;

              const repliesArr = Array.isArray(c.replies?.data) ? c.replies.data : [];
              const ownReply = ownIgHandle
                ? repliesArr.find(
                    (r: any) => String(r.username || '').toLowerCase() === ownIgHandle
                  )
                : null;

              candidates.push({
                platform: 'instagram',
                interactionType: 'comment',
                externalId: String(c.id),
                externalMediaId: String(media.id),
                mediaPermalink: media.permalink ? String(media.permalink) : undefined,
                mediaCaptionExcerpt: media.caption
                  ? String(media.caption).slice(0, 140)
                  : undefined,
                authorName: `@${rawUser.replace(/^@/, '')}`,
                authorId: c.from?.id ? String(c.from.id) : undefined,
                content: String(c.text).trim(),
                interactionAt: c.timestamp ? new Date(c.timestamp) : new Date(),
                alreadyRepliedText: ownReply?.text ? String(ownReply.text) : null,
              });
            }
          }
        }
      }
    } catch {
      // Continua para Facebook / DMs
    }
  }

  // 2) COMENTÁRIOS NA PÁGINA DO FACEBOOK
  if (account.fbPageId) {
    try {
      const fbPostsUrl = `${GRAPH_API_BASE}/${account.fbPageId}/posts?fields=id,message,permalink_url,comments.limit(20){id,message,from,created_time,comments{id,message,from}}&limit=12&access_token=${encodeURIComponent(
        accessToken
      )}`;
      const fbRes = await fetch(fbPostsUrl, { signal: AbortSignal.timeout(15000) });
      const fbData = await fbRes.json();

      if (fbRes.ok && Array.isArray(fbData?.data)) {
        for (const post of fbData.data) {
          const comments = Array.isArray(post?.comments?.data) ? post.comments.data : [];
          for (const c of comments) {
            if (!c?.id || !c?.message) continue;
            if (ownPageId && String(c.from?.id || '') === ownPageId) continue;

            const subComments = Array.isArray(c?.comments?.data) ? c.comments.data : [];
            const ownSubReply = ownPageId
              ? subComments.find((r: any) => String(r.from?.id || '') === ownPageId)
              : null;

            candidates.push({
              platform: 'facebook',
              interactionType: 'comment',
              externalId: String(c.id),
              externalMediaId: String(post.id),
              mediaPermalink: post.permalink_url ? String(post.permalink_url) : undefined,
              mediaCaptionExcerpt: post.message
                ? String(post.message).slice(0, 140)
                : undefined,
              authorName: String(c.from?.name || 'Visitante Facebook'),
              authorId: c.from?.id ? String(c.from.id) : undefined,
              content: String(c.message).trim(),
              interactionAt: c.created_time ? new Date(c.created_time) : new Date(),
              alreadyRepliedText: ownSubReply?.message ? String(ownSubReply.message) : null,
            });
          }
        }
      }
    } catch {
      // ignora caso a página não tenha posts públicos recentes
    }

    // 3) DIRECTS (INSTAGRAM & MESSENGER) — quando a permissão de mensagens estiver habilitada no App
    for (const dmPlatform of ['instagram', 'facebook'] as const) {
      try {
        const convUrl = `${GRAPH_API_BASE}/${account.fbPageId}/conversations?platform=${dmPlatform}&fields=id,updated_time,messages.limit(2){id,message,from,created_time}&limit=10&access_token=${encodeURIComponent(
          accessToken
        )}`;
        const convRes = await fetch(convUrl, { signal: AbortSignal.timeout(10000) });
        const convData = await convRes.json();

        if (convRes.ok && Array.isArray(convData?.data)) {
          for (const conv of convData.data) {
            const msgs = Array.isArray(conv?.messages?.data) ? conv.messages.data : [];
            const latest = msgs[0];
            if (!latest?.id || !latest?.message) continue;

            const senderId = String(latest.from?.id || '');
            const senderUsername = String(
              latest.from?.username || latest.from?.name || 'Contato Direct'
            );

            // Se a última mensagem da conversa já foi enviada pelo próprio consultório, ignora
            if (
              (ownPageId && senderId === ownPageId) ||
              (account.igUserId && senderId === account.igUserId) ||
              (ownIgHandle && senderUsername.toLowerCase() === ownIgHandle)
            ) {
              continue;
            }

            candidates.push({
              platform: dmPlatform,
              interactionType: 'dm',
              externalId: String(latest.id),
              authorName:
                dmPlatform === 'instagram'
                  ? `@${senderUsername.replace(/^@/, '')}`
                  : senderUsername,
              authorId: senderId || undefined,
              content: String(latest.message).trim(),
              interactionAt: latest.created_time
                ? new Date(latest.created_time)
                : new Date(),
            });
          }
        }
      } catch {
        // Silencioso caso a permissão de mensagens não esteja ativa ainda
      }
    }
  }

  if (candidates.length === 0) {
    return { newCount: 0, autoRepliedCount: 0, alertsSentCount: 0 };
  }

  // Busca externalIds já existentes para este consultório de uma vez
  const existingRows = await prisma.socialInteraction.findMany({
    where: {
      tenantId,
      externalId: { in: candidates.map((c) => c.externalId) },
    },
    select: { externalId: true },
  });
  const existingSet = new Set(existingRows.map((r) => r.externalId));

  // Associa postId interno quando aplicável
  const clinicPosts = await prisma.socialPost.findMany({
    where: { tenantId, status: 'published' },
    select: { id: true, igMediaId: true, fbPostId: true },
  });

  for (const item of candidates) {
    if (existingSet.has(item.externalId)) continue;

    const matchedLocalPost = clinicPosts.find(
      (p) =>
        (item.externalMediaId && p.igMediaId === item.externalMediaId) ||
        (item.externalMediaId && p.fbPostId === item.externalMediaId)
    );

    const ai = await analyzeAndSuggestSocialReply({
      tenantId,
      platform: item.platform,
      interactionType: item.interactionType,
      authorName: item.authorName,
      content: item.content,
      postExcerpt: item.mediaCaptionExcerpt,
      toneId: account.defaultToneId,
    });

    const initialStatus = item.alreadyRepliedText
      ? 'replied'
      : ai.category === 'spam'
      ? 'ignored'
      : 'pending';

    const created = await prisma.socialInteraction.create({
      data: {
        tenantId,
        postId: matchedLocalPost?.id || null,
        platform: item.platform,
        interactionType: item.interactionType,
        externalId: item.externalId,
        externalMediaId: item.externalMediaId || null,
        mediaPermalink: item.mediaPermalink || null,
        mediaCaptionExcerpt: item.mediaCaptionExcerpt || null,
        authorName: item.authorName,
        authorId: item.authorId || null,
        content: item.content,
        category: ai.category,
        aiAnalysis: ai.analysis,
        aiSuggestedReply: ai.suggestedReply || null,
        replyText: item.alreadyRepliedText || null,
        status: initialStatus,
        repliedAt: item.alreadyRepliedText ? new Date() : null,
        interactionAt: item.interactionAt,
      },
    });

    newCount++;

    // Se já foi respondido pelo celular ou é spam, não dispara alerta nem auto-reply
    if (initialStatus !== 'pending') continue;

    // Auto-resposta opcional apenas para elogios simples em comentários
    if (
      account.autoReplyPraise &&
      ai.category === 'praise' &&
      item.interactionType === 'comment' &&
      ai.suggestedReply
    ) {
      const autoRes = await replyToSocialInteraction({
        tenantId,
        interactionId: created.id,
        replyText: ai.suggestedReply,
      });
      if (autoRes.success) {
        autoRepliedCount++;
      }
    }

    // Alerta no WhatsApp do terapeuta conforme preferência configurada
    const sentAlert = await notifyTherapistOnWhatsApp({
      tenantSlug: tenant.slug,
      tenantWhatsapp: tenant.whatsapp,
      notifyMode: account.whatsappNotifyMode || 'leads_questions',
      notifyPhone: account.whatsappNotifyPhone,
      platform: item.platform,
      interactionType: item.interactionType,
      authorName: item.authorName,
      content: item.content,
      category: ai.category,
      aiAnalysis: ai.analysis,
      aiSuggestedReply: ai.suggestedReply,
    });

    if (sentAlert) {
      alertsSentCount++;
      await prisma.socialInteraction.update({
        where: { id: created.id },
        data: { whatsappAlertSent: true },
      });
    }
  }

  return { newCount, autoRepliedCount, alertsSentCount };
}

/**
 * Rigera a sugestão de resposta da IA para uma interação usando qualquer Tom de Conversa escolhido.
 */
export async function regenerateInteractionReplyWithTone(params: {
  tenantId: string;
  interactionId: string;
  toneId?: string;
}): Promise<{ suggestedReply: string; analysis: string; category: InteractionCategory }> {
  const interaction = await prisma.socialInteraction.findFirst({
    where: { id: params.interactionId, tenantId: params.tenantId },
  });
  if (!interaction) {
    throw new Error('Interação não encontrada.');
  }

  const ai = await analyzeAndSuggestSocialReply({
    tenantId: params.tenantId,
    platform: interaction.platform as 'instagram' | 'facebook',
    interactionType: interaction.interactionType as 'comment' | 'dm',
    authorName: interaction.authorName,
    content: interaction.content,
    postExcerpt: interaction.mediaCaptionExcerpt,
    toneId: params.toneId,
  });

  await prisma.socialInteraction.update({
    where: { id: interaction.id },
    data: {
      category: ai.category,
      aiAnalysis: ai.analysis,
      aiSuggestedReply: ai.suggestedReply,
    },
  });

  return ai;
}

/**
 * Converte um seguidor interessado (comentário/Direct) diretamente em Lead no módulo Captação & Funil (/captacao).
 */
export async function convertInteractionToCrmLead(params: {
  tenantId: string;
  interactionId: string;
  phoneOptional?: string;
}): Promise<{ leadId: string }> {
  const interaction = await prisma.socialInteraction.findFirst({
    where: { id: params.interactionId, tenantId: params.tenantId },
  });
  if (!interaction) {
    throw new Error('Interação não encontrada.');
  }
  if (interaction.leadId) {
    return { leadId: interaction.leadId };
  }

  const cleanContact = (params.phoneOptional || interaction.authorName || 'Instagram').trim();
  const lead = await prisma.lead.create({
    data: {
      tenantId: params.tenantId,
      name: interaction.authorName,
      phoneEnc: encryptText(cleanContact),
      demand: interaction.content.slice(0, 400),
      modality: 'online',
      stage: 'new_lead',
      source: interaction.platform === 'facebook' ? 'facebook' : 'instagram',
      notes: [
        `Origem: ${interaction.platform === 'instagram' ? 'Instagram' : 'Facebook'} (${
          interaction.interactionType === 'dm' ? 'Direct' : 'Comentário'
        })`,
        interaction.aiAnalysis ? `Análise IA: ${interaction.aiAnalysis}` : '',
        interaction.mediaPermalink ? `Link do Post: ${interaction.mediaPermalink}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  });

  await prisma.socialInteraction.update({
    where: { id: interaction.id },
    data: { leadId: lead.id },
  });

  return { leadId: lead.id };
}
