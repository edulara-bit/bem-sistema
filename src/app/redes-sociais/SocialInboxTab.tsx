'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  MessageCircle,
  Flame,
  RefreshCw,
  Send,
  Sparkles,
  Bell,
  CheckCircle2,
  ExternalLink,
  UserPlus,
  Archive,
  Trash2,
  Sliders,
  FlaskConical,
  HelpCircle,
  Heart,
  ShieldAlert,
  Copy,
  Check,
} from 'lucide-react';
import {
  syncSocialInteractionsAction,
  replyToInteractionAction,
  regenerateInteractionReplyAction,
  ignoreInteractionAction,
  deleteInteractionAction,
  convertInteractionToLeadAction,
  saveInteractionAutomationSettingsAction,
  simulateIncomingInteractionAction,
} from './actions';

export interface SocialInteractionItem {
  id: string;
  platform: 'instagram' | 'facebook';
  interactionType: 'comment' | 'dm';
  externalId: string;
  mediaPermalink: string | null;
  mediaCaptionExcerpt: string | null;
  authorName: string;
  content: string;
  category: 'hot_lead' | 'question' | 'praise' | 'spam';
  aiAnalysis: string;
  aiSuggestedReply: string;
  replyText: string;
  status: 'pending' | 'replied' | 'ignored';
  whatsappAlertSent: boolean;
  leadId: string | null;
  isSimulation: boolean;
  interactionDisplay: string;
}

export interface InteractionSettingsProps {
  whatsappNotifyMode: 'leads_questions' | 'all' | 'none';
  whatsappNotifyPhone: string;
  autoReplyPraise: boolean;
  defaultToneId: string;
}

interface SocialInboxTabProps {
  tenantName: string;
  isConnected: boolean;
  tonePresets: Array<{ id: string; name: string }>;
  settings: InteractionSettingsProps;
  interactions: SocialInteractionItem[];
  onGoToConnect: () => void;
}

export function SocialInboxTab({
  tenantName,
  isConnected,
  tonePresets,
  settings,
  interactions,
  onGoToConnect,
}: SocialInboxTabProps) {
  const router = useRouter();

  const [filter, setFilter] = useState<
    'pending' | 'hot_lead' | 'question' | 'praise' | 'replied' | 'all'
  >('pending');
  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);

  // Estados de configuração de alertas e automação
  const [notifyMode, setNotifyMode] = useState<'leads_questions' | 'all' | 'none'>(
    settings.whatsappNotifyMode
  );
  const [notifyPhone, setNotifyPhone] = useState(settings.whatsappNotifyPhone);
  const [autoReplyPraise, setAutoReplyPraise] = useState(settings.autoReplyPraise);
  const [defaultToneId, setDefaultToneId] = useState(settings.defaultToneId);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Rascunhos editáveis de resposta por interação
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [selectedTones, setSelectedTones] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    setReplyDrafts((prev) => {
      const next = { ...prev };
      for (const it of interactions) {
        if (next[it.id] === undefined) {
          next[it.id] = it.aiSuggestedReply || '';
        }
      }
      return next;
    });
  }, [interactions]);

  const pendingList = interactions.filter((i) => i.status === 'pending');
  const hotLeadsList = interactions.filter(
    (i) => i.category === 'hot_lead' && i.status !== 'ignored'
  );
  const questionsList = interactions.filter(
    (i) => i.category === 'question' && i.status === 'pending'
  );
  const repliedList = interactions.filter((i) => i.status === 'replied');

  const visibleInteractions = interactions.filter((it) => {
    if (filter === 'pending') return it.status === 'pending';
    if (filter === 'hot_lead') return it.category === 'hot_lead' && it.status !== 'ignored';
    if (filter === 'question') return it.category === 'question' && it.status !== 'ignored';
    if (filter === 'praise') return it.category === 'praise' && it.status !== 'ignored';
    if (filter === 'replied') return it.status === 'replied';
    return true;
  });

  async function handleSyncNow() {
    if (!isConnected) {
      onGoToConnect();
      return;
    }
    setIsSyncing(true);
    setBanner(null);
    try {
      const res = await syncSocialInteractionsAction();
      if (res.error) {
        setBanner({ type: 'error', text: res.error });
      } else if (res.newCount === 0) {
        setBanner({
          type: 'info',
          text: 'Tudo em dia! Nenhum comentário ou mensagem nova encontrada desde a última verificação.',
        });
      } else {
        setBanner({
          type: 'success',
          text: `${res.newCount} nova(s) interação(ões) importada(s) e analisada(s) pela IA!${
            res.alertsSentCount > 0
              ? ` (${res.alertsSentCount} alerta(s) enviado(s) no seu WhatsApp).`
              : ''
          }`,
        });
      }
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao buscar interações na Meta.',
      });
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleSimulateTest() {
    setIsSimulating(true);
    setBanner(null);
    try {
      const res = await simulateIncomingInteractionAction({});
      setFilter('pending');
      setBanner({
        type: 'success',
        text: res.alertSent
          ? 'Comentário de demonstração criado, analisado pela IA e alerta de teste disparado no seu WhatsApp!'
          : 'Comentário de demonstração criado e analisado pela IA! Confira o card abaixo para testar a edição e resposta.',
      });
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao criar simulação.',
      });
    } finally {
      setIsSimulating(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingSettings(true);
    setBanner(null);
    try {
      await saveInteractionAutomationSettingsAction({
        whatsappNotifyMode: notifyMode,
        whatsappNotifyPhone: notifyPhone,
        autoReplyPraise,
        defaultToneId,
      });
      setBanner({
        type: 'success',
        text: 'Preferências de alertas no WhatsApp e automação salvas com sucesso!',
      });
      setShowSettingsPanel(false);
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao salvar preferências.',
      });
    } finally {
      setIsSavingSettings(false);
    }
  }

  async function handleSendReply(it: SocialInteractionItem) {
    const text = (replyDrafts[it.id] ?? it.aiSuggestedReply ?? '').trim();
    if (!text) {
      setBanner({ type: 'error', text: 'Digite o texto da resposta antes de enviar.' });
      return;
    }

    setBusyId(it.id);
    setBanner(null);
    try {
      const res = await replyToInteractionAction({
        interactionId: it.id,
        replyText: text,
      });
      if (!res.success) {
        setBanner({
          type: 'error',
          text: res.error || 'Não foi possível enviar a resposta.',
        });
      } else {
        setBanner({
          type: 'success',
          text: it.isSimulation
            ? 'Simulação marcada como respondida com sucesso!'
            : `Resposta publicada para ${it.authorName} no ${
                it.platform === 'instagram' ? 'Instagram' : 'Facebook'
              }!`,
        });
        router.refresh();
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erro ao enviar resposta.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRegenerateWithTone(it: SocialInteractionItem) {
    setBusyId(it.id);
    setBanner(null);
    try {
      const chosenTone = selectedTones[it.id] || defaultToneId || undefined;
      const res = await regenerateInteractionReplyAction({
        interactionId: it.id,
        toneId: chosenTone,
      });
      setReplyDrafts((prev) => ({ ...prev, [it.id]: res.suggestedReply }));
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao regerar sugestão com IA.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleConvertLead(it: SocialInteractionItem) {
    setBusyId(it.id);
    setBanner(null);
    try {
      await convertInteractionToLeadAction({ interactionId: it.id });
      setBanner({
        type: 'success',
        text: `${it.authorName} foi adicionado(a) na coluna "Novos Leads" em Captação & Funil!`,
      });
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao enviar contato para o Funil.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleIgnore(id: string) {
    setBusyId(id);
    try {
      await ignoreInteractionAction(id);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    try {
      await deleteInteractionAction(id);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* BARRA SUPERIOR DE KPIs E AÇÕES */}
      <div className="bg-white rounded-3xl border border-[#E8E5DF] p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#222924] flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-[#1F4D36]" />
              Central Inteligente de Comentários & Directs — {tenantName}
            </h2>
            <p className="text-xs text-[#6B726B]">
              A IA monitora comentários e mensagens (inclusive de posts feitos pelo celular ou anúncios), avisa você no WhatsApp e já deixa a resposta pronta.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSettingsPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition ${
                showSettingsPanel
                  ? 'border-[#1F4D36] bg-[#EBF3ED] text-[#1F4D36]'
                  : 'border-[#D8D3C8] bg-white text-[#222924] hover:bg-[#F6F4EF]'
              }`}
            >
              <Bell className="w-3.5 h-3.5 text-[#1F4D36]" />
              Alertas WhatsApp & Automação
            </button>

            <button
              type="button"
              disabled={isSimulating}
              onClick={handleSimulateTest}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8D3C8] bg-[#FBF9F5] text-[#222924] text-xs font-bold hover:bg-[#EFECE4] disabled:opacity-60"
              title="Cria um comentário fictício de paciente para você testar a IA e o alerta no WhatsApp"
            >
              <FlaskConical className="w-3.5 h-3.5 text-[#1F4D36]" />
              {isSimulating ? 'Simulando...' : 'Testar Triagem & Alerta'}
            </button>

            <button
              type="button"
              disabled={isSyncing}
              onClick={handleSyncNow}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] shadow-sm disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Buscando na Meta...' : 'Buscar Novas Interações'}
            </button>
          </div>
        </div>

        {/* PAINEL DE CONFIGURAÇÃO DE ALERTAS WHATSAPP E RESPOSTA AUTOMÁTICA */}
        {showSettingsPanel && (
          <form
            onSubmit={handleSaveSettings}
            className="p-5 rounded-2xl bg-[#FBF9F5] border border-[#DCE5DE] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#1F4D36] flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" />
                Como este consultório deseja ser avisado e responder?
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Me avisar no WhatsApp quando chegar:
                </label>
                <select
                  value={notifyMode}
                  onChange={(e) =>
                    setNotifyMode(e.target.value as 'leads_questions' | 'all' | 'none')
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold bg-white"
                >
                  <option value="leads_questions">
                    Apenas Leads Quentes e Dúvidas (Recomendado)
                  </option>
                  <option value="all">Qualquer novo comentário ou Direct</option>
                  <option value="none">Não enviar alertas no WhatsApp</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  WhatsApp para receber os alertas:
                </label>
                <input
                  type="text"
                  value={notifyPhone}
                  onChange={(e) => setNotifyPhone(e.target.value)}
                  placeholder="Ex: 19999999999"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Tom Padrão das Respostas Sugeridas:
                </label>
                <select
                  value={defaultToneId}
                  onChange={(e) => setDefaultToneId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold bg-white"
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
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E8E5DF]">
              <label className="inline-flex items-center gap-2 text-xs text-[#222924] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoReplyPraise}
                  onChange={(e) => setAutoReplyPraise(e.target.checked)}
                  className="rounded border-gray-300 text-[#1F4D36] focus:ring-[#1F4D36]"
                />
                <span>
                  <strong>Auto-responder elogios simples:</strong> responde agradecimentos automaticamente e mantém <strong>aprovação manual</strong> para Leads e Dúvidas.
                </span>
              </label>

              <button
                type="submit"
                disabled={isSavingSettings}
                className="px-4 py-2 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] disabled:opacity-60"
              >
                {isSavingSettings ? 'Salvando...' : 'Salvar Preferências'}
              </button>
            </div>

            <div className="p-3 rounded-xl bg-white border border-[#E8E5DF] text-[11px] text-[#6B726B] space-y-1">
              <p>
                <strong>Nota sobre permissões da Meta para responder comentários:</strong> se quiser que o botão <em>Responder no Instagram</em> envie direto pela API, confira se no seu App Meta (em <em>Gerenciar mensagens e conteúdo no Instagram</em>) a permissão <code className="px-1 py-0.5 rounded bg-[#F6F4EF]">instagram_manage_comments</code> também está marcada em <em>Adicionar</em>.
              </p>
              <p>
                <strong>Webhook em Tempo Real (Opcional):</strong> além da checagem automática a cada 5 min pelo Cron, você também pode apontar o Webhook do App Meta para{' '}
                <code className="text-[#1F4D36] font-semibold">
                  https://bem.edulara.com.br/api/social/webhook
                </code>{' '}
                (Verify Token: <code className="font-mono">bem_meta_webhook_verify_2026</code>).
              </p>
            </div>
          </form>
        )}

        {/* BANNER DE RETORNO */}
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

        {/* CARDS RESUMO */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setFilter('pending')}
            className={`p-4 rounded-2xl border text-left transition ${
              filter === 'pending'
                ? 'bg-[#EBF3ED]/70 border-[#1F4D36]'
                : 'bg-[#FBF9F5] border-[#E8E5DF] hover:border-[#1F4D36]'
            }`}
          >
            <p className="text-xs font-semibold text-[#6B726B]">Aguardando Resposta</p>
            <p className="text-2xl font-bold text-[#222924] mt-1">{pendingList.length}</p>
          </button>

          <button
            type="button"
            onClick={() => setFilter('hot_lead')}
            className={`p-4 rounded-2xl border text-left transition ${
              filter === 'hot_lead'
                ? 'bg-amber-50 border-amber-400'
                : 'bg-[#FBF9F5] border-[#E8E5DF] hover:border-amber-400'
            }`}
          >
            <p className="text-xs font-semibold text-amber-900 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-amber-600" /> Potenciais Pacientes
            </p>
            <p className="text-2xl font-bold text-amber-900 mt-1">{hotLeadsList.length}</p>
          </button>

          <button
            type="button"
            onClick={() => setFilter('question')}
            className={`p-4 rounded-2xl border text-left transition ${
              filter === 'question'
                ? 'bg-sky-50 border-sky-400'
                : 'bg-[#FBF9F5] border-[#E8E5DF] hover:border-sky-400'
            }`}
          >
            <p className="text-xs font-semibold text-sky-900 flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5 text-sky-600" /> Dúvidas Pendentes
            </p>
            <p className="text-2xl font-bold text-sky-900 mt-1">{questionsList.length}</p>
          </button>

          <button
            type="button"
            onClick={() => setFilter('replied')}
            className={`p-4 rounded-2xl border text-left transition ${
              filter === 'replied'
                ? 'bg-emerald-50 border-emerald-400'
                : 'bg-[#FBF9F5] border-[#E8E5DF] hover:border-emerald-400'
            }`}
          >
            <p className="text-xs font-semibold text-emerald-900 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Respondidas
            </p>
            <p className="text-2xl font-bold text-emerald-900 mt-1">{repliedList.length}</p>
          </button>
        </div>

        {/* PÍLULAS DE FILTRO */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['pending', `Pendentes (${pendingList.length})`],
              ['hot_lead', `🔥 Potenciais Pacientes (${hotLeadsList.length})`],
              ['question', '💬 Dúvidas'],
              ['praise', '💚 Elogios'],
              ['replied', `Respondidas (${repliedList.length})`],
              ['all', `Todas (${interactions.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                filter === key
                  ? 'bg-[#1F4D36] text-white'
                  : 'bg-[#F6F4EF] text-[#525A54] hover:bg-[#EAE6DD]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* LISTA DE INTERAÇÕES */}
        {visibleInteractions.length === 0 ? (
          <div className="text-center py-12 bg-[#FBF9F5] rounded-2xl border border-dashed border-[#D8D3C8] space-y-3">
            <MessageCircle className="w-8 h-8 text-[#6B726B] mx-auto" />
            <p className="text-sm font-bold text-[#222924]">
              Nenhuma interação encontrada neste filtro
            </p>
            <p className="text-xs text-[#6B726B] max-w-md mx-auto">
              Clique em <strong>Buscar Novas Interações</strong> para importar comentários recentes do seu Instagram/Facebook, ou clique em <strong>Testar Triagem & Alerta</strong> para ver uma simulação completa agora.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleInteractions.map((it) => {
              const isBusy = busyId === it.id;
              const currentDraft = replyDrafts[it.id] ?? it.aiSuggestedReply ?? '';

              return (
                <div
                  key={it.id}
                  className={`p-5 rounded-2xl border space-y-3.5 transition ${
                    it.category === 'hot_lead' && it.status === 'pending'
                      ? 'bg-amber-50/40 border-amber-300 shadow-sm'
                      : 'bg-[#FBF9F5]/60 border-[#E8E5DF]'
                  }`}
                >
                  {/* LINHA SUPERIOR: METADADOS + CLASSIFICAÇÃO IA */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          it.platform === 'instagram'
                            ? 'bg-pink-100 text-pink-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {it.platform === 'instagram' ? 'IG' : 'FB'} •{' '}
                        {it.interactionType === 'dm' ? 'Direct' : 'Comentário'}
                      </span>

                      <span className="text-sm font-bold text-[#222924]">{it.authorName}</span>

                      <span className="text-[11px] text-[#6B726B]">• {it.interactionDisplay}</span>

                      {it.isSimulation && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                          Simulação de Teste
                        </span>
                      )}

                      {it.category === 'hot_lead' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-950">
                          <Flame className="w-3 h-3" /> Potencial Paciente
                        </span>
                      )}
                      {it.category === 'question' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-900">
                          <HelpCircle className="w-3 h-3" /> Dúvida
                        </span>
                      )}
                      {it.category === 'praise' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900">
                          <Heart className="w-3 h-3" /> Elogio / Apoio
                        </span>
                      )}
                      {it.category === 'spam' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-200 text-gray-700">
                          <ShieldAlert className="w-3 h-3" /> Spam
                        </span>
                      )}

                      {it.whatsappAlertSent && (
                        <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          ✓ Avisado no WhatsApp
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {it.mediaPermalink && (
                        <a
                          href={it.mediaPermalink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1F4D36] hover:underline"
                        >
                          Ver Post <ExternalLink className="w-3 h-3" />
                        </a>
                      )}

                      {it.leadId ? (
                        <Link
                          href="/captacao"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 text-[11px] font-bold"
                        >
                          ✓ No Funil de Captação →
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleConvertLead(it)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#D8D3C8] text-[#222924] text-[11px] font-bold hover:border-[#1F4D36]"
                          title="Salvar este seguidor como Novo Lead em Captação & Funil"
                        >
                          <UserPlus className="w-3 h-3 text-[#1F4D36]" />
                          Enviar ao Funil
                        </button>
                      )}
                    </div>
                  </div>

                  {/* MENSAGEM DO SEGUIDOR E CONTEXTO DO POST */}
                  <div className="p-3.5 rounded-xl bg-white border border-[#E8E5DF] space-y-1.5">
                    <p className="text-xs font-medium text-[#222924] leading-relaxed">
                      “{it.content}”
                    </p>
                    {it.mediaCaptionExcerpt && (
                      <p className="text-[11px] text-[#6B726B] truncate">
                        Post referente: <em>{it.mediaCaptionExcerpt}</em>
                      </p>
                    )}
                  </div>

                  {/* DIAGNÓSTICO DO AGENTE B.E.M. */}
                  {it.aiAnalysis && (
                    <p className="text-[11px] text-[#1F4D36] font-medium flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        <strong>Leitura da IA:</strong> {it.aiAnalysis}
                      </span>
                    </p>
                  )}

                  {/* SE JÁ FOI RESPONDIDA */}
                  {it.status === 'replied' ? (
                    <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold uppercase text-emerald-800">
                          ✓ Sua Resposta Publicada:
                        </span>
                        <p className="text-xs text-emerald-950">{it.replyText}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDelete(it.id)}
                        className="p-1.5 text-gray-400 hover:text-red-600"
                        title="Remover do histórico"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    /* CAIXA DE SUGESTÃO E DISPARO EM 1 CLIQUE */
                    <div className="space-y-2.5 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-[11px] font-bold text-[#525A54]">
                          Resposta Sugerida pela IA (edite livremente antes de enviar):
                        </label>

                        <div className="flex items-center gap-1.5">
                          <select
                            value={selectedTones[it.id] || defaultToneId || ''}
                            onChange={(e) =>
                              setSelectedTones((prev) => ({
                                ...prev,
                                [it.id]: e.target.value,
                              }))
                            }
                            className="px-2.5 py-1 rounded-lg border border-[#D8D3C8] text-[11px] bg-white"
                          >
                            {tonePresets.map((t) => (
                              <option key={t.id} value={t.id}>
                                Tom: {t.name}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRegenerateWithTone(it)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EBF3ED] text-[#1F4D36] text-[11px] font-bold hover:bg-[#dcebe0] disabled:opacity-50"
                          >
                            <Sparkles className="w-3 h-3" />
                            Regerar
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={3}
                        value={currentDraft}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [it.id]: e.target.value }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D3C8] text-xs bg-white leading-relaxed focus:outline-none focus:border-[#1F4D36]"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(currentDraft);
                              setCopiedId(it.id);
                              setTimeout(() => setCopiedId(null), 2000);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#D8D3C8] bg-white text-[#222924] text-xs font-semibold hover:bg-[#F6F4EF]"
                          >
                            {copiedId === it.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-700" /> Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" /> Copiar Texto
                              </>
                            )}
                          </button>

                          {it.status !== 'ignored' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleIgnore(it.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#6B726B] hover:bg-gray-100"
                            >
                              <Archive className="w-3.5 h-3.5" />
                              Arquivar
                            </button>
                          )}

                          {it.isSimulation && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(it.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Excluir Teste
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSendReply(it)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] shadow-sm disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {isBusy
                            ? 'Enviando...'
                            : it.isSimulation
                            ? 'Confirmar Resposta (Simulação)'
                            : `Responder no ${
                                it.platform === 'instagram' ? 'Instagram' : 'Facebook'
                              }`}
                        </button>
                      </div>
                    </div>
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
