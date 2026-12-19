'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Share2,
  Sparkles,
  Calendar,
  BarChart3,
  Link2,
  Send,
  Clock,
  Save,
  Plus,
  Trash2,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  Copy,
  Check,
  Flame,
  Bookmark,
  Heart,
  MessageCircle,
  Eye,
  Wand2,
  ChevronLeft,
  ChevronRight,
  Palette,
  ShieldCheck,
  Edit3,
  Layers,
  Image as ImageIcon,
  Film,
  FolderOpen,
  Sliders,
  RotateCcw,
  Undo2,
  Megaphone,
} from 'lucide-react';
import {
  discoverMetaAccountsAction,
  saveSocialAccountConnectionAction,
  disconnectSocialAccountAction,
  generateSocialDraftWithAiAction,
  suggestWeeklyGridAction,
  triggerImmediatePublishAction,
  rescheduleSocialPostAction,
  deleteSocialPostAction,
  syncTenantSocialMetricsAction,
  refineSocialLayoutWithAiAction,
} from './actions';
import type {
  SocialLayoutAssetMeta,
  SocialLayoutConfigMeta,
} from '@/lib/social/meta-graph';
import {
  SocialInboxTab,
  type InteractionSettingsProps,
  type SocialInteractionItem,
} from './SocialInboxTab';
import {
  SocialAdsTab,
  type AdsFunnelSummaryProps,
  type SocialAdCampaignItem,
} from './SocialAdsTab';

export interface SlideItem {
  slideNumber: number;
  badge: string;
  headline: string;
  body: string;
  customImageDataUrl?: string;
}

export interface StudioLayoutAsset extends SocialLayoutAssetMeta {
  dataUrl: string;
}

export interface StudioLayoutConfig extends Omit<SocialLayoutConfigMeta, 'assets'> {
  assets: StudioLayoutAsset[];
}

export interface SocialPostItem {
  id: string;
  title: string;
  format: 'carousel' | 'single_image' | 'reels_script';
  visualTheme: string;
  channels: 'ig_fb' | 'ig_only' | 'fb_only';
  toneName: string;
  caption: string;
  hashtags: string;
  slides: SlideItem[];
  layoutConfig?: StudioLayoutConfig | null;
  mediaUrls: string[];
  status: 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed';
  updatedDisplay?: string;
  scheduledDisplay: string | null;
  scheduledDateStr: string;
  scheduledTimeStr: string;
  publishedDisplay: string | null;
  igPermalink: string | null;
  fbPostId: string | null;
  errorMsg: string | null;
  reach: number;
  likesCount: number;
  commentsCount: number;
  savesCount: number;
  sharesCount: number;
}

interface RedesSociaisViewProps {
  tenant: {
    id: string;
    name: string;
    slug: string;
    instagram: string;
    whatsapp?: string;
    logoUrl: string | null;
  };
  account: {
    igUsername: string;
    igUserId: string;
    fbPageName: string;
    fbPageId: string;
    adAccountId: string;
    hasToken: boolean;
    brandPrimaryColor: string;
    brandAccentColor: string;
    brandBgColor: string;
    brandHandle: string;
    brandHeaderMode: 'name' | 'logo' | 'both' | 'none';
    status: 'connected' | 'disconnected' | 'error';
    lastSyncAt: string | null;
  };
  tonePresets: Array<{ id: string; name: string }>;
  defaultScheduleDate: string;
  defaultScheduleTime: string;
  interactionSettings: InteractionSettingsProps;
  interactions: SocialInteractionItem[];
  adsFunnelSummary: AdsFunnelSummaryProps;
  adCampaigns: SocialAdCampaignItem[];
  posts: SocialPostItem[];
}

type VisualThemeKey = 'classic_bem' | 'dark_forest' | 'warm_sand' | 'custom_brand';

const THEME_PRESETS: Record<
  Exclude<VisualThemeKey, 'custom_brand'>,
  {
    label: string;
    bg: string;
    cardSurface: string;
    primary: string;
    textMain: string;
    textBody: string;
    badgeBg: string;
    badgeText: string;
    accentLine: string;
  }
> = {
  classic_bem: {
    label: 'Clássico B.E.M. (Creme & Sálvia)',
    bg: '#FBF9F5',
    cardSurface: '#FFFFFF',
    primary: '#1F4D36',
    textMain: '#1E2620',
    textBody: '#4B554E',
    badgeBg: '#EBF3ED',
    badgeText: '#1F4D36',
    accentLine: '#C5D8CB',
  },
  dark_forest: {
    label: 'Floresta Profunda (Editorial Escuro)',
    bg: '#163526',
    cardSurface: '#1D4431',
    primary: '#E6F2EA',
    textMain: '#FBF9F5',
    textBody: '#D0E0D5',
    badgeBg: '#295B42',
    badgeText: '#EBF3ED',
    accentLine: '#3B7A5B',
  },
  warm_sand: {
    label: 'Areia Minimalista (Acolhedor)',
    bg: '#F4EFE6',
    cardSurface: '#FAF7F2',
    primary: '#5C4738',
    textMain: '#2C241E',
    textBody: '#5E5349',
    badgeBg: '#E7DEC8',
    badgeText: '#4A382B',
    accentLine: '#D6C8B4',
  },
};

function createDefaultLayoutConfig(
  headerMode: 'name' | 'logo' | 'both' | 'none'
): StudioLayoutConfig {
  return {
    imageUsageMode: 'agent_layout',
    publishToInstagramStories: true,
    headerMode,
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
}

function inferQuickAssetSettings(instruction: string): Pick<
  SocialLayoutAssetMeta,
  'role' | 'applyTo' | 'position' | 'scale' | 'opacity' | 'shape'
> {
  const txt = (instruction || '').toLowerCase();
  const applyTo: SocialLayoutAssetMeta['applyTo'] =
    txt.includes('capa') || txt.includes('slide 1')
      ? 'cover_only'
      : txt.includes('interno')
      ? 'content_only'
      : 'all';

  if (txt.includes('fundo') || txt.includes('background')) {
    return {
      role: 'background',
      applyTo,
      position: 'center',
      scale: 1,
      opacity: 1,
      shape: 'raw',
    };
  }
  if (txt.includes('marca d') || txt.includes('agua') || txt.includes('água')) {
    return {
      role: 'watermark',
      applyTo,
      position: 'center',
      scale: 1.2,
      opacity: 0.14,
      shape: 'raw',
    };
  }
  if (txt.includes('quadro') || txt.includes('destaque') || txt.includes('banner')) {
    return {
      role: 'hero_banner',
      applyTo,
      position: txt.includes('abaixo') ? 'below_body' : 'above_headline',
      scale: 1,
      opacity: 1,
      shape: 'rounded',
    };
  }

  let position: SocialLayoutAssetMeta['position'] = 'bottom_right';
  if (txt.includes('superior esq') || txt.includes('topo esq')) position = 'top_left';
  else if (txt.includes('superior') || txt.includes('topo')) position = 'top_right';
  else if (txt.includes('inferior esq')) position = 'bottom_left';
  else if (txt.includes('acima')) position = 'above_headline';
  else if (txt.includes('abaixo')) position = 'below_body';
  else if (txt.includes('centro') || txt.includes('meio')) position = 'center';

  const shape: SocialLayoutAssetMeta['shape'] =
    txt.includes('redond') || txt.includes('círcul') || txt.includes('circul')
      ? 'circle'
      : txt.includes('borda') || txt.includes('quadrad')
      ? 'rounded'
      : 'raw';

  return {
    role: 'decorative',
    applyTo,
    position,
    scale: 1,
    opacity: 0.95,
    shape,
  };
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = String(text || '').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let currentLine = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${currentLine} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        lines.push(currentLine);
        currentLine = words[i];
      }
    }
    lines.push(currentLine);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

async function compressImageFileToDataUrl(file: File, maxDim = 1350): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new window.Image();
      img.onload = () => {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (iw <= maxDim && ih <= maxDim && file.size < 450 * 1024) {
          resolve(rawUrl);
          return;
        }
        const ratio = Math.min(maxDim / iw, maxDim / ih, 1);
        const cw = Math.round(iw * ratio);
        const ch = Math.round(ih * ratio);
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const ctx = c.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        const keepAlpha = file.type === 'image/png' || file.type === 'image/webp';
        resolve(
          keepAlpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9)
        );
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Prepara arte externa já pronta (100% intacta, sem qualquer texto/moldura/película adicionados)
 * em JPEG de altíssima nitidez compatível com a publicação direta da Meta Graph API.
 */
async function prepareReadyPostImageDataUrl(file: File, maxDim = 1440): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new window.Image();
      img.onload = () => {
        const iw = img.naturalWidth || img.width || 1080;
        const ih = img.naturalHeight || img.height || 1350;
        const ratio = Math.min(maxDim / iw, maxDim / ih, 1);
        const cw = Math.round(iw * ratio);
        const ch = Math.round(ih * ratio);
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const ctx = c.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        resolve(c.toDataURL('image/jpeg', 0.96));
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function RedesSociaisView({
  tenant,
  account,
  tonePresets,
  defaultScheduleDate,
  defaultScheduleTime,
  interactionSettings,
  interactions,
  adsFunnelSummary,
  adCampaigns,
  posts,
}: RedesSociaisViewProps) {
  const router = useRouter();
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const [activeTab, setActiveTab] = useState<
    'studio' | 'calendar' | 'inbox' | 'metrics' | 'ads' | 'connect'
  >('studio');
  const [preselectedBoostPostId, setPreselectedBoostPostId] = useState<string | null>(
    null
  );
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
    showGoToDrafts?: boolean;
  } | null>(null);

  // =========================================================================
  // ESTADO DO ESTÚDIO (ABA 1)
  // =========================================================================
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [topic, setTopic] = useState('');
  const [format, setFormat] = useState<'carousel' | 'single_image' | 'reels_script'>('carousel');
  const [toneId, setToneId] = useState<string>(tonePresets[0]?.id || '');
  const [visualTheme, setVisualTheme] = useState<VisualThemeKey>('classic_bem');
  const [channels, setChannels] = useState<'ig_fb' | 'ig_only' | 'fb_only'>('ig_fb');
  const [scheduleDate, setScheduleDate] = useState(defaultScheduleDate);
  const [scheduleTime, setScheduleTime] = useState(defaultScheduleTime);

  const [layoutConfig, setLayoutConfig] = useState<StudioLayoutConfig>(() =>
    createDefaultLayoutConfig(account.brandHeaderMode || (tenant.logoUrl ? 'logo' : 'name'))
  );
  const [layoutHistory, setLayoutHistory] = useState<StudioLayoutConfig[]>([]);
  const [layoutPrompt, setLayoutPrompt] = useState('');
  const [isRefiningLayout, setIsRefiningLayout] = useState(false);
  const [lastLayoutSummary, setLastLayoutSummary] = useState<string | null>(null);

  const [slides, setSlides] = useState<SlideItem[]>([
    {
      slideNumber: 1,
      badge: 'CONSCIÊNCIA B.E.M.',
      headline: 'O que o seu corpo tenta dizer quando você silencia suas emoções?',
      body: 'Tensões recorrentes e exaustão constante costumam ser mensagens de bloqueios bioenergéticos pedindo acolhimento.',
    },
    {
      slideNumber: 2,
      badge: 'RAIZ EMOCIONAL',
      headline: 'Sintoma não é inimigo: é sinalização',
      body: 'Quando vivemos em estado de alerta prolongado, o sistema nervoso armazena memórias emocionais que travam nossa vitalidade.',
    },
    {
      slideNumber: 3,
      badge: 'PRÓXIMO PASSO',
      headline: 'Permita-se olhar para a causa com leveza',
      body: 'Agende sua sessão pelo link da bio ou envie uma mensagem direta para conversarmos.',
    },
  ]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [renderedDataUrls, setRenderedDataUrls] = useState<string[]>([]);
  const [caption, setCaption] = useState(
    'Quantas vezes tentamos resolver apenas no racional algo que o nosso corpo já carrega há anos?\n\nNa abordagem B.E.M., escutamos a raiz emocional e as frequências que ajudam seu organismo a sair do estado constante de defesa.\n\nSe esse tema conversa com o seu momento atual, envie uma mensagem ou toque no link da bio para agendar sua sessão.'
  );
  const [hashtags, setHashtags] = useState(
    '#medicinabioenergetica #autoconsciencia #equilibrioemocional #saudeintegrativa #terapiabem'
  );
  const [sourcesUsed, setSourcesUsed] = useState<string[]>([]);

  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isSuggestingWeek, setIsSuggestingWeek] = useState(false);
  const [weeklyIdeas, setWeeklyIdeas] = useState<
    Array<{
      title: string;
      format: 'carousel' | 'single_image' | 'reels_script';
      rationale: string;
    }>
  >([]);
  const [isSavingPost, setIsSavingPost] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);

  // =========================================================================
  // ESTADO DO CALENDÁRIO & MONITORAMENTO (ABAS 2 E 3)
  // =========================================================================
  const [calendarFilter, setCalendarFilter] = useState<
    'all' | 'scheduled' | 'published' | 'draft' | 'failed'
  >('all');
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [reschedDate, setReschedDate] = useState(defaultScheduleDate);
  const [reschedTime, setReschedTime] = useState(defaultScheduleTime);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [isSyncingMetrics, setIsSyncingMetrics] = useState(false);

  // =========================================================================
  // ESTADO DA CONEXÃO META INDEPENDENTE POR CONSULTÓRIO (ABA 4)
  // =========================================================================
  const [metaTokenInput, setMetaTokenInput] = useState('');
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveredAccounts, setDiscoveredAccounts] = useState<
    Array<{
      fbPageId: string;
      fbPageName: string;
      pageAccessToken: string;
      igUserId: string | null;
      igUsername: string | null;
      followersCount?: number;
    }>
  >([]);
  const [fbPageId, setFbPageId] = useState(account.fbPageId);
  const [fbPageName, setFbPageName] = useState(account.fbPageName);
  const [igUserId, setIgUserId] = useState(account.igUserId);
  const [igUsername, setIgUsername] = useState(account.igUsername);
  const [adAccountId, setAdAccountId] = useState(account.adAccountId);
  const [brandHandle, setBrandHandle] = useState(
    account.brandHandle || tenant.instagram || `@${tenant.slug}`
  );
  const [brandHeaderMode, setBrandHeaderMode] = useState<'name' | 'logo' | 'both' | 'none'>(
    account.brandHeaderMode || (tenant.logoUrl ? 'logo' : 'name')
  );
  const [brandPrimaryColor, setBrandPrimaryColor] = useState(account.brandPrimaryColor);
  const [brandAccentColor, setBrandAccentColor] = useState(account.brandAccentColor);
  const [brandBgColor, setBrandBgColor] = useState(account.brandBgColor);
  const [isSavingConnection, setIsSavingConnection] = useState(false);

  const loadCachedImage = useCallback(async (src: string): Promise<HTMLImageElement | null> => {
    if (!src) return null;
    const cached = imgCacheRef.current.get(src);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      return cached;
    }
    return new Promise((resolve) => {
      const img = new window.Image();
      if (!src.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        imgCacheRef.current.set(src, img);
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }, []);

  // =========================================================================
  // RENDERIZADOR AUTOMÁTICO HTML5 CANVAS (1080 x 1350 - PROPORÇÃO 4:5 IG)
  // =========================================================================
  const renderAllSlidesToDataUrls = useCallback(async (): Promise<string[]> => {
    if (typeof document === 'undefined') return [];

    // MODO IMAGEM PRONTA EXTERNA: retorna apenas as artes prontas intactas, sem adicionar nada por cima
    if (layoutConfig.imageUsageMode === 'ready_post') {
      return slides
        .map((s) => s.customImageDataUrl || '')
        .filter(Boolean);
    }

    const basePalette =
      visualTheme === 'custom_brand'
        ? {
            bg: brandBgColor || '#FBF9F5',
            cardSurface: '#FFFFFF',
            primary: brandPrimaryColor || '#1F4D36',
            textMain: '#1E2620',
            textBody: '#4B554E',
            badgeBg: brandAccentColor || '#EBF3ED',
            badgeText: brandPrimaryColor || '#1F4D36',
            accentLine: brandAccentColor || '#C5D8CB',
          }
        : THEME_PRESETS[visualTheme];

    const hasAnyBgImage = layoutConfig.assets.some((a) => a.role === 'background');

    const palette = {
      bg: layoutConfig.customBgColor || basePalette.bg,
      primary: layoutConfig.customPrimaryColor || basePalette.primary,
      textMain:
        layoutConfig.customTextColor ||
        (hasAnyBgImage && layoutConfig.bgOverlayOpacity >= 0.45 && layoutConfig.bgOverlayColor.toLowerCase() !== '#fbf9f5'
          ? '#FBF9F5'
          : basePalette.textMain),
      textBody:
        layoutConfig.customBodyColor ||
        (hasAnyBgImage && layoutConfig.bgOverlayOpacity >= 0.45 && layoutConfig.bgOverlayColor.toLowerCase() !== '#fbf9f5'
          ? '#E2ECE5'
          : basePalette.textBody),
      badgeBg: layoutConfig.customBadgeBgColor || basePalette.badgeBg,
      badgeText: layoutConfig.customBadgeTextColor || basePalette.badgeText,
      accentLine: basePalette.accentLine,
    };

    const handleLabel = (brandHandle || account.igUsername || `@${tenant.slug}`).startsWith('@')
      ? brandHandle || account.igUsername || `@${tenant.slug}`
      : `@${brandHandle}`;

    const logoImg = tenant.logoUrl ? await loadCachedImage(tenant.logoUrl) : null;

    // Pré-carrega todas as imagens de apoio enviadas pelo terapeuta
    const loadedAssets = await Promise.all(
      layoutConfig.assets.map(async (asset) => ({
        meta: asset,
        img: await loadCachedImage(asset.dataUrl),
      }))
    );

    const urls: string[] = [];

    for (let idx = 0; idx < slides.length; idx++) {
      const slide = slides[idx];
      if (slide.customImageDataUrl) {
        urls.push(slide.customImageDataUrl);
        continue;
      }

      const isCover = idx === 0;
      const activeAssets = loadedAssets.filter(({ meta, img }) => {
        if (!img) return false;
        if (meta.applyTo === 'cover_only' && !isCover) return false;
        if (meta.applyTo === 'content_only' && isCover) return false;
        return true;
      });

      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      // 1. Fundo base sólido
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, 1080, 1350);

      // 2. Imagem de Fundo (se configurada) + Película de leitura
      const bgAsset = activeAssets.find((a) => a.meta.role === 'background');
      if (bgAsset?.img) {
        ctx.save();
        ctx.globalAlpha = bgAsset.meta.opacity ?? 1;
        drawCoverImage(ctx, bgAsset.img, 0, 0, 1080, 1350);
        ctx.restore();

        if (layoutConfig.bgOverlayOpacity > 0) {
          ctx.save();
          ctx.globalAlpha = layoutConfig.bgOverlayOpacity;
          ctx.fillStyle = layoutConfig.bgOverlayColor || '#10281C';
          ctx.fillRect(0, 0, 1080, 1350);
          ctx.restore();
        }
      } else if (layoutConfig.showOrnaments) {
        ctx.save();
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = palette.primary;
        ctx.beginPath();
        ctx.arc(980, 140, 260, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(90, 1250, 220, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 3. Marca d'Água (se houver imagem com role='watermark')
      for (const wm of activeAssets.filter((a) => a.meta.role === 'watermark')) {
        if (!wm.img) continue;
        const maxSide = 560 * (wm.meta.scale || 1);
        const ratio = Math.min(maxSide / wm.img.naturalWidth, maxSide / wm.img.naturalHeight);
        const ww = wm.img.naturalWidth * ratio;
        const wh = wm.img.naturalHeight * ratio;
        ctx.save();
        ctx.globalAlpha = wm.meta.opacity ?? 0.14;
        ctx.drawImage(wm.img, 540 - ww / 2, 675 - wh / 2, ww, wh);
        ctx.restore();
      }

      // 4. Moldura interna sutil
      if (layoutConfig.showFrame) {
        ctx.save();
        ctx.globalAlpha = bgAsset ? 0.35 : 1;
        ctx.strokeStyle = palette.accentLine;
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, 56, 56, 968, 1238, 42);
        ctx.stroke();
        ctx.restore();
      }

      // 5. Cabeçalho: Nome, Logomarca (Configurações), Ambos ou Oculto
      let headerBottomY = 175;
      const showLogoInHeader =
        (layoutConfig.headerMode === 'logo' || layoutConfig.headerMode === 'both') &&
        Boolean(logoImg);
      const showNameInHeader =
        layoutConfig.headerMode === 'name' ||
        layoutConfig.headerMode === 'both' ||
        (layoutConfig.headerMode === 'logo' && !logoImg);

      // Contador de slides (1/5) no canto superior direito
      if (slides.length > 1) {
        const counterText = `${idx + 1} / ${slides.length}`;
        ctx.font = '700 25px system-ui, -apple-system, Segoe UI, sans-serif';
        const cw = ctx.measureText(counterText).width;
        const counterX = layoutConfig.logoAlign === 'right' ? 108 : 972 - cw - 44;
        ctx.fillStyle = palette.badgeBg;
        drawRoundedRect(ctx, counterX, 102, cw + 44, 50, 25);
        ctx.fill();
        ctx.fillStyle = palette.badgeText;
        ctx.fillText(counterText, counterX + 22, 136);
      }

      if (showLogoInHeader && logoImg) {
        const maxLogoH = Math.round(74 * (layoutConfig.logoScale || 1));
        const maxLogoW = Math.round(340 * (layoutConfig.logoScale || 1));
        const lRatio = Math.min(
          maxLogoW / (logoImg.naturalWidth || 1),
          maxLogoH / (logoImg.naturalHeight || 1)
        );
        const drawW = Math.round((logoImg.naturalWidth || 1) * lRatio);
        const drawH = Math.round((logoImg.naturalHeight || 1) * lRatio);

        let logoX = 108;
        if (layoutConfig.logoAlign === 'center') logoX = Math.round(540 - drawW / 2);
        else if (layoutConfig.logoAlign === 'right') logoX = Math.round(972 - drawW);

        const logoY = 102;
        ctx.drawImage(logoImg, logoX, logoY, drawW, drawH);
        headerBottomY = Math.max(headerBottomY, logoY + drawH + 34);

        if (layoutConfig.headerMode === 'both') {
          ctx.fillStyle = palette.textMain;
          ctx.font = '700 24px system-ui, -apple-system, Segoe UI, sans-serif';
          const nameTxt = tenant.name.toUpperCase().slice(0, 36);
          const nw = ctx.measureText(nameTxt).width;
          const nameX =
            layoutConfig.logoAlign === 'center'
              ? 540 - nw / 2
              : layoutConfig.logoAlign === 'right'
              ? 972 - nw
              : 108;
          ctx.fillText(nameTxt, nameX, logoY + drawH + 32);
          headerBottomY = logoY + drawH + 62;
        }
      } else if (showNameInHeader && layoutConfig.headerMode !== 'none') {
        ctx.fillStyle = bgAsset ? palette.textMain : palette.primary;
        const nameFontPx = Math.round(26 * Math.min(1.5, Math.max(0.85, layoutConfig.logoScale || 1)));
        ctx.font = `700 ${nameFontPx}px system-ui, -apple-system, Segoe UI, sans-serif`;
        const nameTxt = tenant.name.toUpperCase().slice(0, 34);
        const nw = ctx.measureText(nameTxt).width;
        const nameX =
          layoutConfig.logoAlign === 'center'
            ? 540 - nw / 2
            : layoutConfig.logoAlign === 'right'
            ? 972 - nw
            : 108;
        ctx.fillText(nameTxt, nameX, 140);
        headerBottomY = 185;
      }

      // 6. Hero Banner acima do título (se houver asset role='hero_banner' position='above_headline')
      const heroAbove = activeAssets.find(
        (a) => a.meta.role === 'hero_banner' && a.meta.position === 'above_headline'
      );
      if (heroAbove?.img) {
        const boxH = Math.round(290 * (heroAbove.meta.scale || 1));
        ctx.save();
        drawRoundedRect(ctx, 108, headerBottomY + 10, 864, boxH, 28);
        ctx.clip();
        ctx.globalAlpha = heroAbove.meta.opacity ?? 1;
        drawCoverImage(ctx, heroAbove.img, 108, headerBottomY + 10, 864, boxH);
        ctx.restore();
        headerBottomY += boxH + 42;
      }

      // 7. Cálculo de altura do bloco central (Badge + Headline + Linha + Body) para alinhamento vertical
      const badgeFontPx = Math.round(24 * (layoutConfig.badgeScale || 1));
      const badgeBoxH = Math.round(52 * (layoutConfig.badgeScale || 1));

      const baseHeadlineSize = isCover ? 66 : 58;
      const headlineFontPx = Math.round(baseHeadlineSize * (layoutConfig.headlineScale || 1));
      const headlineFontFamily =
        layoutConfig.headlineFont === 'sans'
          ? 'system-ui, -apple-system, Segoe UI, sans-serif'
          : 'Georgia, "Times New Roman", serif';
      ctx.font = `800 ${headlineFontPx}px ${headlineFontFamily}`;
      const headlineLines = wrapCanvasLines(ctx, slide.headline || '', 860).slice(0, 7);
      const headlineLineH = Math.round(headlineFontPx * 1.22);

      const bodyFontPx = Math.round(38 * (layoutConfig.bodyScale || 1));
      ctx.font = `400 ${bodyFontPx}px system-ui, -apple-system, Segoe UI, sans-serif`;
      const bodyLines = wrapCanvasLines(ctx, slide.body || '', 860).slice(0, 9);
      const bodyLineH = Math.round(bodyFontPx * 1.42);

      const totalContentH =
        (layoutConfig.showBadge ? badgeBoxH + 44 : 0) +
        headlineLines.length * headlineLineH +
        (layoutConfig.showDividerLine ? 58 : 28) +
        bodyLines.length * bodyLineH;

      const availableTop = Math.max(210, headerBottomY + 24);
      const availableBottom = 1130;
      let cursorY = availableTop;

      if (layoutConfig.verticalAlign === 'center') {
        cursorY = Math.max(
          availableTop,
          Math.round((availableTop + availableBottom - totalContentH) / 2)
        );
      } else if (layoutConfig.verticalAlign === 'bottom') {
        cursorY = Math.max(availableTop, availableBottom - totalContentH);
      }

      const isCentered = layoutConfig.textAlign === 'center';

      const hasBadgeText = Boolean(slide.badge && slide.badge.trim().length > 0);
      const hasHeadlineText = Boolean(slide.headline && slide.headline.trim().length > 0);
      const hasBodyText = Boolean(slide.body && slide.body.trim().length > 0);
      const isSlideTextCompletelyCleared =
        !hasBadgeText && !hasHeadlineText && !hasBodyText && layoutConfig.headerMode === 'none';

      // 7a. Selo (Badge) — não força "SLIDE 1" se o usuário limpou o campo
      if (layoutConfig.showBadge && hasBadgeText) {
        const badgeLabel = slide.badge.trim().toUpperCase();
        ctx.font = `700 ${badgeFontPx}px system-ui, -apple-system, Segoe UI, sans-serif`;
        const badgeWidth = ctx.measureText(badgeLabel).width + 48;
        const badgeX = isCentered ? Math.round(540 - badgeWidth / 2) : 108;
        ctx.fillStyle = palette.badgeBg;
        drawRoundedRect(ctx, badgeX, cursorY, badgeWidth, badgeBoxH, Math.round(badgeBoxH / 2));
        ctx.fill();
        ctx.fillStyle = palette.badgeText;
        ctx.fillText(badgeLabel, badgeX + 24, cursorY + Math.round(badgeBoxH * 0.67));
        cursorY += badgeBoxH + 44;
      }

      // 7b. Título (Headline)
      if (hasHeadlineText) {
        ctx.fillStyle = palette.textMain;
        ctx.font = `800 ${headlineFontPx}px ${headlineFontFamily}`;
        cursorY += Math.round(headlineFontPx * 0.82);
        for (const line of headlineLines) {
          const lw = ctx.measureText(line).width;
          const lx = isCentered ? Math.round(540 - lw / 2) : 108;
          ctx.fillText(line, lx, cursorY);
          cursorY += headlineLineH;
        }
      }

      // 7c. Linha divisória (apenas quando houver título ou corpo)
      if (layoutConfig.showDividerLine && (hasHeadlineText || hasBodyText)) {
        if (hasHeadlineText) cursorY -= Math.round(headlineLineH * 0.25);
        const divX = isCentered ? 540 - 55 : 108;
        ctx.fillStyle = palette.primary;
        drawRoundedRect(ctx, divX, cursorY, 110, 6, 3);
        ctx.fill();
        cursorY += 58;
      } else if (hasHeadlineText || hasBodyText) {
        cursorY += 24;
      }

      // 7d. Corpo de texto (Body)
      if (hasBodyText) {
        ctx.fillStyle = palette.textBody;
        ctx.font = `400 ${bodyFontPx}px system-ui, -apple-system, Segoe UI, sans-serif`;
        for (const bLine of bodyLines) {
          const bw = ctx.measureText(bLine).width;
          const bx = isCentered ? Math.round(540 - bw / 2) : 108;
          ctx.fillText(bLine, bx, cursorY);
          cursorY += bodyLineH;
        }
      }

      // 8. Hero Banner abaixo do texto (se configurado)
      const heroBelow = activeAssets.find(
        (a) => a.meta.role === 'hero_banner' && a.meta.position !== 'above_headline'
      );
      if (heroBelow?.img && cursorY < 1020) {
        const boxH = Math.min(1125 - cursorY, Math.round(280 * (heroBelow.meta.scale || 1)));
        if (boxH > 90) {
          ctx.save();
          drawRoundedRect(ctx, 108, cursorY + 12, 864, boxH, 28);
          ctx.clip();
          ctx.globalAlpha = heroBelow.meta.opacity ?? 1;
          drawCoverImage(ctx, heroBelow.img, 108, cursorY + 12, 864, boxH);
          ctx.restore();
        }
      }

      // 9. Imagens Decorativas / Detalhes posicionados (role='decorative')
      for (const dec of activeAssets.filter((a) => a.meta.role === 'decorative')) {
        if (!dec.img) continue;
        const targetBox = Math.round(220 * (dec.meta.scale || 1));
        const iw = dec.img.naturalWidth || 1;
        const ih = dec.img.naturalHeight || 1;
        const ratio = Math.min(targetBox / iw, targetBox / ih);
        const dw = dec.meta.shape === 'circle' ? targetBox : Math.round(iw * ratio);
        const dh = dec.meta.shape === 'circle' ? targetBox : Math.round(ih * ratio);

        let dx = 972 - dw;
        let dy = 1135 - dh;

        switch (dec.meta.position) {
          case 'top_right':
            dx = 972 - dw;
            dy = slides.length > 1 ? 172 : 100;
            break;
          case 'top_left':
            dx = 108;
            dy = headerBottomY;
            break;
          case 'bottom_left':
            dx = 108;
            dy = 1135 - dh;
            break;
          case 'bottom_right':
            dx = 972 - dw;
            dy = 1135 - dh;
            break;
          case 'above_headline':
            dx = isCentered ? Math.round(540 - dw / 2) : 108;
            dy = Math.max(96, availableTop - dh - 16);
            break;
          case 'below_body':
            dx = isCentered ? Math.round(540 - dw / 2) : 108;
            dy = Math.min(1135 - dh, cursorY + 16);
            break;
          case 'center':
            dx = Math.round(540 - dw / 2);
            dy = Math.round(675 - dh / 2);
            break;
        }

        ctx.save();
        ctx.globalAlpha = dec.meta.opacity ?? 0.95;
        if (dec.meta.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(dx + dw / 2, dy + dh / 2, dw / 2, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          drawCoverImage(ctx, dec.img, dx, dy, dw, dh);
        } else if (dec.meta.shape === 'rounded') {
          drawRoundedRect(ctx, dx, dy, dw, dh, 24);
          ctx.clip();
          drawCoverImage(ctx, dec.img, dx, dy, dw, dh);
        } else {
          ctx.drawImage(dec.img, dx, dy, dw, dh);
        }
        ctx.restore();
      }

      // 10. Rodapé com @arroba (oculta automaticamente se showFooter=false ou se todos os campos foram limpos)
      if ((layoutConfig.showFooter ?? true) && !isSlideTextCompletelyCleared) {
        ctx.save();
        ctx.globalAlpha = bgAsset ? 0.45 : 1;
        ctx.strokeStyle = palette.accentLine;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(108, 1165);
        ctx.lineTo(972, 1165);
        ctx.stroke();
        ctx.restore();

        if (layoutConfig.footerShowLogo && logoImg) {
          const fRatio = Math.min(54 / logoImg.naturalWidth, 54 / logoImg.naturalHeight);
          const fw = Math.round(logoImg.naturalWidth * fRatio);
          const fh = Math.round(logoImg.naturalHeight * fRatio);
          ctx.drawImage(logoImg, 108, Math.round(1222 - fh / 2), fw, fh);
          ctx.fillStyle = palette.textMain;
          ctx.font = '600 28px system-ui, -apple-system, Segoe UI, sans-serif';
          ctx.fillText(handleLabel, 108 + fw + 16, 1232);
        } else {
          ctx.fillStyle = palette.primary;
          ctx.beginPath();
          ctx.arc(134, 1222, 26, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = visualTheme === 'dark_forest' ? '#163526' : '#FFFFFF';
          ctx.font = '700 26px system-ui, -apple-system, Segoe UI, sans-serif';
          const initial = (tenant.name || 'B')[0].toUpperCase();
          const iw = ctx.measureText(initial).width;
          ctx.fillText(initial, 134 - iw / 2, 1231);

          ctx.fillStyle = palette.textMain;
          ctx.font = '600 28px system-ui, -apple-system, Segoe UI, sans-serif';
          ctx.fillText(handleLabel, 176, 1232);
        }

        if (idx < slides.length - 1 && format === 'carousel') {
          const swipeTxt = 'Deslize →';
          ctx.font = '700 28px system-ui, -apple-system, Segoe UI, sans-serif';
          const sw = ctx.measureText(swipeTxt).width;
          ctx.fillStyle = bgAsset ? palette.textMain : palette.primary;
          ctx.fillText(swipeTxt, 972 - sw, 1232);
        } else {
          const saveTxt = 'Salve para consultar';
          ctx.font = '600 25px system-ui, -apple-system, Segoe UI, sans-serif';
          const sw = ctx.measureText(saveTxt).width;
          ctx.fillStyle = palette.textBody;
          ctx.fillText(saveTxt, 972 - sw, 1232);
        }
      }

      urls.push(canvas.toDataURL('image/jpeg', 0.92));
    }

    return urls;
  }, [
    slides,
    visualTheme,
    layoutConfig,
    brandBgColor,
    brandPrimaryColor,
    brandAccentColor,
    brandHandle,
    account.igUsername,
    tenant.name,
    tenant.slug,
    tenant.logoUrl,
    format,
    loadCachedImage,
  ]);

  useEffect(() => {
    let active = true;
    renderAllSlidesToDataUrls().then((urls) => {
      if (active) setRenderedDataUrls(urls);
    });
    return () => {
      active = false;
    };
  }, [renderAllSlidesToDataUrls]);

  // =========================================================================
  // HANDLERS DE IMAGENS DE APOIO & DIREÇÃO DE ARTE POR PROMPT (ITENS 2, 3, 4)
  // =========================================================================
  function pushLayoutUndoSnapshot() {
    setLayoutHistory((prev) => [...prev.slice(-8), layoutConfig]);
  }

  function handleSwitchImageUsageMode(nextMode: 'agent_layout' | 'ready_post') {
    if (nextMode === 'ready_post') {
      const existingReady = slides.filter((s) => Boolean(s.customImageDataUrl));
      // Se o usuário já havia subido alguma imagem em "Imagem para o Agente", aproveita-a intacta!
      if (existingReady.length === 0 && layoutConfig.assets.length > 0) {
        const convertedSlides: SlideItem[] = layoutConfig.assets.slice(0, 10).map((a, idx) => ({
          slideNumber: idx + 1,
          badge: '',
          headline: '',
          body: '',
          customImageDataUrl: a.dataUrl,
        }));
        setSlides(convertedSlides);
        setFormat(convertedSlides.length > 1 ? 'carousel' : 'single_image');
        setActiveSlideIdx(0);
      } else if (existingReady.length === 0) {
        setSlides([]);
        setActiveSlideIdx(0);
      }
    } else if (slides.length === 0) {
      setSlides([
        {
          slideNumber: 1,
          badge: 'CONSCIÊNCIA B.E.M.',
          headline: 'O que o seu corpo tenta dizer quando você silencia suas emoções?',
          body: 'Tensões recorrentes e exaustão constante costumam ser mensagens de bloqueios bioenergéticos pedindo acolhimento.',
        },
      ]);
      setActiveSlideIdx(0);
    }

    setLayoutConfig((prev) => ({
      ...prev,
      imageUsageMode: nextMode,
    }));
  }

  async function handleUploadReadyPostImages(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = '';

    try {
      const preparedUrls: string[] = [];
      for (const file of files) {
        const cleanJpg = await prepareReadyPostImageDataUrl(file);
        preparedUrls.push(cleanJpg);
      }

      setSlides((prev) => {
        const currentReady = prev.filter((s) => Boolean(s.customImageDataUrl));
        const merged = [
          ...currentReady,
          ...preparedUrls.map((url, idx) => ({
            slideNumber: currentReady.length + idx + 1,
            badge: '',
            headline: '',
            body: '',
            customImageDataUrl: url,
          })),
        ]
          .slice(0, 10)
          .map((s, idx) => ({ ...s, slideNumber: idx + 1 }));

        setFormat(merged.length > 1 ? 'carousel' : 'single_image');
        setActiveSlideIdx(Math.max(0, merged.length - preparedUrls.length));
        return merged;
      });

      setLayoutConfig((prev) => ({ ...prev, imageUsageMode: 'ready_post' }));
      setFeedback({
        type: 'success',
        text: `${preparedUrls.length} arte(s) pronta(s) carregada(s) 100% intacta(s) (sem textos ou assinaturas sobrepostos)! Basta preencher a legenda e publicar ou agendar.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Erro ao carregar imagem pronta.',
      });
    }
  }

  function handleMoveReadySlide(idx: number, direction: -1 | 1) {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= slides.length) return;
    setSlides((prev) => {
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy.map((s, i) => ({ ...s, slideNumber: i + 1 }));
    });
    setActiveSlideIdx(targetIdx);
  }

  function handleRemoveReadySlide(idx: number) {
    setSlides((prev) => {
      const next = prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, slideNumber: i + 1 }));
      setFormat(next.length > 1 ? 'carousel' : 'single_image');
      setActiveSlideIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  }

  async function handleAddLayoutAssets(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = '';

    try {
      const added: StudioLayoutAsset[] = [];
      for (let i = 0; i < files.length; i++) {
        const dataUrl = await compressImageFileToDataUrl(files[i]);
        const num = layoutConfig.assets.length + i + 1;
        const defaultInst =
          num === 1 ? 'Usar como fundo suave' : 'Usar como detalhe ou elemento decorativo';
        const inferred = inferQuickAssetSettings(defaultInst);

        added.push({
          id: `asset_${Date.now()}_${i}`,
          label: `Imagem ${num}`,
          dataUrl,
          instruction: defaultInst,
          ...inferred,
        });
      }

      pushLayoutUndoSnapshot();
      setLayoutConfig((prev) => ({
        ...prev,
        assets: [...prev.assets, ...added],
      }));
      setFeedback({
        type: 'info',
        text: `${added.length} imagem(ns) adicionada(s) ao layout! Descreva abaixo como usar cada uma e clique em "Aplicar Instruções com IA" (ou gere o post).`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Não foi possível carregar a imagem.',
      });
    }
  }

  function handleUpdateAssetInstruction(assetId: string, instruction: string) {
    const quick = inferQuickAssetSettings(instruction);
    setLayoutConfig((prev) => ({
      ...prev,
      assets: prev.assets.map((a) =>
        a.id === assetId
          ? {
              ...a,
              instruction,
              role: quick.role,
              applyTo: quick.applyTo,
              position: quick.position,
              shape: quick.shape,
            }
          : a
      ),
    }));
  }

  function handleRemoveAsset(assetId: string) {
    pushLayoutUndoSnapshot();
    setLayoutConfig((prev) => ({
      ...prev,
      assets: prev.assets
        .filter((a) => a.id !== assetId)
        .map((a, idx) => ({ ...a, label: `Imagem ${idx + 1}` })),
    }));
  }

  async function handleRunLayoutAi(customPromptOverride?: string) {
    const promptToSend = (customPromptOverride ?? layoutPrompt).trim();
    if (!promptToSend && layoutConfig.assets.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Escreva o ajuste desejado (ex: "Aumentar a logomarca, diminuir o título") ou envie uma imagem com instrução.',
      });
      return;
    }

    setIsRefiningLayout(true);
    setFeedback(null);
    try {
      const assetsMeta: SocialLayoutAssetMeta[] = layoutConfig.assets.map(
        ({ dataUrl: _unused, ...meta }) => meta
      );
      const currentMeta: SocialLayoutConfigMeta = {
        ...layoutConfig,
        assets: assetsMeta,
      };

      const res = await refineSocialLayoutWithAiAction({
        currentLayout: currentMeta,
        userPrompt: promptToSend || undefined,
        assets: assetsMeta,
      });

      pushLayoutUndoSnapshot();
      setLayoutConfig((prev) => ({
        ...res.layout,
        assets: prev.assets.map((orig) => {
          const updatedMeta = res.layout.assets.find((m) => m.id === orig.id);
          return updatedMeta ? { ...updatedMeta, dataUrl: orig.dataUrl } : orig;
        }),
      }));
      setLastLayoutSummary(res.summary);
      if (!customPromptOverride) setLayoutPrompt('');
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Erro ao aplicar ajuste visual com IA.',
      });
    } finally {
      setIsRefiningLayout(false);
    }
  }

  function handleUndoLayout() {
    if (layoutHistory.length === 0) return;
    const previous = layoutHistory[layoutHistory.length - 1];
    setLayoutHistory((prev) => prev.slice(0, -1));
    setLayoutConfig(previous);
    setLastLayoutSummary('Último ajuste visual desfeito.');
  }

  function handleResetLayout() {
    pushLayoutUndoSnapshot();
    setLayoutConfig((prev) => ({
      ...createDefaultLayoutConfig(prev.headerMode),
      assets: prev.assets,
    }));
    setLastLayoutSummary('Proporções e cores do layout restauradas para o padrão.');
  }

  // =========================================================================
  // HANDLERS DO ESTÚDIO DE CONTEÚDO
  // =========================================================================
  async function handleSuggestWeek() {
    setFeedback(null);
    setIsSuggestingWeek(true);
    try {
      const ideas = await suggestWeeklyGridAction();
      setWeeklyIdeas(ideas);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Erro ao sugerir grade semanal.',
      });
    } finally {
      setIsSuggestingWeek(false);
    }
  }

  async function handleGenerateWithAi() {
    if (!topic.trim()) {
      setFeedback({
        type: 'error',
        text: 'Digite um tema ou escolha uma sugestão da grade semanal antes de gerar.',
      });
      return;
    }
    setFeedback(null);
    setIsGeneratingAi(true);
    try {
      const draft = await generateSocialDraftWithAiAction({
        topic: topic.trim(),
        format,
        toneId: toneId || undefined,
      });
      setSlides(draft.slides);
      setActiveSlideIdx(0);
      setCaption(draft.caption);
      setHashtags(draft.hashtags);
      setSourcesUsed(draft.sourcesUsed || []);

      // Se o terapeuta subiu imagens com instruções para o agente, já aplica automaticamente na criação!
      if (layoutConfig.assets.length > 0) {
        const assetsMeta: SocialLayoutAssetMeta[] = layoutConfig.assets.map(
          ({ dataUrl: _unused, ...meta }) => meta
        );
        const layoutRes = await refineSocialLayoutWithAiAction({
          currentLayout: { ...layoutConfig, assets: assetsMeta },
          userPrompt:
            layoutPrompt.trim() ||
            'Organize harmoniosamente as imagens enviadas no layout dos slides conforme suas instruções.',
          assets: assetsMeta,
        });
        setLayoutConfig((prev) => ({
          ...layoutRes.layout,
          assets: prev.assets.map((orig) => {
            const updatedMeta = layoutRes.layout.assets.find((m) => m.id === orig.id);
            return updatedMeta ? { ...updatedMeta, dataUrl: orig.dataUrl } : orig;
          }),
        }));
        setLastLayoutSummary(layoutRes.summary);
      }

      setFeedback({
        type: 'success',
        text: 'Conteúdo e slides criados! Use o campo "Ajustar Layout com IA" abaixo do preview caso queira aumentar logo, mudar fontes ou reposicionar elementos.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Falha ao gerar conteúdo com IA.',
      });
    } finally {
      setIsGeneratingAi(false);
    }
  }

  function updateCurrentSlide(patch: Partial<SlideItem>) {
    setSlides((prev) =>
      prev.map((s, i) => (i === activeSlideIdx ? { ...s, ...patch } : s))
    );
  }

  function handleAddSlide() {
    if (slides.length >= 10) return;
    const nextIdx = slides.length;
    setSlides((prev) => [
      ...prev,
      {
        slideNumber: nextIdx + 1,
        badge: `SLIDE ${nextIdx + 1}`,
        headline: 'Novo ponto chave deste tema',
        body: 'Escreva uma explicação breve ou suba uma foto personalizada.',
      },
    ]);
    setActiveSlideIdx(nextIdx);
  }

  function handleRemoveSlide(idx: number) {
    if (slides.length <= 1) return;
    const updated = slides
      .filter((_, i) => i !== idx)
      .map((s, n) => ({ ...s, slideNumber: n + 1 }));
    setSlides(updated);
    setActiveSlideIdx(Math.max(0, Math.min(activeSlideIdx, updated.length - 1)));
  }

  async function handleCustomImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const compressed = await compressImageFileToDataUrl(file);
    updateCurrentSlide({ customImageDataUrl: compressed });
  }

  function handleDownloadCurrentSlide() {
    const url = renderedDataUrls[activeSlideIdx];
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tenant.slug}-slide-${activeSlideIdx + 1}.jpg`;
    a.click();
  }

  async function buildStoryDataUrlFromCover(
    coverDataUrl: string,
    fallbackBg: string,
    fallbackPrimary: string
  ): Promise<string | null> {
    try {
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = coverDataUrl;
      });
      if (!img) return null;

      const W = 1080;
      const H = 1920;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      // Amostra a cor do topo da imagem para criar um fundo contínuo sem bordas bruscas
      let topColor = fallbackBg;
      let bottomColor = fallbackBg;
      try {
        const sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = 4;
        sampleCanvas.height = 4;
        const sctx = sampleCanvas.getContext('2d');
        if (sctx) {
          sctx.drawImage(img, 0, 0, 4, 4);
          const pTop = sctx.getImageData(0, 0, 1, 1).data;
          const pBot = sctx.getImageData(3, 3, 1, 1).data;
          topColor = `rgb(${pTop[0]}, ${pTop[1]}, ${pTop[2]})`;
          bottomColor = `rgb(${pBot[0]}, ${pBot[1]}, ${pBot[2]})`;
        }
      } catch {
        // usa fallback da paleta
      }

      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, topColor);
      grad.addColorStop(0.5, fallbackBg);
      grad.addColorStop(1, bottomColor);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Leve brilho ambiente central
      ctx.save();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = fallbackPrimary;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 520, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Encaixa a arte inteira (sem cortar nada) dentro da zona segura dos Stories (9:16)
      const maxW = 960;
      const maxH = 1320;
      const scale = Math.min(maxW / img.width, maxH / img.height);
      const drawW = Math.round(img.width * scale);
      const drawH = Math.round(img.height * scale);
      const drawX = Math.round((W - drawW) / 2);
      const drawY = Math.round((H - drawH) / 2);
      const radius = 28;

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.16)';
      ctx.shadowBlur = 44;
      ctx.shadowOffsetY = 18;
      ctx.beginPath();
      ctx.roundRect(drawX, drawY, drawW, drawH, radius);
      ctx.fillStyle = fallbackBg;
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(drawX, drawY, drawW, drawH, radius);
      ctx.clip();
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      ctx.restore();

      return canvas.toDataURL('image/jpeg', 0.92);
    } catch {
      return null;
    }
  }

  async function handleSaveOrPublish(actionMode: 'draft' | 'schedule' | 'publish_now') {
    setFeedback(null);

    if (actionMode === 'publish_now' && account.status !== 'connected') {
      setFeedback({
        type: 'error',
        text: 'Conecte primeiro o Instagram e a Página do Facebook deste consultório na aba "Conexão Meta" antes de publicar.',
      });
      setActiveTab('connect');
      return;
    }

    setIsSavingPost(true);
    try {
      const freshImages = await renderAllSlidesToDataUrls();
      if (freshImages.length === 0) {
        setIsSavingPost(false);
        setFeedback({
          type: 'error',
          text: 'Envie pelo menos 1 imagem pronta antes de salvar, agendar ou publicar.',
        });
        return;
      }

      const selectedToneName =
        tonePresets.find((t) => t.id === toneId)?.name || '';
      const fallbackCaptionTitle = caption.trim().split('\n')[0]?.slice(0, 52);

      let storyImageDataUrl: string | null = null;
      if (
        channels !== 'fb_only' &&
        layoutConfig.publishToInstagramStories !== false &&
        freshImages[0]
      ) {
        const themePalette =
          visualTheme === 'custom_brand'
            ? THEME_PRESETS.classic_bem
            : THEME_PRESETS[visualTheme];
        storyImageDataUrl = await buildStoryDataUrlFromCover(
          freshImages[0],
          layoutConfig.customBgColor || themePalette.bg,
          layoutConfig.customPrimaryColor || themePalette.primary
        );
      }

      const res = await fetch('/api/social/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: editingPostId,
          actionMode,
          title:
            topic.trim() ||
            slides[0]?.headline?.trim() ||
            fallbackCaptionTitle ||
            'Publicação B.E.M.',
          format:
            layoutConfig.imageUsageMode === 'ready_post'
              ? freshImages.length > 1
                ? 'carousel'
                : 'single_image'
              : format,
          visualTheme,
          channels,
          toneName: selectedToneName,
          caption,
          hashtags,
          slides,
          layoutConfig,
          imageDataUrls: freshImages,
          storyImageDataUrl,
          scheduledDateStr: scheduleDate,
          scheduledTimeStr: scheduleTime,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Erro ao salvar publicação.');
      }

      if (actionMode === 'publish_now') {
        if (data.publishResult?.success) {
          setFeedback({
            type: 'success',
            text: 'Publicação enviada com sucesso para suas redes sociais!',
          });
          setEditingPostId(null);
          setActiveTab('calendar');
        } else {
          setFeedback({
            type: 'error',
            text: `Post salvo, mas a API da Meta retornou aviso: ${
              data.publishResult?.error || 'verifique as permissões do token.'
            }`,
          });
        }
      } else if (actionMode === 'schedule') {
        setFeedback({
          type: 'success',
          text: `Publicação programada para ${scheduleDate
            .split('-')
            .reverse()
            .join('/')} às ${scheduleTime}!`,
        });
        setEditingPostId(null);
        setCalendarFilter('scheduled');
        setActiveTab('calendar');
      } else {
        setEditingPostId(data.postId);
        setFeedback({
          type: 'success',
          text: 'Rascunho salvo com sucesso! Ele já aparece na barra "Meus Rascunhos Salvos" logo abaixo e também na aba "Rascunhos & Fila".',
          showGoToDrafts: true,
        });
      }

      router.refresh();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Falha ao salvar publicação.',
      });
    } finally {
      setIsSavingPost(false);
    }
  }

  function loadPostIntoStudio(post: SocialPostItem) {
    setEditingPostId(post.id);
    setTopic(post.title);
    setFormat(post.format);
    setVisualTheme(
      (['classic_bem', 'dark_forest', 'warm_sand', 'custom_brand'].includes(post.visualTheme)
        ? post.visualTheme
        : 'classic_bem') as VisualThemeKey
    );
    setChannels(post.channels);
    setCaption(post.caption);
    setHashtags(post.hashtags);
    if (Array.isArray(post.slides) && post.slides.length > 0) {
      setSlides(post.slides);
    }
    if (post.layoutConfig) {
      setLayoutConfig({
        ...createDefaultLayoutConfig(
          account.brandHeaderMode || (tenant.logoUrl ? 'logo' : 'name')
        ),
        ...post.layoutConfig,
        assets: Array.isArray(post.layoutConfig.assets) ? post.layoutConfig.assets : [],
      });
    } else {
      setLayoutConfig(
        createDefaultLayoutConfig(
          account.brandHeaderMode || (tenant.logoUrl ? 'logo' : 'name')
        )
      );
    }
    setLayoutHistory([]);
    setLastLayoutSummary(null);
    setActiveSlideIdx(0);
    setScheduleDate(post.scheduledDateStr);
    setScheduleTime(post.scheduledTimeStr);
    setActiveTab('studio');
    setFeedback({
      type: 'info',
      text: `Rascunho/Post "${post.title}" carregado no Estúdio! Faça os ajustes desejados e clique em Salvar Rascunho, Programar ou Publicar.`,
    });
  }

  // =========================================================================
  // HANDLERS DO CALENDÁRIO & MÉTRICAS
  // =========================================================================
  async function handlePublishExistingNow(postId: string) {
    setBusyPostId(postId);
    setFeedback(null);
    try {
      const res = await triggerImmediatePublishAction(postId);
      if (res.success) {
        setFeedback({ type: 'success', text: 'Publicado com sucesso no Instagram/Facebook!' });
      } else {
        setFeedback({
          type: 'error',
          text: res.error || 'Não foi possível concluir a publicação na Meta.',
        });
      }
      router.refresh();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao publicar.' });
    } finally {
      setBusyPostId(null);
    }
  }

  async function handleConfirmReschedule(postId: string) {
    setBusyPostId(postId);
    setFeedback(null);
    try {
      await rescheduleSocialPostAction({
        postId,
        dateStr: reschedDate,
        timeStr: reschedTime,
      });
      setRescheduleId(null);
      setFeedback({ type: 'success', text: 'Horário de publicação atualizado!' });
      router.refresh();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao reagendar.' });
    } finally {
      setBusyPostId(null);
    }
  }

  async function handleDeletePost(postId: string, title: string) {
    if (!window.confirm(`Deseja realmente excluir "${title}" da fila do sistema?`)) return;
    setBusyPostId(postId);
    try {
      await deleteSocialPostAction(postId);
      if (editingPostId === postId) setEditingPostId(null);
      router.refresh();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao excluir post.' });
    } finally {
      setBusyPostId(null);
    }
  }

  async function handleSyncMetrics() {
    setIsSyncingMetrics(true);
    setFeedback(null);
    try {
      const res = await syncTenantSocialMetricsAction();
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
      } else {
        setFeedback({
          type: 'success',
          text: `Métricas sincronizadas com sucesso (${res.updatedCount} publicações atualizadas).`,
        });
      }
      router.refresh();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao sincronizar métricas.' });
    } finally {
      setIsSyncingMetrics(false);
    }
  }

  // =========================================================================
  // HANDLERS DA CONEXÃO META (ABA 4)
  // =========================================================================
  async function handleDiscoverAccounts() {
    if (!metaTokenInput.trim()) {
      setFeedback({
        type: 'error',
        text: 'Cole o Token de Acesso da Meta para localizar suas Páginas e Instagram.',
      });
      return;
    }
    setIsDiscovering(true);
    setFeedback(null);
    try {
      const res = await discoverMetaAccountsAction(metaTokenInput.trim());
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
      } else {
        setDiscoveredAccounts(res.accounts);
        if (res.accounts.length === 1) {
          const acc = res.accounts[0];
          setFbPageId(acc.fbPageId);
          setFbPageName(acc.fbPageName);
          setIgUserId(acc.igUserId || '');
          setIgUsername(acc.igUsername || '');
          if (acc.igUsername) setBrandHandle(acc.igUsername);
          setMetaTokenInput(acc.pageAccessToken || metaTokenInput.trim());
        }
        setFeedback({
          type: 'success',
          text: `${res.accounts.length} Página(s) localizada(s)! Confirme a seleção e clique em Salvar Conexão.`,
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Erro ao consultar Meta Graph API.',
      });
    } finally {
      setIsDiscovering(false);
    }
  }

  async function handleSaveConnection(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingConnection(true);
    setFeedback(null);
    try {
      await saveSocialAccountConnectionAction({
        fbPageId,
        fbPageName,
        igUserId,
        igUsername,
        accessToken: metaTokenInput.trim() || undefined,
        adAccountId,
        brandPrimaryColor,
        brandAccentColor,
        brandBgColor,
        brandHandle,
        brandHeaderMode,
      });
      setLayoutConfig((prev) => ({ ...prev, headerMode: brandHeaderMode }));
      setMetaTokenInput('');
      setDiscoveredAccounts([]);
      setFeedback({
        type: 'success',
        text: `Configurações e credenciais Meta do consultório "${tenant.name}" salvas com criptografia!`,
      });
      router.refresh();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Erro ao salvar conexão Meta.',
      });
    } finally {
      setIsSavingConnection(false);
    }
  }

  async function handleDisconnect() {
    if (
      !window.confirm(
        `Desconectar a integração de Instagram/Facebook do consultório "${tenant.name}"?`
      )
    ) {
      return;
    }
    setIsSavingConnection(true);
    try {
      await disconnectSocialAccountAction();
      setFeedback({ type: 'info', text: 'Conta Meta desconectada deste consultório.' });
      router.refresh();
    } finally {
      setIsSavingConnection(false);
    }
  }

  // =========================================================================
  // CÁLCULOS DERIVADOS
  // =========================================================================
  const currentSlide = slides[activeSlideIdx] || slides[0];
  const draftPosts = posts.filter((p) => p.status === 'draft');
  const scheduledPosts = posts.filter((p) => p.status === 'scheduled');
  const queueTotalCount = draftPosts.length + scheduledPosts.length;

  const filteredPosts = posts.filter((p) =>
    calendarFilter === 'all' ? true : p.status === calendarFilter
  );
  const publishedPosts = posts.filter((p) => p.status === 'published');

  const totals = publishedPosts.reduce(
    (acc, p) => ({
      reach: acc.reach + (p.reach || 0),
      likes: acc.likes + (p.likesCount || 0),
      comments: acc.comments + (p.commentsCount || 0),
      saves: acc.saves + (p.savesCount || 0),
      shares: acc.shares + (p.sharesCount || 0),
    }),
    { reach: 0, likes: 0, comments: 0, saves: 0, shares: 0 }
  );

  const getEngagementScore = (p: SocialPostItem) =>
    (p.savesCount || 0) * 4 +
    (p.sharesCount || 0) * 3 +
    (p.commentsCount || 0) * 3 +
    (p.likesCount || 0);

  const avgScore =
    publishedPosts.length > 0
      ? publishedPosts.reduce((sum, p) => sum + getEngagementScore(p), 0) /
        publishedPosts.length
      : 0;

  return (
    <div className="space-y-6 pb-12">
      {/* CABEÇALHO DO MÓDULO */}
      <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#EBF3ED] text-[#1F4D36]">
              <Share2 className="w-3.5 h-3.5" />
              Ecossistema Completo • Conteúdo, Interações & Ads
            </span>
            {account.status === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Conectado: {account.igUsername || account.fbPageName}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('connect')}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Instagram/Facebook ainda não conectado — Clique para configurar
              </button>
            )}
          </div>
          <h1 className="text-2xl font-bold text-[#222924]">
            Redes Sociais & Publicações IA — {tenant.name}
          </h1>
          <p className="text-xs text-[#6B726B]">
            Crie carrosséis 1080×1350 personalizados com sua logomarca e imagens, programe postagens no Instagram/Facebook e monitore resultados.
          </p>
        </div>

        {/* NAVEGAÇÃO DE ABAS */}
        <div className="flex flex-wrap gap-1.5 bg-[#F6F4EF] p-1.5 rounded-2xl border border-[#E8E5DF]">
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'studio'
                ? 'bg-[#1F4D36] text-white shadow-sm'
                : 'text-[#525A54] hover:bg-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Criar Conteúdo & Artes
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'calendar'
                ? 'bg-[#1F4D36] text-white shadow-sm'
                : 'text-[#525A54] hover:bg-white'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Rascunhos & Fila ({queueTotalCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inbox')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'inbox'
                ? 'bg-[#1F4D36] text-white shadow-sm'
                : 'text-[#525A54] hover:bg-white'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Interações & IA ({interactions.filter((i) => i.status === 'pending').length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('metrics')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'metrics'
                ? 'bg-[#1F4D36] text-white shadow-sm'
                : 'text-[#525A54] hover:bg-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Monitorar Posts
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ads')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'ads'
                ? 'bg-[#1F4D36] text-white shadow-sm'
                : 'text-[#525A54] hover:bg-white'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            Campanhas & Ads ({adCampaigns.filter((c) => c.status === 'ACTIVE').length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('connect')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'connect'
                ? 'bg-[#1F4D36] text-white shadow-sm'
                : 'text-[#525A54] hover:bg-white'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            Conexão Meta
          </button>
        </div>
      </div>

      {/* BANNER DE FEEDBACK */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs font-medium flex flex-wrap items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <span>{feedback.text}</span>
          <div className="flex items-center gap-3">
            {feedback.showGoToDrafts && (
              <button
                type="button"
                onClick={() => {
                  setCalendarFilter('draft');
                  setActiveTab('calendar');
                  setFeedback(null);
                }}
                className="px-3 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-bold hover:bg-emerald-800"
              >
                Abrir aba Rascunhos & Fila →
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[11px] font-bold underline opacity-75 hover:opacity-100"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          ABA 1: ESTÚDIO DE CONTEÚDO & RENDERIZADOR DE CARROSSÉIS 1080x1350
      ===================================================================== */}
      {activeTab === 'studio' && (
        <div className="space-y-5">
          {/* ATALHO DIRETO PARA RASCUNHOS SALVOS (ITEM 1) */}
          {draftPosts.length > 0 && (
            <div className="bg-white rounded-3xl border border-[#E8E5DF] p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-[#1F4D36]" />
                  <h2 className="text-xs font-bold text-[#222924]">
                    Meus Rascunhos Salvos ({draftPosts.length}) — clique para continuar editando
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCalendarFilter('draft');
                    setActiveTab('calendar');
                  }}
                  className="text-[11px] font-bold text-[#1F4D36] hover:underline"
                >
                  Ver todos na fila →
                </button>
              </div>

              <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                {draftPosts.map((d) => {
                  const isEditingThis = editingPostId === d.id;
                  return (
                    <div
                      key={d.id}
                      className={`flex items-center gap-2.5 p-2 pr-3 rounded-2xl border shrink-0 max-w-xs transition ${
                        isEditingThis
                          ? 'border-[#1F4D36] bg-[#EBF3ED]/60'
                          : 'border-[#E8E5DF] bg-[#FBF9F5] hover:border-[#1F4D36]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => loadPostIntoStudio(d)}
                        className="flex items-center gap-2.5 text-left min-w-0"
                      >
                        <div className="w-10 aspect-[4/5] rounded-lg overflow-hidden bg-[#EAE6DD] border border-[#E8E5DF] shrink-0 flex items-center justify-center">
                          {d.mediaUrls[0] ? (
                            <img
                              src={d.mediaUrls[0]}
                              alt={d.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5 text-[#6B726B]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#222924] truncate max-w-[180px]">
                            {d.title}
                          </p>
                          <p className="text-[10px] text-[#6B726B]">
                            {isEditingThis
                              ? 'Aberto no estúdio agora'
                              : `Salvo ${d.updatedDisplay || ''} • Abrir`}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePost(d.id, d.title)}
                        className="p-1 text-gray-400 hover:text-red-600"
                        title="Excluir rascunho"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* COLUNA ESQUERDA: BRIEFING IA + IMAGENS DO LAYOUT + SLIDES + DISPARO */}
            <div className="xl:col-span-7 space-y-5">
              {/* BLOCO 1: SELETOR DE MODO (GERAR COM IA vs IMAGEM PRONTA PARA O POST) */}
              <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#222924] flex items-center gap-2">
                      <Wand2 className="w-4 h-4 text-[#1F4D36]" />
                      {editingPostId
                        ? 'Editando Rascunho / Publicação'
                        : layoutConfig.imageUsageMode === 'ready_post'
                        ? '1. Enviar Imagem(ns) Pronta(s) para o Post'
                        : '1. Pauta, Identidade e Geração com IA B.E.M.'}
                    </h2>
                    <p className="text-xs text-[#6B726B]">
                      Escolha abaixo se deseja que a IA monte o card ou se você vai subir a arte já pronta externamente.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {editingPostId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPostId(null);
                          setTopic('');
                        }}
                        className="px-3 py-1.5 rounded-xl border border-[#D5D0C7] text-xs font-semibold text-[#525A54] hover:bg-[#F6F4EF]"
                      >
                        + Novo Post Limpo
                      </button>
                    )}
                    {layoutConfig.imageUsageMode !== 'ready_post' && (
                      <button
                        type="button"
                        onClick={handleSuggestWeek}
                        disabled={isSuggestingWeek}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EBF3ED] text-[#1F4D36] text-xs font-bold hover:bg-[#dcebe0] transition disabled:opacity-60"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {isSuggestingWeek
                          ? 'Pensando pautas...'
                          : 'Sugerir Grade da Semana (4 Ideias)'}
                      </button>
                    )}
                  </div>
                </div>

                {/* CHAVE DUPLA: IMAGEM PARA O AGENTE UTILIZAR vs IMAGEM PRONTA PARA O POST */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-1.5 rounded-2xl bg-[#F6F4EF] border border-[#E8E5DF]">
                  <button
                    type="button"
                    onClick={() => handleSwitchImageUsageMode('agent_layout')}
                    className={`p-3 rounded-xl text-left transition flex items-start gap-2.5 ${
                      layoutConfig.imageUsageMode !== 'ready_post'
                        ? 'bg-white border border-[#1F4D36] shadow-xs'
                        : 'hover:bg-white/60 border border-transparent'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 text-[#1F4D36] shrink-0 mt-0.5" />
                    <div>
                      <span className="block text-xs font-bold text-[#222924]">
                        Criar Layout com IA / Imagem para o Agente
                      </span>
                      <span className="block text-[11px] text-[#6B726B]">
                        A IA gera os slides ou usa sua imagem como fundo/detalhe
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSwitchImageUsageMode('ready_post')}
                    className={`p-3 rounded-xl text-left transition flex items-start gap-2.5 ${
                      layoutConfig.imageUsageMode === 'ready_post'
                        ? 'bg-white border border-[#1F4D36] shadow-xs'
                        : 'hover:bg-white/60 border border-transparent'
                    }`}
                  >
                    <ImageIcon className="w-4 h-4 text-[#1F4D36] shrink-0 mt-0.5" />
                    <div>
                      <span className="block text-xs font-bold text-[#222924]">
                        Imagem Pronta para o Post (Arte Externa)
                      </span>
                      <span className="block text-[11px] text-[#6B726B]">
                        Envia sua arte 100% limpa (sem adicionar assinatura ou textos)
                      </span>
                    </div>
                  </button>
                </div>

                {/* =========================================================
                    MODO B: IMAGEM PRONTA PARA O POST (ESCONDE CAMPOS DA IA)
                ========================================================= */}
                {layoutConfig.imageUsageMode === 'ready_post' ? (
                  <div className="space-y-4 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-[#222924] mb-1">
                        Título Interno para Identificar na Fila/Rascunhos (Opcional)
                      </label>
                      <input
                        type="text"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                        placeholder="Ex: Post Fim de Ano - O que você agradece em 2026"
                        className="w-full px-3.5 py-2 rounded-xl border border-[#D8D3C8] text-xs focus:outline-none focus:border-[#1F4D36]"
                      />
                    </div>

                    <div className="p-5 rounded-2xl bg-[#FBF9F5] border-2 border-dashed border-[#C5D8CB] text-center space-y-3">
                      <ImageIcon className="w-8 h-8 text-[#1F4D36] mx-auto" />
                      <div className="space-y-1">
                        <p className="text-xs font-bold text-[#222924]">
                          Envie sua Arte Pronta (1 imagem única ou até 10 imagens para Carrossel)
                        </p>
                        <p className="text-[11px] text-[#6B726B]">
                          Nenhuma informação, filtro, borda ou assinatura será adicionada sobre a sua imagem. Somente suas imagens, a legenda e as hashtags serão enviadas à Meta.
                        </p>
                      </div>

                      <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] cursor-pointer shadow-sm transition">
                        <Upload className="w-4 h-4" />
                        {slides.length > 0
                          ? '+ Adicionar Mais Imagens ao Carrossel'
                          : 'Selecionar Imagem(ns) Pronta(s)'}
                        <input
                          type="file"
                          multiple
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleUploadReadyPostImages}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {slides.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-[#222924]">
                          Imagens prontas carregadas ({slides.length}{' '}
                          {slides.length === 1 ? 'Card Único' : 'Slides de Carrossel'}):
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {slides.map((s, idx) => (
                            <div
                              key={idx}
                              onClick={() => setActiveSlideIdx(idx)}
                              className={`p-2 rounded-xl border bg-white cursor-pointer space-y-2 transition ${
                                activeSlideIdx === idx
                                  ? 'border-[#1F4D36] ring-2 ring-[#1F4D36]/15'
                                  : 'border-[#E8E5DF]'
                              }`}
                            >
                              <div className="aspect-[4/5] rounded-lg overflow-hidden bg-[#F6F4EF]">
                                {s.customImageDataUrl && (
                                  <img
                                    src={s.customImageDataUrl}
                                    alt={`Imagem ${idx + 1}`}
                                    className="w-full h-full object-contain"
                                  />
                                )}
                              </div>
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="font-bold text-[#222924]">
                                  Imagem {idx + 1}
                                </span>
                                <div className="flex items-center gap-1">
                                  {slides.length > 1 && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={(ev) => {
                                          ev.stopPropagation();
                                          handleMoveReadySlide(idx, -1);
                                        }}
                                        className="px-1 py-0.5 rounded bg-[#F6F4EF] disabled:opacity-30"
                                        title="Mover para trás"
                                      >
                                        ←
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === slides.length - 1}
                                        onClick={(ev) => {
                                          ev.stopPropagation();
                                          handleMoveReadySlide(idx, 1);
                                        }}
                                        className="px-1 py-0.5 rounded bg-[#F6F4EF] disabled:opacity-30"
                                        title="Mover para frente"
                                      >
                                        →
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      handleRemoveReadySlide(idx);
                                    }}
                                    className="p-0.5 text-red-600 hover:bg-red-50 rounded"
                                    title="Remover imagem"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {/* SUGESTÕES DA SEMANA */}
                    {weeklyIdeas.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 p-3.5 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF]">
                    {weeklyIdeas.map((idea, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setTopic(idea.title);
                          setFormat(idea.format);
                        }}
                        className="text-left p-3 rounded-xl bg-white border border-[#E8E5DF] hover:border-[#1F4D36] transition space-y-1 group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#EBF3ED] text-[#1F4D36]">
                            {idea.format === 'carousel'
                              ? 'Carrossel'
                              : idea.format === 'single_image'
                              ? 'Card Único'
                              : 'Roteiro Reels'}
                          </span>
                          <span className="text-[11px] font-bold text-[#1F4D36] opacity-0 group-hover:opacity-100 transition">
                            Usar pauta →
                          </span>
                        </div>
                        <p className="text-xs font-bold text-[#222924] line-clamp-2">
                          {idea.title}
                        </p>
                        <p className="text-[11px] text-[#6B726B] line-clamp-2">{idea.rationale}</p>
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#222924] mb-1">
                      Tema, dor do paciente ou emoção que deseja abordar
                    </label>
                    <input
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="Ex: Como o medo de rejeição trava relacionamentos e gera tensão no peito"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D3C8] text-sm focus:outline-none focus:border-[#1F4D36]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                        Formato da Publicação
                      </label>
                      <select
                        value={format}
                        onChange={(e) =>
                          setFormat(e.target.value as 'carousel' | 'single_image' | 'reels_script')
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-medium bg-white"
                      >
                        <option value="carousel">Carrossel Educativo (5 Slides)</option>
                        <option value="single_image">Card Único de Impacto</option>
                        <option value="reels_script">Roteiro de Reels (4 Cenas)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                        Tom da Conversa
                      </label>
                      <select
                        value={toneId}
                        onChange={(e) => setToneId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-medium bg-white"
                      >
                        {tonePresets.length === 0 && (
                          <option value="">Padrão Acolhedor B.E.M.</option>
                        )}
                        {tonePresets.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                        Paleta Visual dos Cards
                      </label>
                      <select
                        value={visualTheme}
                        onChange={(e) => setVisualTheme(e.target.value as VisualThemeKey)}
                        className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-medium bg-white"
                      >
                        <option value="classic_bem">Clássico B.E.M. (Creme & Sálvia)</option>
                        <option value="dark_forest">Floresta Profunda (Escuro)</option>
                        <option value="warm_sand">Areia Minimalista</option>
                        <option value="custom_brand">Cores Personalizadas do Consultório</option>
                      </select>
                    </div>

                    {/* SELETOR NOME VS LOGOMARCA DE CONFIGURAÇÕES (ITEM 4) */}
                    <div>
                      <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                        Marca no Topo do Layout
                      </label>
                      <select
                        value={layoutConfig.headerMode}
                        onChange={(e) =>
                          setLayoutConfig((prev) => ({
                            ...prev,
                            headerMode: e.target.value as 'name' | 'logo' | 'both' | 'none',
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold bg-white"
                      >
                        <option value="name">Usar Meu Nome ({tenant.name})</option>
                        <option value="logo">Usar Logomarca (de Configurações)</option>
                        <option value="both">Usar Logomarca + Nome</option>
                        <option value="none">Sem Cabeçalho no Topo</option>
                      </select>
                    </div>
                  </div>

                  {(layoutConfig.headerMode === 'logo' || layoutConfig.headerMode === 'both') &&
                    !tenant.logoUrl && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center justify-between gap-2">
                        <span>
                          Você ainda não enviou uma logomarca em <strong>Configurações</strong>. Enquanto isso, exibiremos seu nome.
                        </span>
                        <Link
                          href="/configuracoes"
                          className="font-bold underline shrink-0 text-[#1F4D36]"
                        >
                          Enviar Logomarca →
                        </Link>
                      </div>
                    )}

                  {/* IMAGENS GUIADAS PARA COMPOR O LAYOUT (ITEM 3) */}
                  <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#222924] flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-[#1F4D36]" />
                          Imagens para o Agente Usar no Layout (Opcional)
                        </p>
                        <p className="text-[11px] text-[#6B726B]">
                          Envie 1 ou mais imagens e descreva como cada uma deve entrar (ex: fundo, elemento decorativo, destaque na capa).
                        </p>
                      </div>

                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#D8D3C8] text-xs font-bold text-[#1F4D36] hover:bg-[#EBF3ED] cursor-pointer transition">
                        <Upload className="w-3.5 h-3.5" />
                        + Enviar Imagem
                        <input
                          type="file"
                          multiple
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleAddLayoutAssets}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {layoutConfig.assets.length > 0 && (
                      <div className="space-y-2.5 pt-1">
                        {layoutConfig.assets.map((asset) => (
                          <div
                            key={asset.id}
                            className="flex flex-col sm:flex-row sm:items-center gap-3 p-2.5 rounded-xl bg-white border border-[#E8E5DF]"
                          >
                            <div className="flex items-center gap-2.5 shrink-0">
                              <img
                                src={asset.dataUrl}
                                alt={asset.label}
                                className="w-12 h-12 rounded-lg object-cover border border-[#E8E5DF] bg-[#F6F4EF]"
                              />
                              <div>
                                <span className="text-xs font-bold text-[#1F4D36] block">
                                  {asset.label}
                                </span>
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EBF3ED] text-[#1F4D36]">
                                  {asset.role === 'background'
                                    ? 'Fundo'
                                    : asset.role === 'decorative'
                                    ? 'Detalhe'
                                    : asset.role === 'watermark'
                                    ? "Marca d'água"
                                    : 'Destaque'}
                                </span>
                              </div>
                            </div>

                            <input
                              type="text"
                              value={asset.instruction}
                              onChange={(e) =>
                                handleUpdateAssetInstruction(asset.id, e.target.value)
                              }
                              placeholder={`Ex: ${asset.label} - Usar como fundo / Usar como detalhe no canto inferior direito`}
                              className="flex-1 px-3 py-2 rounded-lg border border-[#D8D3C8] text-xs"
                            />

                            <button
                              type="button"
                              onClick={() => handleRemoveAsset(asset.id)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg self-end sm:self-center"
                              title="Remover imagem"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              handleRunLayoutAi(
                                'Organize as imagens enviadas no layout seguindo exatamente a descrição de cada imagem e garanta leitura perfeita do texto.'
                              )
                            }
                            disabled={isRefiningLayout}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EBF3ED] text-[#1F4D36] text-xs font-bold hover:bg-[#dcebe0] disabled:opacity-50"
                          >
                            <Wand2 className="w-3.5 h-3.5" />
                            {isRefiningLayout
                              ? 'Organizando imagens...'
                              : 'Aplicar Instruções das Imagens com IA'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateWithAi}
                    disabled={isGeneratingAi}
                    className="w-full py-3 rounded-2xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] transition flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    {isGeneratingAi
                      ? 'Consultando Base B.E.M. e desenhando slides...'
                      : 'Gerar Conteúdo Completo & Artes com IA'}
                  </button>

                  {sourcesUsed.length > 0 && (
                    <p className="text-[11px] text-[#6B726B]">
                      Fontes B.E.M. utilizadas:{' '}
                      <strong className="text-[#1F4D36]">{sourcesUsed.join(', ')}</strong>
                    </p>
                  )}
                </div>
                  </>
                )}
              </div>

              {/* BLOCO 2: EDIÇÃO FINA DO SLIDE SELECIONADO (OCULTO QUANDO FOR IMAGEM PRONTA) */}
              {currentSlide && layoutConfig.imageUsageMode !== 'ready_post' && (
                <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#222924] flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#1F4D36]" />
                      2. Editar Texto do Slide {activeSlideIdx + 1} de {slides.length}
                    </h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleAddSlide}
                        disabled={slides.length >= 10}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#F6F4EF] text-[#222924] text-xs font-semibold hover:bg-[#EAE6DD] disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar Slide
                      </button>
                      {slides.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSlide(activeSlideIdx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remover Slide
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                        Selo Superior (Badge)
                      </label>
                      <input
                        type="text"
                        value={currentSlide.badge}
                        onChange={(e) => updateCurrentSlide({ badge: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                        Título Principal do Card
                      </label>
                      <input
                        type="text"
                        value={currentSlide.headline}
                        onChange={(e) => updateCurrentSlide({ headline: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                      Texto Complementar do Card
                    </label>
                    <textarea
                      rows={3}
                      value={currentSlide.body}
                      onChange={(e) => updateCurrentSlide({ body: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#F0EDE6]">
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D8D3C8] text-xs font-semibold text-[#222924] hover:bg-[#F6F4EF] cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#1F4D36]" />
                        Substituir este Slide Inteiro por Arte Pronta
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleCustomImageUpload}
                          className="hidden"
                        />
                      </label>
                      {currentSlide.customImageDataUrl && (
                        <button
                          type="button"
                          onClick={() => updateCurrentSlide({ customImageDataUrl: undefined })}
                          className="text-xs font-semibold text-amber-700 underline"
                        >
                          Voltar para arte gerada
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleDownloadCurrentSlide}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EBF3ED] text-[#1F4D36] text-xs font-bold hover:bg-[#dcebe0]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Baixar JPG 1080×1350
                    </button>
                  </div>
                </div>
              )}

              {/* BLOCO 3: LEGENDA, HASHTAGS, CANAIS & DISPARO */}
              <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#222924]">
                    {layoutConfig.imageUsageMode === 'ready_post'
                      ? '2. Legenda, Hashtags & Programação Automática'
                      : '3. Legenda, Hashtags & Programação Automática'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`${caption}\n\n${hashtags}`.trim());
                      setCopiedCaption(true);
                      setTimeout(() => setCopiedCaption(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#1F4D36] hover:underline"
                  >
                    {copiedCaption ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copiar Legenda
                      </>
                    )}
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                    Legenda do Post (Instagram & Facebook)
                  </label>
                  <textarea
                    rows={6}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D3C8] text-xs leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                    Hashtags Estratégicas
                  </label>
                  <input
                    type="text"
                    value={hashtags}
                    onChange={(e) => setHashtags(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-[#D8D3C8] text-xs text-[#1F4D36] font-medium"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#F0EDE6]">
                  <div>
                    <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                      Onde Publicar
                    </label>
                    <select
                      value={channels}
                      onChange={(e) =>
                        setChannels(e.target.value as 'ig_fb' | 'ig_only' | 'fb_only')
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold bg-white"
                    >
                      <option value="ig_fb">Instagram + Página Facebook</option>
                      <option value="ig_only">Somente Instagram</option>
                      <option value="fb_only">Somente Página Facebook</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                      Data Programada
                    </label>
                    <input
                      type="date"
                      value={scheduleDate}
                      onChange={(e) => setScheduleDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                      Horário (Brasília)
                    </label>
                    <input
                      type="time"
                      value={scheduleTime}
                      onChange={(e) => setScheduleTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs bg-white"
                    />
                  </div>
                </div>

                {channels !== 'fb_only' && (
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E6E1D6] bg-[#FBF9F5] cursor-pointer hover:border-[#1F4D36]/40 transition">
                    <input
                      type="checkbox"
                      checked={layoutConfig.publishToInstagramStories !== false}
                      onChange={(e) =>
                        setLayoutConfig((prev) => ({
                          ...prev,
                          publishToInstagramStories: e.target.checked,
                        }))
                      }
                      className="mt-0.5 w-4 h-4 rounded text-[#1F4D36] focus:ring-[#1F4D36]"
                    />
                    <div className="text-xs">
                      <span className="font-bold text-[#222924] block">
                        Publicar também o 1º slide nos Stories do Instagram
                      </span>
                      <span className="text-[11px] text-[#6B726B]">
                        Envia automaticamente a primeira imagem para os Stories logo após publicar no Feed (vale para publicação imediata e programada).
                      </span>
                    </div>
                  </label>
                )}

                {format === 'reels_script' && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                    <Film className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Você selecionou <strong>Roteiro de Reels</strong>: os 4 cards ao lado servem como teleprompter visual para gravar, ou também podem ser publicados como Carrossel!
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={isSavingPost}
                    onClick={() => handleSaveOrPublish('draft')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#D8D3C8] bg-white text-[#222924] text-xs font-bold hover:bg-[#F6F4EF] transition disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Salvar Rascunho
                  </button>

                  <button
                    type="button"
                    disabled={isSavingPost}
                    onClick={() => handleSaveOrPublish('schedule')}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] transition shadow-sm disabled:opacity-60"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Programar Publicação
                  </button>

                  <button
                    type="button"
                    disabled={isSavingPost}
                    onClick={() => handleSaveOrPublish('publish_now')}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition shadow-sm disabled:opacity-60 ml-auto"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Publicar Agora no IG/FB
                  </button>
                </div>
              </div>
            </div>

            {/* COLUNA DIREITA: SIMULADOR AO VIVO + PROMPT DE AJUSTE DE LAYOUT (ITEM 2) */}
            <div className="xl:col-span-5 xl:sticky xl:top-6 space-y-4">
              <div className="bg-white rounded-3xl border border-[#E8E5DF] p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    {tenant.logoUrl && layoutConfig.headerMode !== 'name' ? (
                      <img
                        src={tenant.logoUrl}
                        alt={tenant.name}
                        className="w-8 h-8 rounded-full object-contain border border-[#E8E5DF] bg-white p-0.5"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-[#1F4D36] text-white flex items-center justify-center text-xs font-bold">
                        {(tenant.name || 'B')[0].toUpperCase()}
                      </div>
                    )}
                    <div>
                      <p className="text-xs font-bold text-[#222924]">
                        {brandHandle || account.igUsername || `@${tenant.slug}`}
                      </p>
                      <p className="text-[10px] text-[#6B726B]">
                        Preview Real 1080 × 1350 px • Feed Instagram & Facebook
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#F6F4EF] text-[#525A54]">
                    Slide {activeSlideIdx + 1}/{slides.length}
                  </span>
                </div>

                {/* IMAGEM RENDERIZADA DO CANVAS OU ARTE PRONTA INTACTA */}
                <div className="relative aspect-[4/5] w-full rounded-2xl overflow-hidden bg-[#F6F4EF] border border-[#E8E5DF] shadow-inner">
                  {renderedDataUrls[activeSlideIdx] ? (
                    <img
                      src={renderedDataUrls[activeSlideIdx]}
                      alt={`Preview Slide ${activeSlideIdx + 1}`}
                      className={`w-full h-full ${
                        layoutConfig.imageUsageMode === 'ready_post'
                          ? 'object-contain bg-black/5'
                          : 'object-cover'
                      }`}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-[#6B726B] px-6 text-center">
                      {layoutConfig.imageUsageMode === 'ready_post'
                        ? 'Selecione sua(s) imagem(ns) pronta(s) ao lado para visualizar aqui sem sobreposições.'
                        : 'Renderizando card...'}
                    </div>
                  )}

                  {slides.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                        disabled={activeSlideIdx === 0}
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 disabled:opacity-25 transition"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveSlideIdx((i) => Math.min(slides.length - 1, i + 1))
                        }
                        disabled={activeSlideIdx === slides.length - 1}
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 disabled:opacity-25 transition"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </div>

                {/* MINIATURAS NAVEGÁVEIS DOS SLIDES */}
                {slides.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {slides.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveSlideIdx(idx)}
                        className={`relative w-14 aspect-[4/5] rounded-lg overflow-hidden border-2 shrink-0 transition ${
                          idx === activeSlideIdx
                            ? 'border-[#1F4D36] ring-2 ring-[#1F4D36]/20'
                            : 'border-transparent opacity-70 hover:opacity-100'
                        }`}
                      >
                        {renderedDataUrls[idx] ? (
                          <img
                            src={renderedDataUrls[idx]}
                            alt={`Miniatura ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-[10px] font-bold">{idx + 1}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                {/* ASSISTENTE DE AJUSTE DE LAYOUT POR PROMPT (APENAS NO MODO LAYOUT IA) */}
                {layoutConfig.imageUsageMode !== 'ready_post' && (
                <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#DCE5DE] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#1F4D36] flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5" />
                      Pedir Ajuste no Layout para a IA
                    </label>
                    <div className="flex items-center gap-1.5">
                      {layoutHistory.length > 0 && (
                        <button
                          type="button"
                          onClick={handleUndoLayout}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold text-[#525A54] bg-white border border-[#D8D3C8] hover:bg-[#F6F4EF]"
                          title="Desfazer último ajuste"
                        >
                          <Undo2 className="w-3 h-3" /> Desfazer
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleResetLayout}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold text-[#525A54] bg-white border border-[#D8D3C8] hover:bg-[#F6F4EF]"
                        title="Restaurar proporções originais"
                      >
                        <RotateCcw className="w-3 h-3" /> Padrão
                      </button>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={layoutPrompt}
                      onChange={(e) => setLayoutPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleRunLayoutAi();
                        }
                      }}
                      placeholder="Ex: Aumentar a logomarca, diminuir a fonte do título, centralizar..."
                      className="flex-1 px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs bg-white focus:outline-none focus:border-[#1F4D36]"
                    />
                    <button
                      type="button"
                      disabled={isRefiningLayout}
                      onClick={() => handleRunLayoutAi()}
                      className="px-3.5 py-2 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] shrink-0 disabled:opacity-60"
                    >
                      {isRefiningLayout ? 'Ajustando...' : 'Ajustar'}
                    </button>
                  </div>

                  {/* SUGESTÕES RÁPIDAS EM 1 CLIQUE */}
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {[
                      'Aumentar a logomarca em 40%',
                      'Diminuir a fonte do título',
                      'Centralizar logo e textos',
                      'Alinhar tudo à esquerda',
                      'Usar fonte moderna sem serifa no título',
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={isRefiningLayout}
                        onClick={() => handleRunLayoutAi(chip)}
                        className="px-2 py-1 rounded-lg bg-white border border-[#E8E5DF] text-[10px] font-semibold text-[#525A54] hover:border-[#1F4D36] hover:text-[#1F4D36] transition"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  {lastLayoutSummary && (
                    <p className="text-[11px] text-[#1F4D36] font-medium bg-[#EBF3ED]/70 px-2.5 py-1.5 rounded-lg">
                      ✓ {lastLayoutSummary}
                    </p>
                  )}
                </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          ABA 2: RASCUNHOS, AGENDADOS & PUBLICADOS
      ===================================================================== */}
      {activeTab === 'calendar' && (
        <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#222924]">
                Meus Rascunhos, Agendamentos & Histórico de Publicações
              </h2>
              <p className="text-xs text-[#6B726B]">
                Clique em <strong>Editar no Estúdio</strong> em qualquer rascunho ou agendamento para retomar a criação exatamente de onde parou.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', `Todos (${posts.length})`],
                  ['draft', `Rascunhos (${draftPosts.length})`],
                  ['scheduled', `Programados (${scheduledPosts.length})`],
                  ['published', `Publicados (${publishedPosts.length})`],
                  ['failed', `Com Atenção (${posts.filter((p) => p.status === 'failed').length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCalendarFilter(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    calendarFilter === key
                      ? 'bg-[#1F4D36] text-white'
                      : 'bg-[#F6F4EF] text-[#525A54] hover:bg-[#EAE6DD]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredPosts.length === 0 ? (
            <div className="text-center py-12 bg-[#FBF9F5] rounded-2xl border border-dashed border-[#D8D3C8] space-y-3">
              <ImageIcon className="w-8 h-8 text-[#6B726B] mx-auto" />
              <p className="text-sm font-bold text-[#222924]">
                Nenhuma publicação encontrada neste filtro
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('studio')}
                className="px-4 py-2 rounded-xl bg-[#1F4D36] text-white text-xs font-bold"
              >
                Voltar para o Estúdio de Criação
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPosts.map((post) => (
                <div
                  key={post.id}
                  className="p-4 rounded-2xl border border-[#E8E5DF] hover:border-[#C5D8CB] transition flex flex-col md:flex-row md:items-center gap-4 bg-[#FBF9F5]/50"
                >
                  {/* MINIATURA DA CAPA */}
                  <div className="w-20 aspect-[4/5] rounded-xl overflow-hidden bg-[#EAE6DD] border border-[#E8E5DF] shrink-0 flex items-center justify-center">
                    {post.mediaUrls[0] ? (
                      <img
                        src={post.mediaUrls[0]}
                        alt={post.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-[#6B726B]" />
                    )}
                  </div>

                  {/* DADOS DO POST */}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          post.status === 'published'
                            ? 'bg-emerald-100 text-emerald-800'
                            : post.status === 'scheduled'
                            ? 'bg-sky-100 text-sky-800'
                            : post.status === 'failed'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {post.status === 'published'
                          ? `Publicado em ${post.publishedDisplay || ''}`
                          : post.status === 'scheduled'
                          ? `Programado: ${post.scheduledDisplay || ''}`
                          : post.status === 'failed'
                          ? 'Falha no envio'
                          : `Rascunho • Salvo ${post.updatedDisplay || ''}`}
                      </span>

                      <span className="text-[11px] font-semibold text-[#525A54] inline-flex items-center gap-1.5">
                        {post.channels !== 'fb_only' && (
                          <span className="px-1.5 py-0.5 rounded bg-pink-50 text-pink-700 text-[10px] font-bold">
                            IG
                          </span>
                        )}
                        {post.channels !== 'ig_only' && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                            FB
                          </span>
                        )}
                        <span>• {post.slides.length} slide(s)</span>
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-[#222924] truncate">{post.title}</h3>
                    <p className="text-xs text-[#6B726B] line-clamp-2">{post.caption}</p>

                    {post.errorMsg && (
                      <p className="text-[11px] text-red-700 bg-red-50 px-2.5 py-1 rounded-lg border border-red-200">
                        Detalhe do erro: {post.errorMsg}
                      </p>
                    )}

                    {/* REAGENDAMENTO INLINE */}
                    {rescheduleId === post.id && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <input
                          type="date"
                          value={reschedDate}
                          onChange={(e) => setReschedDate(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-[#D8D3C8] text-xs bg-white"
                        />
                        <input
                          type="time"
                          value={reschedTime}
                          onChange={(e) => setReschedTime(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-[#D8D3C8] text-xs bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleConfirmReschedule(post.id)}
                          disabled={busyPostId === post.id}
                          className="px-3 py-1.5 rounded-lg bg-[#1F4D36] text-white text-xs font-bold"
                        >
                          Confirmar Horário
                        </button>
                        <button
                          type="button"
                          onClick={() => setRescheduleId(null)}
                          className="px-2.5 py-1.5 rounded-lg text-xs text-[#6B726B]"
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </div>

                  {/* AÇÕES DO ITEM */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {post.igPermalink && (
                      <a
                        href={post.igPermalink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-pink-50 text-pink-700 text-xs font-bold hover:bg-pink-100"
                      >
                        Ver no IG <ExternalLink className="w-3 h-3" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => loadPostIntoStudio(post)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#D8D3C8] bg-white text-[#222924] text-xs font-bold hover:bg-[#F6F4EF]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar no Estúdio
                    </button>

                    {post.status !== 'published' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRescheduleId(post.id);
                            setReschedDate(post.scheduledDateStr);
                            setReschedTime(post.scheduledTimeStr);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#D8D3C8] bg-white text-[#222924] text-xs font-semibold hover:bg-[#F6F4EF]"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          Programar
                        </button>

                        <button
                          type="button"
                          disabled={busyPostId === post.id}
                          onClick={() => handlePublishExistingNow(post.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {busyPostId === post.id ? 'Enviando...' : 'Publicar Agora'}
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={busyPostId === post.id}
                      onClick={() => handleDeletePost(post.id, post.title)}
                      className="p-2 rounded-xl text-red-600 hover:bg-red-50 transition"
                      title="Excluir publicação"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          ABA 3: MONITORAMENTO ORGÂNICO & POSTS CAMPEÕES
      ===================================================================== */}
      {activeTab === 'metrics' && (
        <div className="space-y-5">
          <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#222924]">
                  Desempenho das Publicações & Descoberta de Posts Campeões
                </h2>
                <p className="text-xs text-[#6B726B]">
                  {account.lastSyncAt
                    ? `Última sincronização com a API do Instagram: ${account.lastSyncAt}`
                    : 'Sincronize para atualizar Alcance, Salvamentos, Comentários e Curtidas das postagens.'}
                </p>
              </div>

              <button
                type="button"
                onClick={handleSyncMetrics}
                disabled={isSyncingMetrics}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingMetrics ? 'animate-spin' : ''}`} />
                {isSyncingMetrics ? 'Consultando Meta API...' : 'Sincronizar Métricas Agora'}
              </button>
            </div>

            {/* CARDS DE RESUMO */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B726B]">
                  <Eye className="w-4 h-4 text-[#1F4D36]" /> Alcance Total
                </div>
                <p className="text-2xl font-bold text-[#222924] mt-1">
                  {totals.reach.toLocaleString('pt-BR')}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B726B]">
                  <Bookmark className="w-4 h-4 text-emerald-700" /> Salvamentos
                </div>
                <p className="text-2xl font-bold text-[#222924] mt-1">
                  {totals.saves.toLocaleString('pt-BR')}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B726B]">
                  <MessageCircle className="w-4 h-4 text-sky-700" /> Comentários
                </div>
                <p className="text-2xl font-bold text-[#222924] mt-1">
                  {totals.comments.toLocaleString('pt-BR')}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B726B]">
                  <Heart className="w-4 h-4 text-rose-600" /> Curtidas
                </div>
                <p className="text-2xl font-bold text-[#222924] mt-1">
                  {totals.likes.toLocaleString('pt-BR')}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B726B]">
                  <Share2 className="w-4 h-4 text-indigo-600" /> Compartilhamentos
                </div>
                <p className="text-2xl font-bold text-[#222924] mt-1">
                  {totals.shares.toLocaleString('pt-BR')}
                </p>
              </div>
            </div>

            {/* RANKING DOS POSTS PUBLICADOS */}
            {publishedPosts.length === 0 ? (
              <div className="text-center py-10 text-xs text-[#6B726B]">
                Assim que suas primeiras publicações forem ao ar pelo sistema, o ranking de desempenho aparecerá aqui.
              </div>
            ) : (
              <div className="space-y-3">
                {[...publishedPosts]
                  .sort((a, b) => getEngagementScore(b) - getEngagementScore(a))
                  .map((post) => {
                    const score = getEngagementScore(post);
                    const isChampion = score >= 8 && score >= avgScore * 1.15;
                    return (
                      <div
                        key={post.id}
                        className={`p-4 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                          isChampion
                            ? 'bg-amber-50/50 border-amber-300'
                            : 'bg-white border-[#E8E5DF]'
                        }`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          {post.mediaUrls[0] && (
                            <img
                              src={post.mediaUrls[0]}
                              alt={post.title}
                              className="w-14 aspect-[4/5] rounded-lg object-cover border border-[#E8E5DF] shrink-0"
                            />
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {isChampion && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-950">
                                  <Flame className="w-3 h-3" /> Post Campeão • Ideal para Impulsionar
                                </span>
                              )}
                              <span className="text-[11px] text-[#6B726B]">
                                Publicado em {post.publishedDisplay}
                              </span>
                            </div>
                            <h4 className="text-sm font-bold text-[#222924] truncate">
                              {post.title}
                            </h4>
                            <div className="flex flex-wrap items-center gap-3">
                              {post.igPermalink && (
                                <a
                                  href={post.igPermalink}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1F4D36] hover:underline"
                                >
                                  Abrir no Instagram <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setPreselectedBoostPostId(post.id);
                                  setActiveTab('ads');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1F4D36] text-white text-[11px] font-bold hover:bg-[#173B29]"
                              >
                                <Megaphone className="w-3 h-3" />
                                Impulsionar para WhatsApp
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-5 gap-3 text-center shrink-0 bg-[#FBF9F5] px-4 py-2.5 rounded-xl border border-[#E8E5DF]">
                          <div>
                            <p className="text-[10px] text-[#6B726B]">Alcance</p>
                            <p className="text-xs font-bold text-[#222924]">{post.reach}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[#6B726B]">Salvos</p>
                            <p className="text-xs font-bold text-emerald-700">{post.savesCount}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[#6B726B]">Coment.</p>
                            <p className="text-xs font-bold text-sky-700">{post.commentsCount}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[#6B726B]">Curtidas</p>
                            <p className="text-xs font-bold text-[#222924]">{post.likesCount}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[#6B726B]">Envios</p>
                            <p className="text-xs font-bold text-[#222924]">{post.sharesCount}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          ABA INTERAÇÕES & RESPOSTAS IA (FASE 2)
      ===================================================================== */}
      {activeTab === 'inbox' && (
        <SocialInboxTab
          tenantName={tenant.name}
          isConnected={account.status === 'connected'}
          tonePresets={tonePresets}
          settings={interactionSettings}
          interactions={interactions}
          onGoToConnect={() => setActiveTab('connect')}
        />
      )}

      {/* =====================================================================
          ABA CAMPANHAS PAGAS & COPILOTO META ADS (FASE 3)
      ===================================================================== */}
      {activeTab === 'ads' && (
        <SocialAdsTab
          tenantName={tenant.name}
          adAccountId={account.adAccountId}
          isConnected={account.status === 'connected'}
          tonePresets={tonePresets}
          publishedPosts={publishedPosts}
          campaigns={adCampaigns}
          funnelSummary={adsFunnelSummary}
          preselectedBoostPostId={preselectedBoostPostId}
          onClearPreselectedPost={() => setPreselectedBoostPostId(null)}
          onGoToConnect={() => setActiveTab('connect')}
        />
      )}

      {/* =====================================================================
          ABA 4: CONEXÃO META INDEPENDENTE POR CONSULTÓRIO
      ===================================================================== */}
      {activeTab === 'connect' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveConnection}
            className="lg:col-span-7 bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1F4D36] bg-[#EBF3ED] px-2.5 py-0.5 rounded-full mb-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" /> Credenciais Isoladas por Consultório (AES-256)
                </span>
                <h2 className="text-base font-bold text-[#222924]">
                  Integração Instagram & Facebook — {tenant.name}
                </h2>
                <p className="text-xs text-[#6B726B]">
                  Cada consultório conecta sua própria Página do Facebook e conta Instagram Profissional de forma 100% independente.
                </p>
              </div>

              {account.hasToken && (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="px-3 py-1.5 rounded-xl border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                >
                  Desconectar
                </button>
              )}
            </div>

            {/* PASSO 1: DESCOBERTA AUTOMÁTICA PELO TOKEN */}
            <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF] space-y-3">
              <label className="block text-xs font-bold text-[#222924]">
                Token de Acesso Meta (Graph API — Usuário ou Página)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  value={metaTokenInput}
                  onChange={(e) => setMetaTokenInput(e.target.value)}
                  placeholder={
                    account.hasToken
                      ? '•••••••••••••••••••••••• (Token já salvo — cole apenas se quiser substituir)'
                      : 'Cole aqui o Access Token gerado no Meta for Developers...'
                  }
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#D8D3C8] text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={handleDiscoverAccounts}
                  disabled={isDiscovering}
                  className="px-4 py-2.5 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] shrink-0 disabled:opacity-60"
                >
                  {isDiscovering ? 'Buscando...' : 'Localizar Páginas & Instagram'}
                </button>
              </div>

              {discoveredAccounts.length > 0 && (
                <div className="space-y-2 pt-2">
                  <p className="text-[11px] font-bold text-[#1F4D36]">
                    Selecione qual Página/Instagram vincular a este consultório:
                  </p>
                  {discoveredAccounts.map((acc) => (
                    <button
                      key={acc.fbPageId}
                      type="button"
                      onClick={() => {
                        setFbPageId(acc.fbPageId);
                        setFbPageName(acc.fbPageName);
                        setIgUserId(acc.igUserId || '');
                        setIgUsername(acc.igUsername || '');
                        if (acc.igUsername) setBrandHandle(acc.igUsername);
                        setMetaTokenInput(acc.pageAccessToken);
                      }}
                      className={`w-full text-left p-3 rounded-xl border text-xs flex items-center justify-between transition ${
                        fbPageId === acc.fbPageId
                          ? 'border-[#1F4D36] bg-[#EBF3ED]/60'
                          : 'border-[#E8E5DF] bg-white hover:border-[#1F4D36]'
                      }`}
                    >
                      <div>
                        <p className="font-bold text-[#222924]">{acc.fbPageName}</p>
                        <p className="text-[11px] text-[#6B726B]">
                          Instagram vinculado:{' '}
                          <strong>
                            {acc.igUsername || 'Nenhum Instagram Business vinculado a esta página'}
                          </strong>
                        </p>
                      </div>
                      <span className="text-[11px] font-bold text-[#1F4D36]">Selecionar</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* DADOS VINCULADOS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Nome da Página Facebook
                </label>
                <input
                  type="text"
                  value={fbPageName}
                  onChange={(e) => setFbPageName(e.target.value)}
                  placeholder="Ex: BEM Center Piracicaba"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Facebook Page ID
                </label>
                <input
                  type="text"
                  value={fbPageId}
                  onChange={(e) => setFbPageId(e.target.value)}
                  placeholder="Preenchido automaticamente"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  @ Usuário Instagram Business
                </label>
                <input
                  type="text"
                  value={igUsername}
                  onChange={(e) => setIgUsername(e.target.value)}
                  placeholder="@seuconsultorio"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Instagram Business User ID
                </label>
                <input
                  type="text"
                  value={igUserId}
                  onChange={(e) => setIgUserId(e.target.value)}
                  placeholder="Preenchido automaticamente"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-mono"
                />
              </div>
            </div>

            {/* IDENTIDADE VISUAL PRÓPRIA DOS CARDS DESTE CONSULTÓRIO */}
            <div className="pt-3 border-t border-[#F0EDE6] space-y-3">
              <h3 className="text-xs font-bold text-[#222924] flex items-center gap-1.5">
                <Palette className="w-4 h-4 text-[#1F4D36]" />
                Identidade Visual Padrão dos Cards deste Consultório
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                    Padrão de Marca no Topo
                  </label>
                  <select
                    value={brandHeaderMode}
                    onChange={(e) =>
                      setBrandHeaderMode(
                        e.target.value as 'name' | 'logo' | 'both' | 'none'
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs bg-white font-semibold"
                  >
                    <option value="name">Meu Nome ({tenant.name})</option>
                    <option value="logo">Logomarca (Configurações)</option>
                    <option value="both">Logomarca + Nome</option>
                    <option value="none">Sem Topo</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                    Assinatura no Rodapé (@arroba)
                  </label>
                  <input
                    type="text"
                    value={brandHandle}
                    onChange={(e) => setBrandHandle(e.target.value)}
                    placeholder="@edulara.bem"
                    className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                    ID da Conta de Anúncios (Opcional)
                  </label>
                  <input
                    type="text"
                    value={adAccountId}
                    onChange={(e) => setAdAccountId(e.target.value)}
                    placeholder="act_123456789"
                    className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                    Cor Principal
                  </label>
                  <input
                    type="color"
                    value={brandPrimaryColor}
                    onChange={(e) => setBrandPrimaryColor(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[#D8D3C8] cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                    Cor de Selo/Destaque
                  </label>
                  <input
                    type="color"
                    value={brandAccentColor}
                    onChange={(e) => setBrandAccentColor(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[#D8D3C8] cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                    Fundo Personalizado
                  </label>
                  <input
                    type="color"
                    value={brandBgColor}
                    onChange={(e) => setBrandBgColor(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[#D8D3C8] cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSavingConnection}
              className="w-full py-3 rounded-2xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] transition shadow-sm disabled:opacity-60"
            >
              {isSavingConnection
                ? 'Salvando configurações...'
                : 'Salvar Conexão & Identidade deste Consultório'}
            </button>
          </form>

          {/* GUIA RÁPIDO DE CONEXÃO META */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-[#222924]">
              Como conectar o Instagram e Facebook de cada consultório
            </h3>
            <ol className="space-y-2.5 text-xs text-[#525A54] list-decimal list-inside leading-relaxed">
              <li>
                Certifique-se de que o Instagram do consultório é uma conta{' '}
                <strong>Profissional (Business ou Creator)</strong> vinculada a uma{' '}
                <strong>Página do Facebook</strong>.
              </li>
              <li>
                No painel <strong>Meta for Developers</strong>, gere um Token com as permissões:{' '}
                <code className="px-1.5 py-0.5 rounded bg-[#F6F4EF] text-[11px]">
                  pages_show_list
                </code>
                ,{' '}
                <code className="px-1.5 py-0.5 rounded bg-[#F6F4EF] text-[11px]">
                  pages_read_engagement
                </code>
                ,{' '}
                <code className="px-1.5 py-0.5 rounded bg-[#F6F4EF] text-[11px]">
                  pages_manage_posts
                </code>
                ,{' '}
                <code className="px-1.5 py-0.5 rounded bg-[#F6F4EF] text-[11px]">
                  instagram_basic
                </code>
                ,{' '}
                <code className="px-1.5 py-0.5 rounded bg-[#F6F4EF] text-[11px]">
                  instagram_content_publish
                </code>{' '}
                e{' '}
                <code className="px-1.5 py-0.5 rounded bg-[#F6F4EF] text-[11px]">
                  instagram_manage_insights
                </code>
                .
              </li>
              <li>
                Cole o token ao lado e clique em <strong>Localizar Páginas & Instagram</strong>: o sistema já converte e guarda o <strong>Page Token de longa duração</strong> criptografado exclusivamente para este consultório.
              </li>
            </ol>

            <div className="p-3.5 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF] space-y-1.5">
              <p className="text-[11px] font-bold text-[#222924]">
                Automação do Agendamento na VPS (Crontab):
              </p>
              <p className="text-[11px] text-[#6B726B]">
                O endpoint{' '}
                <code className="text-[#1F4D36] font-semibold">/api/cron/social-publish</code>{' '}
                verifica a cada 5 minutos as postagens agendadas de todos os consultórios habilitados e publica automaticamente.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
