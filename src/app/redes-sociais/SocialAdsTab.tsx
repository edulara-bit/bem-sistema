'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Megaphone,
  RefreshCw,
  Sparkles,
  Play,
  Pause,
  Plus,
  Trash2,
  TrendingUp,
  DollarSign,
  MousePointerClick,
  MessageCircle,
  Send,
  AlertTriangle,
  CheckCircle2,
  Flame,
  Target,
  Wand2,
} from 'lucide-react';
import {
  syncMetaAdCampaignsAction,
  generateAdBlueprintWithAiAction,
  createOrBoostCampaignAction,
  toggleCampaignStatusAction,
  updateCampaignDailyBudgetAction,
  deleteAdCampaignAction,
  analyzeAdPortfolioWithAiAction,
} from './actions';
import type { SocialPostItem } from './RedesSociaisView';

export interface SocialAdCampaignItem {
  id: string;
  postId: string | null;
  externalCampaignId: string | null;
  name: string;
  objective: string;
  status: 'ACTIVE' | 'PAUSED' | 'DRAFT' | 'ARCHIVED' | 'ERROR';
  dailyBudget: number;
  targetSummary: string;
  adHeadline: string;
  adCopy: string;
  whatsappDestinationUrl: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  ctr: number;
  cpc: number;
  resultsCount: number;
  costPerResult: number;
  aiVerdict: 'scale' | 'keep' | 'optimize' | 'pause';
  aiRecommendation: string;
  lastError: string | null;
  syncedDisplay: string | null;
}

export interface AdsFunnelSummaryProps {
  socialLeads30d: number;
  convertedLeads30d: number;
  consultationPrice: number;
}

interface SocialAdsTabProps {
  tenantName: string;
  adAccountId: string;
  isConnected: boolean;
  tonePresets: Array<{ id: string; name: string }>;
  publishedPosts: SocialPostItem[];
  campaigns: SocialAdCampaignItem[];
  funnelSummary: AdsFunnelSummaryProps;
  preselectedBoostPostId?: string | null;
  onClearPreselectedPost?: () => void;
  onGoToConnect: () => void;
}

export function SocialAdsTab({
  tenantName,
  adAccountId,
  isConnected,
  tonePresets,
  publishedPosts,
  campaigns,
  funnelSummary,
  preselectedBoostPostId,
  onClearPreselectedPost,
  onGoToConnect,
}: SocialAdsTabProps) {
  const router = useRouter();

  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [aiReport, setAiReport] = useState<{
    executiveSummary: string;
    priorityActions: string[];
  } | null>(null);

  // Criador Guiado de Campanha / Impulsionamento
  const [showCreator, setShowCreator] = useState(Boolean(preselectedBoostPostId));
  const [selectedPostId, setSelectedPostId] = useState<string>(preselectedBoostPostId || '');
  const [customGoal, setCustomGoal] = useState('');
  const [toneId, setToneId] = useState<string>(tonePresets[0]?.id || '');
  const [isGeneratingBlueprint, setIsGeneratingBlueprint] = useState(false);

  const [campName, setCampName] = useState('');
  const [dailyBudget, setDailyBudget] = useState('25');
  const [ageMin, setAgeMin] = useState('28');
  const [ageMax, setAgeMax] = useState('58');
  const [targetSummary, setTargetSummary] = useState(
    'Brasil (Atendimento Online) • 28 a 58 anos • Saúde Emocional & Autoconhecimento'
  );
  const [adHeadline, setAdHeadline] = useState('Converse Comigo pelo WhatsApp');
  const [adCopy, setAdCopy] = useState('');
  const [publishToMeta, setPublishToMeta] = useState(true);
  const [startActive, setStartActive] = useState(false);
  const [isCreatingCamp, setIsCreatingCamp] = useState(false);

  // Edição rápida por campanha
  const [busyCampId, setBusyCampId] = useState<string | null>(null);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [budgetInput, setBudgetInput] = useState('25');

  useEffect(() => {
    if (preselectedBoostPostId) {
      setSelectedPostId(preselectedBoostPostId);
      setShowCreator(true);
      const found = publishedPosts.find((p) => p.id === preselectedBoostPostId);
      if (found) {
        setCampName(`[BEM WhatsApp] ${found.title.slice(0, 45)}`);
        setAdCopy(found.caption);
      }
      onClearPreselectedPost?.();
    }
  }, [preselectedBoostPostId, publishedPosts, onClearPreselectedPost]);

  const totalSpend = campaigns.reduce((s, c) => s + (c.spend || 0), 0);
  const totalResults = campaigns.reduce((s, c) => s + (c.resultsCount || 0), 0);
  const totalClicks = campaigns.reduce((s, c) => s + (c.clicks || 0), 0);
  const avgCpr = totalResults > 0 ? totalSpend / totalResults : 0;
  const estimatedRevenue =
    funnelSummary.convertedLeads30d * (funnelSummary.consultationPrice || 220);

  async function handleSyncAds() {
    if (!isConnected || !adAccountId) {
      onGoToConnect();
      return;
    }
    setIsSyncing(true);
    setBanner(null);
    try {
      const res = await syncMetaAdCampaignsAction();
      if (res.error) {
        setBanner({ type: 'error', text: res.error });
      } else {
        setBanner({
          type: 'success',
          text: `${res.syncedCount} campanha(s) sincronizada(s) da sua Conta de Anúncios Meta!`,
        });
      }
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao sincronizar campanhas Meta Ads.',
      });
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleRunPortfolioAi(sendWhatsApp: boolean) {
    setIsAnalyzingAi(true);
    setBanner(null);
    try {
      const res = await analyzeAdPortfolioWithAiAction(sendWhatsApp);
      setAiReport({
        executiveSummary: res.executiveSummary,
        priorityActions: res.priorityActions,
      });
      if (sendWhatsApp) {
        setBanner({
          type: res.whatsappSent ? 'success' : 'info',
          text: res.whatsappSent
            ? 'Diagnóstico atualizado e resumo executivo enviado para o seu WhatsApp!'
            : 'Diagnóstico atualizado no painel! (Conecte/verifique seu WhatsApp em Configurações para receber no celular).',
        });
      }
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao analisar performance com IA.',
      });
    } finally {
      setIsAnalyzingAi(false);
    }
  }

  async function handleGenerateBlueprint() {
    setIsGeneratingBlueprint(true);
    setBanner(null);
    try {
      const bp = await generateAdBlueprintWithAiAction({
        postId: selectedPostId || undefined,
        customGoal: customGoal.trim() || undefined,
        toneId: toneId || undefined,
      });
      setCampName(bp.campaignName);
      setAdHeadline(bp.adHeadline);
      setAdCopy(bp.adCopy);
      setTargetSummary(bp.targetSummary);
      setAgeMin(String(bp.ageMin));
      setAgeMax(String(bp.ageMax));
      setDailyBudget(String(bp.recommendedDailyBudget));
      setBanner({
        type: 'success',
        text: 'Estratégia, público e texto persuasivo gerados conforme as políticas de Saúde da Meta! Revise e publique abaixo.',
      });
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao gerar estratégia de anúncio com IA.',
      });
    } finally {
      setIsGeneratingBlueprint(false);
    }
  }

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!campName.trim() || !adCopy.trim()) {
      setBanner({
        type: 'error',
        text: 'Preencha o nome da campanha e o texto principal (ou clique em "Montar Estratégia & Copy com IA").',
      });
      return;
    }

    setIsCreatingCamp(true);
    setBanner(null);
    try {
      const res = await createOrBoostCampaignAction({
        postId: selectedPostId || undefined,
        name: campName.trim(),
        dailyBudget: Number(dailyBudget || 20),
        ageMin: Number(ageMin || 28),
        ageMax: Number(ageMax || 58),
        targetSummary,
        adHeadline,
        adCopy,
        publishToMeta,
        startActive,
      });

      if (res.warning) {
        setBanner({
          type: 'info',
          text: res.warning,
        });
      } else {
        setBanner({
          type: 'success',
          text: res.publishedOnMeta
            ? `Campanha "${campName}" criada diretamente na sua Conta de Anúncios Meta (${
                startActive ? 'Ativa' : 'Pausada para conferência'
              })!`
            : `Plano de campanha "${campName}" salvo com sucesso!`,
        });
      }

      setShowCreator(false);
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao criar campanha.',
      });
    } finally {
      setIsCreatingCamp(false);
    }
  }

  async function handleToggleStatus(camp: SocialAdCampaignItem) {
    const nextStatus = camp.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    setBusyCampId(camp.id);
    setBanner(null);
    try {
      const res = await toggleCampaignStatusAction({
        campaignId: camp.id,
        nextStatus,
      });
      if (!res.success) {
        setBanner({ type: 'error', text: res.error || 'Falha ao alterar status.' });
      } else {
        setBanner({
          type: 'success',
          text: `Campanha "${camp.name}" ${
            nextStatus === 'ACTIVE' ? 'ATIVADA' : 'PAUSADA'
          } com sucesso!`,
        });
        router.refresh();
      }
    } finally {
      setBusyCampId(null);
    }
  }

  async function handleSaveBudget(campId: string) {
    setBusyCampId(campId);
    setBanner(null);
    try {
      const res = await updateCampaignDailyBudgetAction({
        campaignId: campId,
        newDailyBudget: Number(budgetInput || 20),
      });
      if (!res.success) {
        setBanner({ type: 'error', text: res.error || 'Erro ao salvar orçamento.' });
      } else {
        setEditingBudgetId(null);
        setBanner({ type: 'success', text: 'Orçamento diário atualizado!' });
        router.refresh();
      }
    } finally {
      setBusyCampId(null);
    }
  }

  async function handleDelete(camp: SocialAdCampaignItem) {
    if (
      !window.confirm(
        `Remover "${camp.name}" do painel do sistema? (Se ela estiver ativa na Meta, pause-a antes de remover).`
      )
    ) {
      return;
    }
    setBusyCampId(camp.id);
    try {
      await deleteAdCampaignAction(camp.id);
      router.refresh();
    } finally {
      setBusyCampId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* CABEÇALHO E AÇÕES RÁPIDAS */}
      <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <h2 className="text-base font-bold text-[#222924] flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#1F4D36]" />
                Gestor & Copiloto IA de Campanhas Pagas (Meta Ads) — {tenantName}
              </h2>
              {adAccountId ? (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#EBF3ED] text-[#1F4D36] font-mono">
                  Conta: {adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onGoToConnect}
                  className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900"
                >
                  Configurar ID da Conta de Anúncios →
                </button>
              )}
            </div>
            <p className="text-xs text-[#6B726B]">
              Impulsione seus Posts Campeões para gerar conversas no WhatsApp, controle orçamento/status em 1 clique e receba recomendações claras da IA sobre escalar ou pausar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSyncing}
              onClick={handleSyncAds}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8D3C8] bg-white text-[#222924] text-xs font-bold hover:bg-[#F6F4EF] disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Sincronizando...' : 'Sincronizar Meta Ads'}
            </button>

            <button
              type="button"
              disabled={isAnalyzingAi}
              onClick={() => handleRunPortfolioAi(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EBF3ED] text-[#1F4D36] text-xs font-bold hover:bg-[#dcebe0] disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isAnalyzingAi ? 'Analisando ROI...' : 'Diagnóstico IA'}
            </button>

            <button
              type="button"
              onClick={() => setShowCreator((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              {showCreator ? 'Fechar Criador' : 'Criar / Impulsionar Campanha'}
            </button>
          </div>
        </div>

        {/* BANNER DE FEEDBACK */}
        {banner && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center justify-between gap-3 ${
              banner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : banner.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-sky-50 border-sky-200 text-sky-900'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-[11px] font-bold underline"
            >
              Fechar
            </button>
          </div>
        )}

        {/* KPIs DE PERFORMANCE E RETORNO NO CONSULTÓRIO (30 DIAS) */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B726B]">
              <DollarSign className="w-4 h-4 text-[#1F4D36]" /> Investido (30d)
            </div>
            <p className="text-xl font-bold text-[#222924] mt-1">
              R$ {totalSpend.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B726B]">
              <MessageCircle className="w-4 h-4 text-emerald-700" /> Conversas / Ações
            </div>
            <p className="text-xl font-bold text-[#222924] mt-1">{totalResults}</p>
            <p className="text-[10px] text-[#6B726B] mt-0.5">
              {totalClicks} cliques totais
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B726B]">
              <MousePointerClick className="w-4 h-4 text-sky-700" /> Custo / Resultado
            </div>
            <p className="text-xl font-bold text-[#222924] mt-1">
              {avgCpr > 0
                ? `R$ ${avgCpr.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : '—'}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B726B]">
              <Target className="w-4 h-4 text-amber-700" /> Leads Sociais (Funil)
            </div>
            <p className="text-xl font-bold text-[#222924] mt-1">
              {funnelSummary.socialLeads30d}
            </p>
            <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">
              {funnelSummary.convertedLeads30d} agendados/convertidos
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#EBF3ED]/55 border border-[#C5D8CB]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1F4D36]">
              <TrendingUp className="w-4 h-4" /> Retorno Estimado
            </div>
            <p className="text-xl font-bold text-[#1F4D36] mt-1">
              R$ {estimatedRevenue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </p>
            <p className="text-[10px] text-[#525A54] mt-0.5">
              Base ticket R$ {funnelSummary.consultationPrice}
            </p>
          </div>
        </div>

        {/* RELATÓRIO EXECUTIVO DO COPILOTO IA */}
        {aiReport && (
          <div className="p-5 rounded-2xl bg-[#FBF9F5] border border-[#C5D8CB] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[#1F4D36] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                Parecer Executivo do Copiloto de Performance B.E.M.
              </h3>
              <button
                type="button"
                disabled={isAnalyzingAi}
                onClick={() => handleRunPortfolioAi(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1F4D36] text-white text-[11px] font-bold hover:bg-[#173B29]"
              >
                <Send className="w-3 h-3" />
                Enviar este Resumo no meu WhatsApp
              </button>
            </div>
            <p className="text-xs text-[#222924] leading-relaxed">{aiReport.executiveSummary}</p>
            {aiReport.priorityActions.length > 0 && (
              <ul className="space-y-1 text-xs text-[#525A54] list-disc list-inside">
                {aiReport.priorityActions.map((act, idx) => (
                  <li key={idx}>
                    <strong>Ação {idx + 1}:</strong> {act}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* CRIADOR GUIADO DE CAMPANHA / IMPULSIONAMENTO COM IA */}
      {showCreator && (
        <form
          onSubmit={handleCreateCampaign}
          className="bg-white rounded-3xl border border-[#1F4D36]/30 p-6 shadow-sm space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#222924] flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-[#1F4D36]" />
                Criar Nova Campanha de Clique para WhatsApp com IA
              </h3>
              <p className="text-xs text-[#6B726B]">
                Escolha um post já publicado (ou um tema livre), clique em <strong>Montar Estratégia & Copy com IA</strong> e publique já direcionando o botão para o seu WhatsApp!
              </p>
            </div>
          </div>

          {/* PASSO 1: ESCOLHA DO POST OU OBJETIVO */}
          <div className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF] space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  1. Basear em um Post Publicado (Opcional):
                </label>
                <select
                  value={selectedPostId}
                  onChange={(e) => setSelectedPostId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-medium bg-white"
                >
                  <option value="">Anúncio independente (sem post prévio)</option>
                  {publishedPosts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.savesCount >= 2 ? '🔥 ' : ''}
                      {p.title.slice(0, 48)} ({p.savesCount} salvos / {p.likesCount} curtidas)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Foco da Campanha / Dor do Paciente:
                </label>
                <input
                  type="text"
                  value={customGoal}
                  onChange={(e) => setCustomGoal(e.target.value)}
                  placeholder="Ex: Atrair pacientes com ansiedade para sessão online"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Tom da Copy do Anúncio:
                </label>
                <select
                  value={toneId}
                  onChange={(e) => setToneId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs bg-white"
                >
                  {tonePresets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              disabled={isGeneratingBlueprint}
              onClick={handleGenerateBlueprint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#EBF3ED] text-[#1F4D36] text-xs font-bold hover:bg-[#dcebe0] disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isGeneratingBlueprint
                ? 'Montando estratégia Meta Ads...'
                : 'Montar Estratégia, Público & Copy com IA'}
            </button>
          </div>

          {/* PASSO 2: PARÂMETROS DA CAMPANHA */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                Nome da Campanha
              </label>
              <input
                type="text"
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="[BEM WhatsApp] Captação Sessão Bioenergética"
                className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                Orçamento Diário (R$)
              </label>
              <input
                type="number"
                min="6"
                step="1"
                value={dailyBudget}
                onChange={(e) => setDailyBudget(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Idade Mín.
                </label>
                <input
                  type="number"
                  min="18"
                  max="64"
                  value={ageMin}
                  onChange={(e) => setAgeMin(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Idade Máx.
                </label>
                <input
                  type="number"
                  min="20"
                  max="65"
                  value={ageMax}
                  onChange={(e) => setAgeMax(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                Chamada do Botão (Headline)
              </label>
              <input
                type="text"
                value={adHeadline}
                onChange={(e) => setAdHeadline(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                Resumo do Público Segmentado
              </label>
              <input
                type="text"
                value={targetSummary}
                onChange={(e) => setTargetSummary(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#525A54] mb-1">
              Texto Principal do Anúncio (revisado contra bloqueios Meta Saúde)
            </label>
            <textarea
              rows={4}
              value={adCopy}
              onChange={(e) => setAdCopy(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D3C8] text-xs leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#F0EDE6]">
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 text-xs text-[#222924] cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishToMeta}
                  onChange={(e) => setPublishToMeta(e.target.checked)}
                  className="rounded border-gray-300 text-[#1F4D36]"
                />
                <span>
                  <strong>Enviar diretamente para minha Conta Meta Ads</strong>
                </span>
              </label>

              {publishToMeta && (
                <label className="inline-flex items-center gap-2 text-xs text-[#222924] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={startActive}
                    onChange={(e) => setStartActive(e.target.checked)}
                    className="rounded border-gray-300 text-[#1F4D36]"
                  />
                  <span>
                    Já iniciar veiculação ativa *(desmarcado = cria Pausada para revisão segura)*
                  </span>
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={isCreatingCamp}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] shadow-sm disabled:opacity-60"
            >
              <Megaphone className="w-3.5 h-3.5" />
              {isCreatingCamp ? 'Criando Campanha...' : 'Salvar & Criar Campanha'}
            </button>
          </div>
        </form>
      )}

      {/* LISTA DE CAMPANHAS ATIVAS, PAUSADAS E PLANOS */}
      <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#222924]">
            Minhas Campanhas ({campaigns.length})
          </h3>
          <span className="text-[11px] text-[#6B726B]">
            Para ler e criar campanhas via API, confira se o Token Meta inclui{' '}
            <code className="px-1 py-0.5 rounded bg-[#F6F4EF]">ads_read</code> e{' '}
            <code className="px-1 py-0.5 rounded bg-[#F6F4EF]">ads_management</code>.
          </span>
        </div>

        {campaigns.length === 0 ? (
          <div className="text-center py-12 bg-[#FBF9F5] rounded-2xl border border-dashed border-[#D8D3C8] space-y-3">
            <Megaphone className="w-8 h-8 text-[#6B726B] mx-auto" />
            <p className="text-sm font-bold text-[#222924]">
              Nenhuma campanha sincronizada ou criada ainda
            </p>
            <p className="text-xs text-[#6B726B] max-w-md mx-auto">
              Clique em <strong>Sincronizar Meta Ads</strong> no topo para puxar as campanhas já existentes da sua conta {adAccountId ? `act_${adAccountId.replace(/^act_/, '')}` : ''}, ou clique em <strong>Criar / Impulsionar Campanha</strong> para montar sua primeira campanha com IA!
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {campaigns.map((camp) => {
              const isBusy = busyCampId === camp.id;
              const verdictBadge =
                camp.aiVerdict === 'scale'
                  ? {
                      label: '🚀 Escalar (+20%)',
                      cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
                    }
                  : camp.aiVerdict === 'pause'
                  ? {
                      label: '🛑 Recomendado Pausar',
                      cls: 'bg-red-100 text-red-900 border-red-300',
                    }
                  : camp.aiVerdict === 'optimize'
                  ? {
                      label: '⚠️ Trocar Criativo',
                      cls: 'bg-amber-100 text-amber-900 border-amber-300',
                    }
                  : {
                      label: '✅ Saudável / Manter',
                      cls: 'bg-sky-50 text-sky-900 border-sky-200',
                    };

              return (
                <div
                  key={camp.id}
                  className="p-5 rounded-2xl border border-[#E8E5DF] bg-[#FBF9F5]/60 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            camp.status === 'ACTIVE'
                              ? 'bg-emerald-600 text-white'
                              : camp.status === 'DRAFT'
                              ? 'bg-purple-100 text-purple-900'
                              : 'bg-gray-200 text-gray-800'
                          }`}
                        >
                          {camp.status === 'ACTIVE'
                            ? '● Em Veiculação'
                            : camp.status === 'DRAFT'
                            ? 'Plano Local'
                            : 'Pausada'}
                        </span>

                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${verdictBadge.cls}`}
                        >
                          {verdictBadge.label}
                        </span>

                        {camp.syncedDisplay && (
                          <span className="text-[10px] text-[#6B726B]">
                            Atualizado {camp.syncedDisplay}
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm font-bold text-[#222924]">{camp.name}</h4>
                      {camp.targetSummary && (
                        <p className="text-[11px] text-[#6B726B]">{camp.targetSummary}</p>
                      )}
                    </div>

                    {/* BOTÕES DE CONTROLE DIRETO (PAUSAR/ATIVAR, ORÇAMENTO, EXCLUIR) */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {editingBudgetId === camp.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="6"
                            value={budgetInput}
                            onChange={(e) => setBudgetInput(e.target.value)}
                            className="w-20 px-2 py-1 rounded-lg border border-[#D8D3C8] text-xs bg-white font-bold"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveBudget(camp.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#1F4D36] text-white text-xs font-bold"
                          >
                            Salvar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingBudgetId(null)}
                            className="text-xs text-[#6B726B] px-1"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBudgetId(camp.id);
                            setBudgetInput(String(camp.dailyBudget));
                          }}
                          className="px-3 py-1.5 rounded-xl border border-[#D8D3C8] bg-white text-[#222924] text-xs font-bold hover:bg-[#F6F4EF]"
                        >
                          R$ {camp.dailyBudget.toFixed(0)}/dia ✎
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleStatus(camp)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition disabled:opacity-50 ${
                          camp.status === 'ACTIVE'
                            ? 'bg-amber-100 text-amber-950 hover:bg-amber-200'
                            : 'bg-[#1F4D36] text-white hover:bg-[#173B29]'
                        }`}
                      >
                        {camp.status === 'ACTIVE' ? (
                          <>
                            <Pause className="w-3.5 h-3.5" /> Pausar
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" /> Ativar
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(camp)}
                        className="p-2 rounded-xl text-gray-400 hover:text-red-600 hover:bg-red-50"
                        title="Remover registro"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* MÉTRICAS DA CAMPANHA */}
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 bg-white p-3.5 rounded-xl border border-[#E8E5DF] text-center">
                    <div>
                      <p className="text-[10px] text-[#6B726B]">Gasto (30d)</p>
                      <p className="text-xs font-bold text-[#222924]">
                        R$ {camp.spend.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#6B726B]">Alcance</p>
                      <p className="text-xs font-bold text-[#222924]">
                        {camp.reach.toLocaleString('pt-BR')}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#6B726B]">Cliques</p>
                      <p className="text-xs font-bold text-[#222924]">{camp.clicks}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#6B726B]">CTR</p>
                      <p className="text-xs font-bold text-[#222924]">{camp.ctr.toFixed(2)}%</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#6B726B]">Conversas/Ações</p>
                      <p className="text-xs font-bold text-emerald-700">{camp.resultsCount}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#6B726B]">Custo/Ação</p>
                      <p className="text-xs font-bold text-[#1F4D36]">
                        {camp.costPerResult > 0 ? `R$ ${camp.costPerResult.toFixed(2)}` : '—'}
                      </p>
                    </div>
                  </div>

                  {/* RECOMENDAÇÃO DO COPILOTO IA */}
                  {camp.aiRecommendation && (
                    <p className="text-[11px] text-[#1F4D36] font-medium flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        <strong>Orientação IA:</strong> {camp.aiRecommendation}
                      </span>
                    </p>
                  )}

                  {camp.lastError && (
                    <p className="text-[11px] text-amber-900 bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{camp.lastError}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
