'use client';

import React, { useState, useEffect, useCallback } from 'react';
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
} from './actions';

export interface SlideItem {
  slideNumber: number;
  badge: string;
  headline: string;
  body: string;
  customImageDataUrl?: string;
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
  mediaUrls: string[];
  status: 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed';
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
    status: 'connected' | 'disconnected' | 'error';
    lastSyncAt: string | null;
  };
  tonePresets: Array<{ id: string; name: string }>;
  defaultScheduleDate: string;
  defaultScheduleTime: string;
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

export function RedesSociaisView({
  tenant,
  account,
  tonePresets,
  defaultScheduleDate,
  defaultScheduleTime,
  posts,
}: RedesSociaisViewProps) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<'studio' | 'calendar' | 'metrics' | 'connect'>(
    'studio'
  );
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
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
  const [brandPrimaryColor, setBrandPrimaryColor] = useState(account.brandPrimaryColor);
  const [brandAccentColor, setBrandAccentColor] = useState(account.brandAccentColor);
  const [brandBgColor, setBrandBgColor] = useState(account.brandBgColor);
  const [isSavingConnection, setIsSavingConnection] = useState(false);

  // =========================================================================
  // RENDERIZADOR AUTOMÁTICO HTML5 CANVAS (1080 x 1350 - PROPORÇÃO 4:5 IG)
  // =========================================================================
  const renderAllSlidesToDataUrls = useCallback(async (): Promise<string[]> => {
    if (typeof document === 'undefined') return [];

    const palette =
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

    const handleLabel = (brandHandle || account.igUsername || `@${tenant.slug}`).startsWith('@')
      ? brandHandle || account.igUsername || `@${tenant.slug}`
      : `@${brandHandle}`;

    const urls: string[] = [];

    for (let idx = 0; idx < slides.length; idx++) {
      const slide = slides[idx];
      if (slide.customImageDataUrl) {
        urls.push(slide.customImageDataUrl);
        continue;
      }

      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      // 1. Fundo principal
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, 1080, 1350);

      // Ornamentos suaves bioenergéticos (círculos orgânicos sutis)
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

      // 2. Moldura interna sutil
      ctx.strokeStyle = palette.accentLine;
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, 56, 56, 968, 1238, 42);
      ctx.stroke();

      // 3. Topo: Marca do consultório + Contador de slides
      ctx.fillStyle = palette.primary;
      ctx.font = '600 26px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText(tenant.name.toUpperCase().slice(0, 34), 108, 142);

      if (slides.length > 1) {
        const counterText = `${idx + 1} / ${slides.length}`;
        ctx.font = '700 26px system-ui, -apple-system, Segoe UI, sans-serif';
        const cw = ctx.measureText(counterText).width;
        ctx.fillStyle = palette.badgeBg;
        drawRoundedRect(ctx, 972 - cw - 44, 106, cw + 44, 52, 26);
        ctx.fill();
        ctx.fillStyle = palette.badgeText;
        ctx.fillText(counterText, 972 - cw - 22, 141);
      }

      // 4. Badge de categoria do slide
      const badgeLabel = (slide.badge || `SLIDE ${idx + 1}`).toUpperCase();
      ctx.font = '700 24px system-ui, -apple-system, Segoe UI, sans-serif';
      const badgeWidth = ctx.measureText(badgeLabel).width + 48;
      ctx.fillStyle = palette.badgeBg;
      drawRoundedRect(ctx, 108, 250, badgeWidth, 54, 27);
      ctx.fill();
      ctx.fillStyle = palette.badgeText;
      ctx.fillText(badgeLabel, 132, 285);

      // 5. Headline principal de alto impacto
      ctx.fillStyle = palette.textMain;
      const isCover = idx === 0;
      const headlineFontSize = isCover ? 66 : 58;
      ctx.font = `800 ${headlineFontSize}px Georgia, "Times New Roman", serif`;
      const headlineLines = wrapCanvasLines(ctx, slide.headline || '', 860).slice(0, 6);

      let cursorY = 395;
      for (const line of headlineLines) {
        ctx.fillText(line, 108, cursorY);
        cursorY += headlineFontSize * 1.24;
      }

      // Linha divisória elegante
      cursorY += 22;
      ctx.fillStyle = palette.primary;
      drawRoundedRect(ctx, 108, cursorY, 110, 6, 3);
      ctx.fill();

      // 6. Corpo explicativo escaneável
      cursorY += 68;
      ctx.fillStyle = palette.textBody;
      ctx.font = '400 38px system-ui, -apple-system, Segoe UI, sans-serif';
      const bodyLines = wrapCanvasLines(ctx, slide.body || '', 860).slice(0, 8);
      for (const bLine of bodyLines) {
        ctx.fillText(bLine, 108, cursorY);
        cursorY += 54;
      }

      // 7. Rodapé com @arroba e convite "Deslize ->"
      ctx.strokeStyle = palette.accentLine;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(108, 1165);
      ctx.lineTo(972, 1165);
      ctx.stroke();

      // Avatar circular com inicial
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

      if (idx < slides.length - 1 && format === 'carousel') {
        const swipeTxt = 'Deslize →';
        ctx.font = '700 28px system-ui, -apple-system, Segoe UI, sans-serif';
        const sw = ctx.measureText(swipeTxt).width;
        ctx.fillStyle = palette.primary;
        ctx.fillText(swipeTxt, 972 - sw, 1232);
      } else {
        const saveTxt = 'Salve para consultar';
        ctx.font = '600 25px system-ui, -apple-system, Segoe UI, sans-serif';
        const sw = ctx.measureText(saveTxt).width;
        ctx.fillStyle = palette.textBody;
        ctx.fillText(saveTxt, 972 - sw, 1232);
      }

      urls.push(canvas.toDataURL('image/jpeg', 0.92));
    }

    return urls;
  }, [
    slides,
    visualTheme,
    brandBgColor,
    brandPrimaryColor,
    brandAccentColor,
    brandHandle,
    account.igUsername,
    tenant.name,
    tenant.slug,
    format,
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
  // HANDLERS DO ESTÚDIO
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
      setFeedback({
        type: 'success',
        text: 'Conteúdo e slides B.E.M. criados! Revise ou personalize cada card ao lado antes de agendar.',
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

  function handleCustomImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateCurrentSlide({ customImageDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleDownloadCurrentSlide() {
    const url = renderedDataUrls[activeSlideIdx];
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tenant.slug}-slide-${activeSlideIdx + 1}.jpg`;
    a.click();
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
      const selectedToneName =
        tonePresets.find((t) => t.id === toneId)?.name || '';

      const res = await fetch('/api/social/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: editingPostId,
          actionMode,
          title: topic.trim() || slides[0]?.headline || 'Publicação B.E.M.',
          format,
          visualTheme,
          channels,
          toneName: selectedToneName,
          caption,
          hashtags,
          slides,
          imageDataUrls: freshImages,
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
        setActiveTab('calendar');
      } else {
        setEditingPostId(data.postId);
        setFeedback({
          type: 'success',
          text: 'Rascunho e artes salvos na sua biblioteca!',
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
    setActiveSlideIdx(0);
    setScheduleDate(post.scheduledDateStr);
    setScheduleTime(post.scheduledTimeStr);
    setActiveTab('studio');
    setFeedback({
      type: 'info',
      text: `Editando "${post.title}". Faça os ajustes desejados e salve ou reagende.`,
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
      });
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

  // Calcula score de engajamento ponderado para destacar "Posts Campeões"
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
              Módulo Multi-Consultório • Fase 1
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
            Crie carrosséis 1080×1350 prontos com a filosofia B.E.M., programe postagens automáticas no Instagram e Facebook e acompanhe os posts campeões deste consultório.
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
            Programação ({posts.filter((p) => p.status === 'scheduled').length})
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
          className={`p-4 rounded-2xl border text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-bold underline opacity-75 hover:opacity-100"
          >
            Fechar
          </button>
        </div>
      )}

      {/* =====================================================================
          ABA 1: ESTÚDIO DE CONTEÚDO & RENDERIZADOR DE CARROSSÉIS 1080x1350
      ===================================================================== */}
      {activeTab === 'studio' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* COLUNA ESQUERDA: BRIEFING IA + EDIÇÃO DE TEXTO E PROGRAMAÇÃO */}
          <div className="xl:col-span-7 space-y-5">
            {/* BLOCO 1: PAUTA & GERAÇÃO IA */}
            <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#222924] flex items-center gap-2">
                    <Wand2 className="w-4 h-4 text-[#1F4D36]" />
                    {editingPostId
                      ? 'Editando Publicação Salva'
                      : '1. Gerar Pauta, Legenda e Slides com IA B.E.M.'}
                  </h2>
                  <p className="text-xs text-[#6B726B]">
                    O agente consulta a Base de Conhecimento B.E.M. do consultório e monta os slides já formatados.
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
                </div>
              </div>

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

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                      Identidade Visual dos Cards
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
            </div>

            {/* BLOCO 2: EDIÇÃO FINA DO SLIDE SELECIONADO */}
            {currentSlide && (
              <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#222924] flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#1F4D36]" />
                    2. Personalizar Texto ou Imagem do Slide {activeSlideIdx + 1} de{' '}
                    {slides.length}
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
                      Usar Foto/Arte Própria neste Slide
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
                        Voltar para arte automática B.E.M.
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
                  3. Legenda, Hashtags & Programação Automática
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

              {format === 'reels_script' && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                  <Film className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Você selecionou <strong>Roteiro de Reels</strong>: os 4 cards ao lado servem como teleprompter visual para você gravar, ou também podem ser publicados diretamente como Carrossel!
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

          {/* COLUNA DIREITA: SIMULADOR AO VIVO DO FEED INSTAGRAM (4:5) */}
          <div className="xl:col-span-5 xl:sticky xl:top-6 space-y-4">
            <div className="bg-white rounded-3xl border border-[#E8E5DF] p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#1F4D36] text-white flex items-center justify-center text-xs font-bold">
                    {(tenant.name || 'B')[0].toUpperCase()}
                  </div>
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

              {/* IMAGEM RENDERIZADA DO CANVAS */}
              <div className="relative aspect-[4/5] w-full rounded-2xl overflow-hidden bg-[#F6F4EF] border border-[#E8E5DF] shadow-inner">
                {renderedDataUrls[activeSlideIdx] ? (
                  <img
                    src={renderedDataUrls[activeSlideIdx]}
                    alt={`Preview Slide ${activeSlideIdx + 1}`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-[#6B726B]">
                    Renderizando card...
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
                  {slides.map((s, idx) => (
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

              {/* PREVIEW RESUMIDO DA LEGENDA */}
              <div className="p-3.5 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF] space-y-1.5">
                <p className="text-xs text-[#222924] whitespace-pre-line line-clamp-4">
                  <strong className="mr-1.5">
                    {(brandHandle || tenant.slug).replace(/^@/, '')}
                  </strong>
                  {caption}
                </p>
                {hashtags && (
                  <p className="text-[11px] text-[#1F4D36] font-medium truncate">{hashtags}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          ABA 2: CALENDÁRIO EDITORIAL & FILA DE DISPAROS
      ===================================================================== */}
      {activeTab === 'calendar' && (
        <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#222924]">
                Calendário Editorial & Fila de Publicações
              </h2>
              <p className="text-xs text-[#6B726B]">
                Posts marcados como <strong>Programados</strong> são disparados automaticamente no horário agendado ou a qualquer momento clicando em Publicar Agora.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', `Todos (${posts.length})`],
                  ['scheduled', `Programados (${posts.filter((p) => p.status === 'scheduled').length})`],
                  ['published', `Publicados (${posts.filter((p) => p.status === 'published').length})`],
                  ['draft', `Rascunhos (${posts.filter((p) => p.status === 'draft').length})`],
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
                Criar Primeira Publicação com IA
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
                            : 'bg-gray-200 text-gray-700'
                        }`}
                      >
                        {post.status === 'published'
                          ? `Publicado em ${post.publishedDisplay || ''}`
                          : post.status === 'scheduled'
                          ? `Programado: ${post.scheduledDisplay || ''}`
                          : post.status === 'failed'
                          ? 'Falha no envio'
                          : 'Rascunho'}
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
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#D8D3C8] bg-white text-[#222924] text-xs font-semibold hover:bg-[#F6F4EF]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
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
                            {post.igPermalink && (
                              <a
                                href={post.igPermalink}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1F4D36] hover:underline"
                              >
                                Abrir publicação no Instagram <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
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
                Identidade Visual Própria dos Cards deste Consultório
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                    Assinatura no Rodapé dos Slides (@arroba)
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
                    ID da Conta de Anúncios (Opcional — Fase Campanhas)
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
                No painel <strong>Meta for Developers</strong> (app tipo <em>Business</em>), gere um Token com as permissões:{' '}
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
