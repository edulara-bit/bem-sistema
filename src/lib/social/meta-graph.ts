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

export interface SocialLayoutAssetMeta {
  id: string;
  label: string;
  instruction: string;
  role: 'background' | 'decorative' | 'hero_banner' | 'watermark';
  applyTo: 'all' | 'cover_only' | 'content_only';
  position:
    | 'top_right'
    | 'top_left'
    | 'bottom_right'
    | 'bottom_left'
    | 'above_headline'
    | 'below_body'
    | 'center';
  scale: number;
  opacity: number;
  shape: 'raw' | 'rounded' | 'circle';
}

export interface SocialLayoutConfigMeta {
  imageUsageMode?: 'agent_layout' | 'ready_post';
  publishToInstagramStories?: boolean;
  headerMode: 'name' | 'logo' | 'both' | 'none';
  footerShowLogo: boolean;
  showFooter?: boolean;
  logoScale: number;
  logoAlign: 'left' | 'center' | 'right';
  headlineScale: number;
  bodyScale: number;
  badgeScale: number;
  showBadge: boolean;
  showFrame: boolean;
  showOrnaments: boolean;
  showDividerLine: boolean;
  textAlign: 'left' | 'center';
  verticalAlign: 'top' | 'center' | 'bottom';
  headlineFont: 'serif' | 'sans';
  bgOverlayColor: string;
  bgOverlayOpacity: number;
  customBgColor?: string | null;
  customTextColor?: string | null;
  customBodyColor?: string | null;
  customPrimaryColor?: string | null;
  customBadgeBgColor?: string | null;
  customBadgeTextColor?: string | null;
  assets: SocialLayoutAssetMeta[];
}

export const DEFAULT_SOCIAL_LAYOUT_CONFIG: SocialLayoutConfigMeta = {
  imageUsageMode: 'agent_layout',
  publishToInstagramStories: true,
  headerMode: 'name',
  footerShowLogo: false,
  showFooter: true,
  logoScale: 1,
  logoAlign: 'left',
  headlineScale: 1,
  bodyScale: 1,
  badgeScale: 1,
  showBadge: true,
  showFrame: true,
  showOrnaments: true,
  showDividerLine: true,
  textAlign: 'left',
  verticalAlign: 'top',
  headlineFont: 'serif',
  bgOverlayColor: '#10281C',
  bgOverlayOpacity: 0.62,
  customBgColor: null,
  customTextColor: null,
  customBodyColor: null,
  customPrimaryColor: null,
  customBadgeBgColor: null,
  customBadgeTextColor: null,
  assets: [],
};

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

export function persistPostStoryImage(params: {
  tenantId: string;
  postId: string;
  storyImageDataUrl: string;
  publicBaseUrl: string;
}): string | null {
  const match = params.storyImageDataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
  if (!match) return null;

  const dir = getSocialMediaStorageDir(params.tenantId, params.postId);
  fs.mkdirSync(dir, { recursive: true });

  for (const existing of fs.readdirSync(dir)) {
    if (existing.startsWith('story-1.')) {
      try {
        fs.unlinkSync(path.join(dir, existing));
      } catch {
        // ignore
      }
    }
  }

  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const fileName = `story-1.${ext}`;
  const buffer = Buffer.from(match[2], 'base64');
  fs.writeFileSync(path.join(dir, fileName), buffer);

  const baseUrl = params.publicBaseUrl.replace(/\/+$/, '');
  return `${baseUrl}/api/social/media/${params.postId}/${fileName}`;
}

function resolvePostStoryImageUrl(
  tenantId: string,
  postId: string,
  fallbackMediaUrl: string
): string {
  try {
    const dir = getSocialMediaStorageDir(tenantId, postId);
    if (fs.existsSync(dir)) {
      const storyFile = fs
        .readdirSync(dir)
        .find((f) => f === 'story-1.jpg' || f === 'story-1.png' || f === 'story-1.webp');
      if (storyFile) {
        const marker = `/api/social/media/${postId}/`;
        const idx = fallbackMediaUrl.indexOf(marker);
        if (idx !== -1) {
          return `${fallbackMediaUrl.slice(0, idx)}${marker}${storyFile}`;
        }
      }
    }
  } catch {
    // fallback para primeira imagem do feed
  }
  return fallbackMediaUrl;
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
  maxAttempts = 10
): Promise<void> {
  for (let i = 0; i < maxAttempts; i++) {
    const res = await fetch(
      `${GRAPH_API_BASE}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    const data = await res.json();
    if (res.ok && !data?.error && (data?.status_code === 'FINISHED' || !data?.status_code)) {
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
  let parsedLayoutConfig: Partial<SocialLayoutConfigMeta> | null = null;
  try {
    parsedLayoutConfig = post.layoutConfigJson ? JSON.parse(post.layoutConfigJson) : null;
  } catch {
    parsedLayoutConfig = null;
  }
  const wantIgStories = wantIg && parsedLayoutConfig?.publishToInstagramStories !== false;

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

        // Publica automaticamente o 1º slide nos Stories do Instagram
        if (wantIgStories && mediaUrls[0]) {
          try {
            await new Promise((r) => setTimeout(r, 1500));

            const storyImageUrl = resolvePostStoryImageUrl(
              post.tenantId,
              post.id,
              mediaUrls[0]
            );

            const storyCreateBody = new URLSearchParams({
              media_type: 'STORIES',
              image_url: storyImageUrl,
              access_token: accessToken,
            });
            const storyCreateRes = await fetch(`${GRAPH_API_BASE}/${account.igUserId}/media`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: storyCreateBody.toString(),
            });
            const storyCreateData = await storyCreateRes.json();
            if (!storyCreateRes.ok || !storyCreateData?.id) {
              throw new Error(
                storyCreateData?.error?.message || 'Erro ao criar mídia de Story no Instagram.'
              );
            }

            const storyCreationId = String(storyCreateData.id);
            await waitForIgContainerReady(storyCreationId, accessToken, 12);

            let storyPubData: any = null;
            let lastStoryPubErr = 'Falha ao publicar Story no Instagram.';
            for (let attempt = 0; attempt < 3; attempt++) {
              const storyPubBody = new URLSearchParams({
                creation_id: storyCreationId,
                access_token: accessToken,
              });
              const storyPubRes = await fetch(
                `${GRAPH_API_BASE}/${account.igUserId}/media_publish`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                  body: storyPubBody.toString(),
                }
              );
              storyPubData = await storyPubRes.json();
              if (storyPubRes.ok && storyPubData?.id) {
                break;
              }
              lastStoryPubErr = storyPubData?.error?.message || lastStoryPubErr;
              if (
                attempt < 2 &&
                /does not exist|not ready|not available/i.test(lastStoryPubErr)
              ) {
                await new Promise((r) => setTimeout(r, 2200));
                continue;
              }
              throw new Error(lastStoryPubErr);
            }

            if (!storyPubData?.id) {
              throw new Error(lastStoryPubErr);
            }
          } catch (storyErr: any) {
            errors.push(`Instagram Stories: ${storyErr?.message || 'falha inesperada'}`);
          }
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

function clampNum(val: any, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (Number.isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeAssetMeta(
  raw: any,
  fallback: SocialLayoutAssetMeta
): SocialLayoutAssetMeta {
  const validRoles = ['background', 'decorative', 'hero_banner', 'watermark'] as const;
  const validApply = ['all', 'cover_only', 'content_only'] as const;
  const validPos = [
    'top_right',
    'top_left',
    'bottom_right',
    'bottom_left',
    'above_headline',
    'below_body',
    'center',
  ] as const;
  const validShapes = ['raw', 'rounded', 'circle'] as const;

  return {
    id: fallback.id,
    label: fallback.label,
    instruction: String(raw?.instruction ?? fallback.instruction ?? ''),
    role: validRoles.includes(raw?.role) ? raw.role : fallback.role,
    applyTo: validApply.includes(raw?.applyTo) ? raw.applyTo : fallback.applyTo,
    position: validPos.includes(raw?.position) ? raw.position : fallback.position,
    scale: clampNum(raw?.scale, 0.25, 2.8, fallback.scale),
    opacity: clampNum(raw?.opacity, 0.05, 1, fallback.opacity),
    shape: validShapes.includes(raw?.shape) ? raw.shape : fallback.shape,
  };
}

/**
 * Agente Diretor de Arte B.E.M.: interpreta prompts de ajuste visual (ex: "aumentar a logomarca",
 * "diminuir fonte do título", "centralizar") e também instruções por imagem enviada
 * (ex: "Imagem 1 - usar como fundo", "Imagem 2 - usar como elemento decorativo").
 */
export async function refineSocialLayoutWithAi(params: {
  tenantName: string;
  hasTenantLogo: boolean;
  currentLayout: SocialLayoutConfigMeta;
  userPrompt?: string;
  assets: SocialLayoutAssetMeta[];
}): Promise<{ layout: SocialLayoutConfigMeta; summary: string }> {
  const base: SocialLayoutConfigMeta = {
    ...DEFAULT_SOCIAL_LAYOUT_CONFIG,
    ...params.currentLayout,
    assets: params.assets,
  };

  const systemInstruction = `Você é o Diretor de Arte Digital para Instagram (cards 1080x1350 px) do consultório "${params.tenantName}".
Sua função é traduzir pedidos do terapeuta em português e descrições de uso de imagens em parâmetros exatos de layout JSON.

Regras de direção de arte:
- "headerMode": pode ser "name" (mostra nome do terapeuta/consultório), "logo" (mostra a logomarca configurada), "both" (logo + nome) ou "none" (sem cabeçalho). O consultório possui logomarca cadastrada? ${
    params.hasTenantLogo ? 'SIM' : 'NÃO (se pedir logo, ainda pode definir "logo", mas avise no summary)'
  }.
- "logoScale": padrão 1.0 (varia de 0.4 a 3.0). Se pedir para "aumentar a logomarca", suba por ex. de 1.0 para 1.45 ou 1.8 (e se headerMode estiver "name", mude para "logo" ou "both").
- "headlineScale": padrão 1.0 (varia de 0.5 a 1.65). Se pedir para "diminuir a fonte do título", reduza por ex. para 0.80 ou 0.72.
- "bodyScale": padrão 1.0 (varia de 0.6 a 1.5).
- "badgeScale": padrão 1.0 (varia de 0.65 a 1.5).
- "textAlign": "left" ou "center". "logoAlign": "left", "center" ou "right". "verticalAlign": "top", "center" ou "bottom".
- "headlineFont": "serif" (elegante editorial) ou "sans" (moderna limpa).
- Para cada item em "assets" (imagens enviadas pelo usuário), leia atentamente o campo "instruction" E o pedido geral:
  - Se disser "usar como fundo" / "background": defina role="background", opacity=1.0, e ajuste "bgOverlayColor" + "bgOverlayOpacity" (ex: "#10281C" com 0.58 e customTextColor="#FBF9F5", customBodyColor="#DCE8E0", customBadgeBgColor="#24533B", customBadgeTextColor="#FBF9F5" para leitura nítida sobre foto, OU película clara "#FBF9F5" com 0.80 e textos escuros se pedir fundo claro/suave).
  - Se disser "detalhe", "elemento decorativo", "ícone", "canto", "selo": defina role="decorative", escolha position ("bottom_right", "top_right", "above_headline", "below_body", "bottom_left", "top_left"), shape ("raw" para PNG recortado/elemento solto, "circle" se pedir redondo, "rounded" para foto com cantos suaves), scale (ex: 0.8 a 1.3) e opacity (ex: 0.85 a 1.0).
  - Se disser "marca d'água": defina role="watermark", position="center", opacity=0.14, scale=1.2, shape="raw".
  - Se disser "foto em destaque" / "banner" / "quadro": defina role="hero_banner", position="above_headline" ou "below_body", shape="rounded".
  - Se disser "apenas na capa" / "só no slide 1": defina applyTo="cover_only"; se disser "só nos slides internos": applyTo="content_only"; caso contrário "all".`;

  const prompt = `ESTADO ATUAL DO LAYOUT:
${JSON.stringify(base, null, 2)}

IMAGENS ENVIADAS E SUAS INSTRUÇÕES:
${
  params.assets.length > 0
    ? params.assets
        .map((a) => `- ${a.label} (id: "${a.id}"): "${a.instruction || 'Sem instrução específica'}"`)
        .join('\n')
    : 'Nenhuma imagem extra enviada.'
}

SOLICITAÇÃO DE AJUSTE DO USUÁRIO:
"${params.userPrompt || 'Configure automaticamente o melhor layout com base nas instruções das imagens enviadas.'}"

Retorne OBRIGATORIAMENTE um JSON válido com esta estrutura:
{
  "layout": {
    "headerMode": "name | logo | both | none",
    "footerShowLogo": false,
    "logoScale": 1.0,
    "logoAlign": "left | center | right",
    "headlineScale": 1.0,
    "bodyScale": 1.0,
    "badgeScale": 1.0,
    "showBadge": true,
    "showFrame": true,
    "showOrnaments": true,
    "showDividerLine": true,
    "textAlign": "left | center",
    "verticalAlign": "top | center | bottom",
    "headlineFont": "serif | sans",
    "bgOverlayColor": "#10281C",
    "bgOverlayOpacity": 0.62,
    "customBgColor": null,
    "customTextColor": null,
    "customBodyColor": null,
    "customPrimaryColor": null,
    "customBadgeBgColor": null,
    "customBadgeTextColor": null,
    "assets": [
      {
        "id": "...",
        "label": "Imagem 1",
        "instruction": "...",
        "role": "background | decorative | hero_banner | watermark",
        "applyTo": "all | cover_only | content_only",
        "position": "top_right | top_left | bottom_right | bottom_left | above_headline | below_body | center",
        "scale": 1.0,
        "opacity": 1.0,
        "shape": "raw | rounded | circle"
      }
    ]
  },
  "summary": "Explicação curta e amigável (1 frase) do que foi ajustado."
}`;

  const raw = await callGeminiText({
    prompt,
    systemInstruction,
    jsonMode: true,
  });

  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const l = parsed?.layout || parsed;
      if (l && typeof l === 'object') {
        const mergedAssets = params.assets.map((orig) => {
          const found = Array.isArray(l.assets)
            ? l.assets.find((x: any) => x?.id === orig.id || x?.label === orig.label)
            : null;
          return normalizeAssetMeta(found, orig);
        });

        const validHeaders = ['name', 'logo', 'both', 'none'] as const;
        const validLogoAlign = ['left', 'center', 'right'] as const;
        const validTextAlign = ['left', 'center'] as const;
        const validVert = ['top', 'center', 'bottom'] as const;
        const validFonts = ['serif', 'sans'] as const;

        const sanitized: SocialLayoutConfigMeta = {
          headerMode: validHeaders.includes(l.headerMode) ? l.headerMode : base.headerMode,
          footerShowLogo:
            typeof l.footerShowLogo === 'boolean' ? l.footerShowLogo : base.footerShowLogo,
          showFooter:
            typeof l.showFooter === 'boolean' ? l.showFooter : (base.showFooter ?? true),
          logoScale: clampNum(l.logoScale, 0.4, 3.0, base.logoScale),
          logoAlign: validLogoAlign.includes(l.logoAlign) ? l.logoAlign : base.logoAlign,
          headlineScale: clampNum(l.headlineScale, 0.5, 1.65, base.headlineScale),
          bodyScale: clampNum(l.bodyScale, 0.6, 1.55, base.bodyScale),
          badgeScale: clampNum(l.badgeScale, 0.65, 1.5, base.badgeScale),
          showBadge: typeof l.showBadge === 'boolean' ? l.showBadge : base.showBadge,
          showFrame: typeof l.showFrame === 'boolean' ? l.showFrame : base.showFrame,
          showOrnaments:
            typeof l.showOrnaments === 'boolean' ? l.showOrnaments : base.showOrnaments,
          showDividerLine:
            typeof l.showDividerLine === 'boolean' ? l.showDividerLine : base.showDividerLine,
          textAlign: validTextAlign.includes(l.textAlign) ? l.textAlign : base.textAlign,
          verticalAlign: validVert.includes(l.verticalAlign)
            ? l.verticalAlign
            : base.verticalAlign,
          headlineFont: validFonts.includes(l.headlineFont)
            ? l.headlineFont
            : base.headlineFont,
          bgOverlayColor:
            typeof l.bgOverlayColor === 'string' && l.bgOverlayColor.startsWith('#')
              ? l.bgOverlayColor
              : base.bgOverlayColor,
          bgOverlayOpacity: clampNum(l.bgOverlayOpacity, 0, 0.92, base.bgOverlayOpacity),
          customBgColor: l.customBgColor || null,
          customTextColor: l.customTextColor || null,
          customBodyColor: l.customBodyColor || null,
          customPrimaryColor: l.customPrimaryColor || null,
          customBadgeBgColor: l.customBadgeBgColor || null,
          customBadgeTextColor: l.customBadgeTextColor || null,
          assets: mergedAssets,
        };

        return {
          layout: sanitized,
          summary: String(parsed?.summary || 'Layout atualizado conforme sua orientação.'),
        };
      }
    } catch {
      // Continua para heurística determinística de segurança abaixo
    }
  }

  // Fallback determinístico em português caso a API de IA esteja indisponível
  const p = (params.userPrompt || '').toLowerCase();
  const next = { ...base, assets: params.assets.map((a) => ({ ...a })) };

  if (p.includes('sem rodap') || p.includes('remover rodap') || p.includes('sem assinatura') || p.includes('remover assinatura')) {
    next.showFooter = false;
  }
  if (p.includes('mostrar rodap') || p.includes('com assinatura')) {
    next.showFooter = true;
  }
  if (p.includes('aumentar') && p.includes('logo')) {
    if (next.headerMode === 'name') next.headerMode = 'logo';
    next.logoScale = clampNum(next.logoScale * 1.35, 0.4, 3.0, 1.4);
  }
  if (p.includes('diminuir') && p.includes('logo')) {
    next.logoScale = clampNum(next.logoScale * 0.78, 0.4, 3.0, 0.8);
  }
  if ((p.includes('diminuir') || p.includes('reduzir') || p.includes('menor')) && (p.includes('título') || p.includes('titulo') || p.includes('fonte'))) {
    next.headlineScale = clampNum(next.headlineScale * 0.84, 0.5, 1.65, 0.84);
  }
  if ((p.includes('aumentar') || p.includes('maior')) && (p.includes('título') || p.includes('titulo'))) {
    next.headlineScale = clampNum(next.headlineScale * 1.18, 0.5, 1.65, 1.18);
  }
  if (p.includes('centralizar') || p.includes('centro')) {
    next.textAlign = 'center';
    next.logoAlign = 'center';
  }
  if (p.includes('esquerda')) {
    next.textAlign = 'left';
    next.logoAlign = 'left';
  }

  next.assets = next.assets.map((asset) => {
    const inst = (asset.instruction || '').toLowerCase();
    if (inst.includes('fundo') || inst.includes('background')) {
      return {
        ...asset,
        role: 'background',
        applyTo: inst.includes('capa') ? 'cover_only' : 'all',
        opacity: 1,
      };
    }
    if (inst.includes('marca d') || inst.includes('agua') || inst.includes('água')) {
      return { ...asset, role: 'watermark', position: 'center', opacity: 0.15, shape: 'raw' };
    }
    if (inst.includes('destaque') || inst.includes('quadro') || inst.includes('banner')) {
      return { ...asset, role: 'hero_banner', position: 'above_headline', shape: 'rounded' };
    }
    return {
      ...asset,
      role: 'decorative',
      position: inst.includes('topo') ? 'top_right' : 'bottom_right',
      shape: inst.includes('redond') || inst.includes('circul') ? 'circle' : 'raw',
    };
  });

  return {
    layout: next,
    summary: 'Ajustes visuais aplicados ao layout dos slides.',
  };
}
