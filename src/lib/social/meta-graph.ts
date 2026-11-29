import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '@/lib/prisma';
import { decryptText } from '@/lib/crypto';
import { callGeminiText } from '@/lib/ai/rag';
import { retrieveBemKnowledge } from '@/lib/ai/rag';
import { DEFAULT_BEM_CORE_PHILOSOPHY } from '@/lib/ai/init-db';

const GRAPH_API_BASE = 'https://graph.facebook.com/v21.0';

export interface DiscoveredMetaAccount {
  fbPageId: string;
  fbPageName: string;
  pageAccessToken: string;
  igUserId: string | null;
  igUsername: string | null;
  followersCount?: number;
}

export interface SocialSlideItem {
  slideNumber: number;
  badge: string;
  headline: string;
  body: string;
  footer?: string;
}

export function getSocialMediaStorageDir(tenantId: string, postId: string): string {
  return path.join(process.cwd(), 'prisma', 'social-media', tenantId, postId);
}

/**
 * Salva imagens PNG (Data URLs base64 renderizadas no estúdio ou enviadas) no volume persistente
 * e retorna as URLs públicas HTTPS prontas para a Meta Graph API ler no momento da publicação.
 */
export function persistPostSlideImages(params: {
  tenantId: string;
  postId: string;
  imageDataUrls: string[];
  publicBaseUrl: string;
}): string[] {
  const dir = getSocialMediaStorageDir(params.tenantId, params.postId);
  fs.mkdirSync(dir, { recursive: true });

  // Limpa slides antigos deste post caso esteja re-editando
  for (const existing of fs.readdirSync(dir)) {
    if (existing.endsWith('.png') || existing.endsWith('.jpg') || existing.endsWith('.webp')) {
      try {
        fs.unlinkSync(path.join(dir, existing));
      } catch {
        // ignore
      }
    }
  }

  const baseUrl = params.publicBaseUrl.replace(/\/+$/, '');
  const savedPublicUrls: string[] = [];

  params.imageDataUrls.forEach((dataUrl, idx) => {
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
    if (!match) {
      if (dataUrl.startsWith('http://') || dataUrl.startsWith('https://')) {
        savedPublicUrls.push(dataUrl);
      }
      return;
    }
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const fileName = `slide-${idx + 1}.${ext}`;
    const buffer = Buffer.from(match[2], 'base64');
    fs.writeFileSync(path.join(dir, fileName), buffer);
    savedPublicUrls.push(`${baseUrl}/api/social/media/${params.postId}/${fileName}`);
  });

  return savedPublicUrls;
}

/**
 * Descobre automaticamente as Páginas do Facebook e Contas Instagram Profissionais/Creator
 * vinculadas ao Token informado pelo consultório (independente para cada terapeuta).
 */
export async function discoverMetaAccountsFromToken(
  userOrPageToken: string
): Promise<{ accounts: DiscoveredMetaAccount[]; error?: string }> {
  const cleanToken = userOrPageToken.trim();
  if (!cleanToken) {
    return { accounts: [], error: 'Informe um Token de Acesso Meta válido.' };
  }

  try {
    // 1. Tenta listar todas as Páginas administradas pelo token (/me/accounts)
    const url = `${GRAPH_API_BASE}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,followers_count}&access_token=${encodeURIComponent(
      cleanToken
    )}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const data = await res.json();

    if (res.ok && Array.isArray(data?.data) && data.data.length > 0) {
      const list: DiscoveredMetaAccount[] = data.data.map((p: any) => ({
        fbPageId: String(p.id),
        fbPageName: String(p.name || 'Página Facebook'),
        pageAccessToken: String(p.access_token || cleanToken),
        igUserId: p.instagram_business_account?.id
          ? String(p.instagram_business_account.id)
          : null,
        igUsername: p.instagram_business_account?.username
          ? `@${String(p.instagram_business_account.username).replace(/^@/, '')}`
          : null,
        followersCount: p.instagram_business_account?.followers_count,
      }));
      return { accounts: list };
    }

    // 2. Caso o token já seja diretamente um Page Access Token
    const pageUrl = `${GRAPH_API_BASE}/me?fields=id,name,instagram_business_account{id,username,followers_count}&access_token=${encodeURIComponent(
      cleanToken
    )}`;
    const pageRes = await fetch(pageUrl, { signal: AbortSignal.timeout(15000) });
    const pageData = await pageRes.json();

    if (pageRes.ok && pageData?.id) {
      return {
        accounts: [
          {
            fbPageId: String(pageData.id),
            fbPageName: String(pageData.name || 'Página Conectada'),
            pageAccessToken: cleanToken,
            igUserId: pageData.instagram_business_account?.id
              ? String(pageData.instagram_business_account.id)
              : null,
            igUsername: pageData.instagram_business_account?.username
              ? `@${String(pageData.instagram_business_account.username).replace(/^@/, '')}`
              : null,
            followersCount: pageData.instagram_business_account?.followers_count,
          },
        ],
      };
    }

    const metaErr =
      data?.error?.message ||
      pageData?.error?.message ||
      'Não foi possível localizar Página do Facebook ou Conta Instagram Business neste Token.';
    return { accounts: [], error: metaErr };
  } catch (err: any) {
    return {
      accounts: [],
      error: err?.message || 'Erro de rede ao conectar à Meta Graph API.',
    };
  }
}

async function waitForIgContainerReady(
  creationId: string,
  accessToken: string,
  maxAttempts = 8
): Promise<void> {
  for (let i = 0; i < maxAttempts; i++) {
    const res = await fetch(
      `${GRAPH_API_BASE}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    const data = await res.json();
    if (data?.status_code === 'FINISHED' || !data?.status_code) {
      return;
    }
    if (data?.status_code === 'ERROR') {
      throw new Error(
        `A Meta rejeitou o processamento da mídia: ${data?.status || 'formato inválido'}`
      );
    }
    await new Promise((r) => setTimeout(r, 1800));
  }
}

/**
 * Publica um SocialPost no Instagram (Feed Único ou Carrossel 2-10 imagens) e/ou Página do Facebook
 * usando exclusivamente a integração independente do consultório (tenantId).
 */
export async function publishSocialPostNow(
  tenantId: string,
  postId: string
): Promise<{
  success: boolean;
  igMediaId?: string | null;
  igPermalink?: string | null;
  fbPostId?: string | null;
  error?: string;
}> {
  const [account, post] = await Promise.all([
    prisma.socialAccount.findUnique({ where: { tenantId } }),
    prisma.socialPost.findFirst({ where: { id: postId, tenantId } }),
  ]);

  if (!post) {
    return { success: false, error: 'Publicação não encontrada.' };
  }
  if (!account || !account.accessTokenEnc || account.status !== 'connected') {
    return {
      success: false,
      error:
        'Conecte primeiro sua conta do Instagram/Facebook na aba "Conexão Instagram & Facebook".',
    };
  }

  let accessToken = '';
  try {
    accessToken = decryptText(account.accessTokenEnc);
  } catch {
    return { success: false, error: 'Falha ao descriptografar o Token Meta deste consultório.' };
  }

  const mediaUrls: string[] = post.mediaUrlsJson ? JSON.parse(post.mediaUrlsJson) : [];
  if (mediaUrls.length === 0) {
    return {
      success: false,
      error: 'Gere ou anexe ao menos 1 imagem para publicar no Instagram/Facebook.',
    };
  }

  if (mediaUrls.some((u) => u.includes('localhost') || u.includes('127.0.0.1'))) {
    return {
      success: false,
      error:
        'A API oficial da Meta exige que o sistema esteja rodando em domínio HTTPS público (ex: bem.edulara.com.br) para ler as imagens geradas.',
    };
  }

  const fullCaption = `${post.caption.trim()}${
    post.hashtags?.trim() ? `\n\n${post.hashtags.trim()}` : ''
  }`;

  const wantIg = post.channels === 'ig_fb' || post.channels === 'ig_only';
  const wantFb = post.channels === 'ig_fb' || post.channels === 'fb_only';

  await prisma.socialPost.update({
    where: { id: post.id },
    data: { status: 'publishing', errorMsg: null },
  });

  let igMediaId: string | null = post.igMediaId || null;
  let igPermalink: string | null = post.igPermalink || null;
  let fbPostId: string | null = post.fbPostId || null;
  const errors: string[] = [];

  // 1) PUBLICAÇÃO NO INSTAGRAM GRAPH API
  if (wantIg && !igMediaId) {
    if (!account.igUserId) {
      errors.push('Conta Instagram Business não vinculada à Página do Facebook.');
    } else {
      try {
        let creationId = '';

        if (mediaUrls.length === 1) {
          const createRes = await fetch(`${GRAPH_API_BASE}/${account.igUserId}/media`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              image_url: mediaUrls[0],
              caption: fullCaption,
              access_token: accessToken,
            }),
          });
          const createData = await createRes.json();
          if (!createRes.ok || !createData?.id) {
            throw new Error(createData?.error?.message || 'Erro ao criar mídia no Instagram.');
          }
          creationId = String(createData.id);
        } else {
          // Carrossel (2 a 10 imagens)
          const childIds: string[] = [];
          for (const imgUrl of mediaUrls.slice(0, 10)) {
            const itemRes = await fetch(`${GRAPH_API_BASE}/${account.igUserId}/media`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                image_url: imgUrl,
                is_carousel_item: true,
                access_token: accessToken,
              }),
            });
            const itemData = await itemRes.json();
            if (!itemRes.ok || !itemData?.id) {
              throw new Error(
                itemData?.error?.message || 'Erro ao enviar slide do carrossel ao Instagram.'
              );
            }
            childIds.push(String(itemData.id));
          }

          const parentRes = await fetch(`${GRAPH_API_BASE}/${account.igUserId}/media`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              media_type: 'CAROUSEL',
              children: childIds.join(','),
              caption: fullCaption,
              access_token: accessToken,
            }),
          });
          const parentData = await parentRes.json();
          if (!parentRes.ok || !parentData?.id) {
            throw new Error(
              parentData?.error?.message || 'Erro ao montar container do carrossel.'
            );
          }
          creationId = String(parentData.id);
        }

        await waitForIgContainerReady(creationId, accessToken);

        const pubRes = await fetch(`${GRAPH_API_BASE}/${account.igUserId}/media_publish`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            creation_id: creationId,
            access_token: accessToken,
          }),
        });
        const pubData = await pubRes.json();
        if (!pubRes.ok || !pubData?.id) {
          throw new Error(pubData?.error?.message || 'Falha ao publicar mídia no Instagram.');
        }

        igMediaId = String(pubData.id);

        // Busca permalink oficial
        try {
          const permRes = await fetch(
            `${GRAPH_API_BASE}/${igMediaId}?fields=permalink&access_token=${encodeURIComponent(
              accessToken
            )}`
          );
          const permData = await permRes.json();
          if (permData?.permalink) igPermalink = String(permData.permalink);
        } catch {
          // ignore
        }
      } catch (err: any) {
        errors.push(`Instagram: ${err?.message || 'falha inesperada'}`);
      }
    }
  }

  // 2) PUBLICAÇÃO NA PÁGINA DO FACEBOOK
  if (wantFb && !fbPostId && account.fbPageId) {
    try {
      if (mediaUrls.length === 1) {
        const fbRes = await fetch(`${GRAPH_API_BASE}/${account.fbPageId}/photos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: mediaUrls[0],
            message: fullCaption,
            published: true,
            access_token: accessToken,
          }),
        });
        const fbData = await fbRes.json();
        if (!fbRes.ok || (!fbData?.post_id && !fbData?.id)) {
          throw new Error(fbData?.error?.message || 'Erro ao publicar foto no Facebook.');
        }
        fbPostId = String(fbData.post_id || fbData.id);
      } else {
        // Multi-photo post no Facebook
        const attachedMedia: Array<{ media_fbid: string }> = [];
        for (const imgUrl of mediaUrls.slice(0, 10)) {
          const upRes = await fetch(`${GRAPH_API_BASE}/${account.fbPageId}/photos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: imgUrl,
              published: false,
              access_token: accessToken,
            }),
          });
          const upData = await upRes.json();
          if (upRes.ok && upData?.id) {
            attachedMedia.push({ media_fbid: String(upData.id) });
          }
        }

        if (attachedMedia.length > 0) {
          const feedRes = await fetch(`${GRAPH_API_BASE}/${account.fbPageId}/feed`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: fullCaption,
              attached_media: attachedMedia,
              access_token: accessToken,
            }),
          });
          const feedData = await feedRes.json();
          if (!feedRes.ok || !feedData?.id) {
            throw new Error(feedData?.error?.message || 'Erro ao publicar álbum no Facebook.');
          }
          fbPostId = String(feedData.id);
        }
      }
    } catch (err: any) {
      errors.push(`Facebook: ${err?.message || 'falha inesperada'}`);
    }
  }

  const anyPublished = Boolean(igMediaId || fbPostId);

  await prisma.socialPost.update({
    where: { id: post.id },
    data: {
      status: anyPublished ? 'published' : 'failed',
      publishedAt: anyPublished ? new Date() : post.publishedAt,
      igMediaId,
      igPermalink,
      fbPostId,
      errorMsg: errors.length > 0 ? errors.join(' | ') : null,
    },
  });

  return {
    success: anyPublished && errors.length === 0,
    igMediaId,
    igPermalink,
    fbPostId,
    error: errors.length > 0 ? errors.join(' | ') : undefined,
  };
}

/**
 * Sincroniza curtidas, comentários, salvamentos, compartilhamentos e alcance dos posts publicados
 * na conta do consultório.
 */
export async function syncSocialMetricsForTenant(tenantId: string): Promise<{
  updatedCount: number;
  error?: string;
}> {
  const account = await prisma.socialAccount.findUnique({ where: { tenantId } });
  if (!account || !account.accessTokenEnc || account.status !== 'connected') {
    return { updatedCount: 0, error: 'Conta Meta não conectada.' };
  }

  let accessToken = '';
  try {
    accessToken = decryptText(account.accessTokenEnc);
  } catch {
    return { updatedCount: 0, error: 'Token inválido.' };
  }

  const publishedPosts = await prisma.socialPost.findMany({
    where: { tenantId, status: 'published', igMediaId: { not: null } },
    orderBy: { publishedAt: 'desc' },
    take: 25,
  });

  let updatedCount = 0;

  for (const post of publishedPosts) {
    if (!post.igMediaId) continue;
    try {
      const basicRes = await fetch(
        `${GRAPH_API_BASE}/${post.igMediaId}?fields=like_count,comments_count,permalink&access_token=${encodeURIComponent(
          accessToken
        )}`
      );
      const basicData = await basicRes.json();

      let reach = post.reach;
      let savesCount = post.savesCount;
      let sharesCount = post.sharesCount;

      try {
        const insRes = await fetch(
          `${GRAPH_API_BASE}/${post.igMediaId}/insights?metric=reach,saved,shares&access_token=${encodeURIComponent(
            accessToken
          )}`
        );
        const insData = await insRes.json();
        if (Array.isArray(insData?.data)) {
          for (const metric of insData.data) {
            const val = Number(metric?.values?.[0]?.value ?? metric?.total_value?.value ?? 0);
            if (metric.name === 'reach') reach = val;
            if (metric.name === 'saved') savesCount = val;
            if (metric.name === 'shares') sharesCount = val;
          }
        }
      } catch {
        // Algumas contas/tipos de mídia podem não expor todos os insights imediatamente
      }

      if (basicRes.ok) {
        await prisma.socialPost.update({
          where: { id: post.id },
          data: {
            likesCount: Number(basicData.like_count ?? post.likesCount),
            commentsCount: Number(basicData.comments_count ?? post.commentsCount),
            igPermalink: basicData.permalink || post.igPermalink,
            reach,
            savesCount,
            sharesCount,
            metricsUpdatedAt: new Date(),
          },
        });
        updatedCount++;
      }
    } catch {
      // Continua nos demais posts
    }
  }

  await prisma.socialAccount.update({
    where: { id: account.id },
    data: { lastSyncAt: new Date() },
  });

  return { updatedCount };
}

/**
 * Gera conteúdo completo para Redes Sociais (Carrossel 5 slides, Post Único ou Roteiro de Reels)
 * fundamentado na Base de Conhecimento B.E.M. do consultório e no Tom de Conversa escolhido.
 */
export async function generateBemSocialPostDraft(params: {
  tenantId: string;
  topic: string;
  format: 'carousel' | 'single_image' | 'reels_script';
  toneId?: string;
}) {
  const [tenant, selectedTone, rag] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: params.tenantId } }),
    params.toneId
      ? prisma.aiTonePreset.findFirst({
          where: { id: params.toneId, tenantId: params.tenantId },
        })
      : prisma.aiTonePreset.findFirst({
          where: { tenantId: params.tenantId },
          orderBy: [{ sortOrder: 'asc' }],
        }),
    retrieveBemKnowledge({
      tenantId: params.tenantId,
      agentSlug: 'marketing',
      query: params.topic,
      topK: 5,
    }),
  ]);

  const philosophy = tenant?.aiCorePhilosophy || DEFAULT_BEM_CORE_PHILOSOPHY;
  const slideCount = params.format === 'carousel' ? 5 : params.format === 'single_image' ? 1 : 4;

  const systemInstruction = `${philosophy}
---
Você é o Diretor Editorial e Estrategista de Redes Sociais da metodologia B.E.M. para o consultório "${
    tenant?.name || 'Terapeuta B.E.M.'
  }".
${
  selectedTone
    ? `Adote o seguinte TOM DE CONVERSA (${selectedTone.name}): ${selectedTone.prompt}`
    : ''
}
Diretrizes visuais para os slides:
- Cada slide será diagramado automaticamente em um card 1080x1350 no Instagram.
- Mantenha "headline" impactante e conciso (máximo de 55 caracteres) e "body" claro e escaneável (máximo de 170 caracteres por slide).
- Não faça promessas milagrosas antiéticas; gere identificação profunda, clareza bioenergética e convite acolhedor para sessão.`;

  const prompt = `${rag.formattedContext}

Crie uma publicação completa no formato "${
    params.format === 'carousel'
      ? 'Carrossel Educativo de 5 Slides'
      : params.format === 'single_image'
      ? 'Card Único de Alto Impacto'
      : 'Roteiro de Reels (4 Cenas Rápidas)'
  }" sobre o tema: "${params.topic}".

Retorne OBRIGATORIAMENTE um JSON válido com esta estrutura exata:
{
  "title": "Título curto interno da pauta",
  "caption": "Legenda envolvente pronta para Instagram e Facebook (com parágrafos curtos, reflexão prática e chamada acolhedora no final para agendar sessão ou comentar)",
  "hashtags": "#bioenergetica #autoconsciencia #saudeemocional ...(8 a 12 hashtags relevantes)",
  "slides": [
    {
      "slideNumber": 1,
      "badge": "${params.format === 'reels_script' ? 'GANCHO (0-3s)' : 'CAPA'}",
      "headline": "Frase principal forte do slide (máx 55 caracteres)",
      "body": "Texto complementar claro e humano (máx 170 caracteres)"
    }
  ]
}
Gere exatamente ${slideCount} item(ns) dentro de "slides".`;

  const rawJson = await callGeminiText({
    prompt,
    systemInstruction,
    jsonMode: true,
  });

  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed.slides) && parsed.slides.length > 0) {
        return {
          title: String(parsed.title || params.topic),
          caption: String(parsed.caption || ''),
          hashtags: String(parsed.hashtags || ''),
          slides: parsed.slides.map((s: any, idx: number) => ({
            slideNumber: idx + 1,
            badge: String(s.badge || `SLIDE ${idx + 1}`),
            headline: String(s.headline || ''),
            body: String(s.body || ''),
          })) as SocialSlideItem[],
          sourcesUsed: rag.sourcesUsed,
        };
      }
    } catch {
      // fallback abaixo
    }
  }

  return {
    title: params.topic,
    caption: `Quantas vezes o seu corpo já deu sinais antes mesmo da mente perceber?\n\nNa abordagem B.E.M., olhamos para "${params.topic}" acolhendo a raiz emocional e liberando os bloqueios bioenergéticos que mantêm o sistema nervoso em estado de alerta.\n\nSe esse tema ressoa com o momento que você está vivendo, envie uma mensagem ou clique no link da bio para agendarmos sua sessão.`,
    hashtags: '#medicinabioenergetica #bem #autoconsciencia #equilibrioemocional #terapia',
    slides: [
      {
        slideNumber: 1,
        badge: 'CONSCIÊNCIA B.E.M.',
        headline: params.topic.slice(0, 54),
        body: 'Entenda como suas emoções se expressam silenciosamente no corpo e na rotina.',
      },
    ],
    sourcesUsed: rag.sourcesUsed,
  };
}

/**
 * Sugere 4 pautas estratégicas para a semana do consultório com base no acervo B.E.M.
 */
export async function suggestWeeklySocialTopics(tenantId: string): Promise<
  Array<{
    title: string;
    format: 'carousel' | 'single_image' | 'reels_script';
    rationale: string;
  }>
> {
  const rag = await retrieveBemKnowledge({
    tenantId,
    agentSlug: 'marketing',
    query: 'medos relacionamentos sintomas fisicos emocoes bloqueios bioenergetica',
    topK: 4,
  });

  const raw = await callGeminiText({
    prompt: `${rag.formattedContext}\n\nSugira uma grade editorial enxuta e magnética de 4 publicações para esta semana no Instagram/Facebook de um terapeuta B.E.M. (2 carrosséis, 1 post de imagem única e 1 roteiro de Reels).\nRetorne JSON: { "ideas": [{ "title": "...", "format": "carousel | single_image | reels_script", "rationale": "Por que atrai pacientes (1 frase)" }] }`,
    jsonMode: true,
  });

  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.ideas) && parsed.ideas.length > 0) {
        return parsed.ideas.slice(0, 4).map((it: any) => ({
          title: String(it.title || ''),
          format: ['carousel', 'single_image', 'reels_script'].includes(it.format)
            ? it.format
            : 'carousel',
          rationale: String(it.rationale || ''),
        }));
      }
    } catch {
      // fallback
    }
  }

  return [
    {
      title: 'Como o Medo de Rejeição se esconde por trás do excesso de autocrítica',
      format: 'carousel',
      rationale: 'Gera alto número de salvamentos e identificação imediata.',
    },
    {
      title: 'O que a tensão constante nos ombros e no peito tenta comunicar',
      format: 'carousel',
      rationale: 'Conecta sintomas físicos cotidianos à leitura bioenergética B.E.M.',
    },
    {
      title: 'Estar no controle o tempo todo cansa: um convite para soltar o estado de alerta',
      format: 'single_image',
      rationale: 'Card reflexivo de alto compartilhamento nos Stories.',
    },
    {
      title: 'Por que entender racionalmente um trauma nem sempre basta para destravar?',
      format: 'reels_script',
      rationale: 'Explica em 35 segundos o diferencial energético do B.E.M. e gera cliques na bio.',
    },
  ];
}
