'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Users,
  Sparkles,
  MessageCircle,
  Check,
  ExternalLink,
  Copy,
  UserPlus,
  X,
  Phone,
  Clock,
  Plus,
  Upload,
  Send,
  Snowflake,
  Zap,
  Trash2,
  AlertTriangle,
  RefreshCw,
  Edit3,
} from 'lucide-react';
import {
  updateLeadStageAction,
  updateLeadDetailsAction,
  convertLeadToPatientAction,
  createManualLeadAction,
  importBulkLeadsAction,
  deleteLeadAction,
  generateSmartLeadMessageAction,
  sendDirectLeadWhatsAppAction,
  markLeadManualWhatsAppOpenedAction,
  enqueueBulkReactivationAction,
  cancelReactivationQueueAction,
} from './actions';
import type { ReactivationAngle } from '@/lib/leads/reactivation';

export interface LeadItem {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  demand?: string | null;
  notes?: string | null;
  preferredTime?: string | null;
  modality: string;
  stage: string;
  source: string;
  createdAt: string;
  lastContactedDisplay?: string | null;
  reactivationStatus?: 'idle' | 'queued' | 'sent' | 'failed';
  reactivationScheduledDisplay?: string | null;
  reactivationMessage?: string | null;
  reactivationError?: string | null;
}

const STAGES = [
  {
    id: 'cold_lead',
    label: 'Contatos Esfriados',
    dotColor: 'bg-sky-500',
    badgeColor: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    id: 'new_lead',
    label: 'Novos Contatos',
    dotColor: 'bg-blue-600',
    badgeColor: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  {
    id: 'contacted',
    label: 'Contato Realizado',
    dotColor: 'bg-amber-500',
    badgeColor: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    id: 'scheduled',
    label: 'Sessão Agendada',
    dotColor: 'bg-purple-600',
    badgeColor: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  {
    id: 'converted',
    label: 'Pacientes Ativos',
    dotColor: 'bg-emerald-600',
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
];

function countPreviewValidLines(rawText: string): number {
  return String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((line) => {
      if (!line) return false;
      const digits = line.replace(/\D/g, '');
      return digits.length >= 10;
    }).length;
}

export function CaptacaoView({
  leads,
  publicUrl,
  whatsappConnected,
  tonePresets,
}: {
  leads: LeadItem[];
  publicUrl: string;
  whatsappConnected: boolean;
  tonePresets: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();

  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [copiedLink, setCopiedLink] = useState(false);
  const [showLostLeads, setShowLostLeads] = useState(false);

  // =========================================================================
  // MODAL 1: CADASTRO RÁPIDO INDIVIDUAL (NOME + CELULAR)
  // =========================================================================
  const [showAddModal, setShowAddModal] = useState(false);
  const [newLeadName, setNewLeadName] = useState('');
  const [newLeadPhone, setNewLeadPhone] = useState('');
  const [newLeadDemand, setNewLeadDemand] = useState('');
  const [newLeadStage, setNewLeadStage] = useState<'cold_lead' | 'new_lead'>('cold_lead');
  const [isSavingSingle, setIsSavingSingle] = useState(false);

  // =========================================================================
  // MODAL 2: IMPORTAÇÃO EM LOTE (COLAR LISTA OU CSV)
  // =========================================================================
  const [showImportModal, setShowImportModal] = useState(false);
  const [bulkRawText, setBulkRawText] = useState('');
  const [bulkTargetStage, setBulkTargetStage] = useState<'cold_lead' | 'new_lead'>('cold_lead');
  const [isImporting, setIsImporting] = useState(false);

  // =========================================================================
  // MODAL 3: RETOMADA INDIVIDUAL COM IA & DISPARO WHATSAPP
  // =========================================================================
  const [selectedLead, setSelectedLead] = useState<LeadItem | null>(null);
  const [angle, setAngle] = useState<ReactivationAngle>('warm_checkin');
  const [toneId, setToneId] = useState<string>(tonePresets[0]?.id || '');
  const [aiMessage, setAiMessage] = useState<string>('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isSendingDirect, setIsSendingDirect] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  // =========================================================================
  // MODAL 4: CAMPANHA DE RETOMADA EM LOTE (FILA SEGURA ANTI-BLOQUEIO)
  // =========================================================================
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [batchAngle, setBatchAngle] = useState<ReactivationAngle>('warm_checkin');
  const [batchToneId, setBatchToneId] = useState<string>(tonePresets[0]?.id || '');
  const [intervalMinutes, setIntervalMinutes] = useState('4');
  const [isQueueingBatch, setIsQueueingBatch] = useState(false);

  // =========================================================================
  // MODAL 5: EDIÇÃO COMPLETA DE UM LEAD EXISTENTE
  // =========================================================================
  const [editingLead, setEditingLead] = useState<LeadItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editDemand, setEditDemand] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editModality, setEditModality] = useState('online');
  const [editPreferredTime, setEditPreferredTime] = useState('');
  const [editStage, setEditStage] = useState('cold_lead');
  const [editSource, setEditSource] = useState('whatsapp_antigo');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const queuedLeads = useMemo(
    () => leads.filter((l) => l.reactivationStatus === 'queued'),
    [leads]
  );
  const coldLeads = useMemo(
    () => leads.filter((l) => l.stage === 'cold_lead' && l.reactivationStatus !== 'queued'),
    [leads]
  );
  const lostLeads = useMemo(() => leads.filter((l) => l.stage === 'lost'), [leads]);
  const previewBulkCount = useMemo(() => countPreviewValidLines(bulkRawText), [bulkRawText]);

  // Monitora e avança automaticamente a Fila Segura enquanto a tela estiver aberta
  useEffect(() => {
    if (queuedLeads.length === 0) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch('/api/leads/process-queue', { method: 'POST' });
        const data = await res.json();
        if (data?.sentCount > 0 || data?.failedCount > 0) {
          router.refresh();
        }
      } catch {
        // silencioso
      }
    }, 45000);

    return () => clearInterval(timer);
  }, [queuedLeads.length, router]);

  // =========================================================================
  // HANDLERS DE INCLUSÃO E IMPORTAÇÃO
  // =========================================================================
  async function handleCreateSingleLead(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingSingle(true);
    setBanner(null);
    try {
      await createManualLeadAction({
        name: newLeadName,
        phone: newLeadPhone,
        demand: newLeadDemand,
        stage: newLeadStage,
      });
      setNewLeadName('');
      setNewLeadPhone('');
      setNewLeadDemand('');
      setShowAddModal(false);
      setBanner({
        type: 'success',
        text: 'Contato adicionado com sucesso ao Funil!',
      });
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao adicionar contato.',
      });
    } finally {
      setIsSavingSingle(false);
    }
  }

  function handleCsvFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setBulkRawText((prev) => (prev ? `${prev}\n${content}` : content));
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  }

  async function handleConfirmImport(e: React.FormEvent) {
    e.preventDefault();
    setIsImporting(true);
    setBanner(null);
    try {
      const res = await importBulkLeadsAction({
        rawText: bulkRawText,
        targetStage: bulkTargetStage,
      });
      setBulkRawText('');
      setShowImportModal(false);
      setBanner({
        type: 'success',
        text: `${res.importedCount} contato(s) importado(s) com sucesso para "${
          bulkTargetStage === 'cold_lead' ? 'Contatos Esfriados' : 'Novos Contatos'
        }"!${
          res.skippedDuplicates > 0
            ? ` (${res.skippedDuplicates} número(s) repetido(s) ignorado(s)).`
            : ''
        }`,
      });
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao importar lista.',
      });
    } finally {
      setIsImporting(false);
    }
  }

  function openEditModal(lead: LeadItem) {
    setEditingLead(lead);
    setEditName(lead.name || '');
    setEditPhone(lead.phone || '');
    setEditEmail(lead.email || '');
    setEditDemand(lead.demand || '');
    setEditNotes(lead.notes || '');
    setEditModality(lead.modality || 'online');
    setEditPreferredTime(lead.preferredTime || '');
    setEditStage(lead.stage || 'cold_lead');
    setEditSource(lead.source || 'whatsapp_antigo');
  }

  async function handleSaveLeadEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingLead) return;

    setIsSavingEdit(true);
    setBanner(null);
    try {
      await updateLeadDetailsAction({
        leadId: editingLead.id,
        name: editName,
        phone: editPhone,
        email: editEmail,
        demand: editDemand,
        notes: editNotes,
        modality: editModality,
        preferredTime: editPreferredTime,
        stage: editStage,
        source: editSource,
      });
      setEditingLead(null);
      setBanner({
        type: 'success',
        text: `Dados e anotações de "${editName}" atualizados com sucesso!`,
      });
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao salvar alterações do lead.',
      });
    } finally {
      setIsSavingEdit(false);
    }
  }

  // =========================================================================
  // HANDLERS DE MENSAGEM IA & RETOMADA INDIVIDUAL
  // =========================================================================
  async function generateForLead(
    lead: LeadItem,
    chosenAngle: ReactivationAngle,
    chosenToneId: string
  ) {
    setIsGeneratingAi(true);
    try {
      const combinedContext = [lead.demand, lead.notes].filter(Boolean).join(' | ');
      const msg = await generateSmartLeadMessageAction({
        leadName: lead.name,
        demand: combinedContext || null,
        modality: lead.modality,
        angle: chosenAngle,
        toneId: chosenToneId || undefined,
      });
      setAiMessage(msg);
    } catch {
      const firstName = lead.name.split(' ')[0];
      setAiMessage(
        `Olá, ${firstName}! Tudo bem por aí?\n\nLembrei da nossa conversa um tempo atrás e passei para saber como você tem se sentido ultimamente. Se sentir que posso te ajudar neste momento, é só me chamar!`
      );
    } finally {
      setIsGeneratingAi(false);
    }
  }

  function handleOpenAiModal(lead: LeadItem) {
    const defaultAngle: ReactivationAngle =
      lead.stage === 'cold_lead' || lead.stage === 'lost'
        ? 'warm_checkin'
        : lead.stage === 'new_lead'
        ? 'first_contact'
        : 'schedule_opening';

    setSelectedLead(lead);
    setAngle(defaultAngle);
    if (lead.reactivationMessage && lead.reactivationStatus === 'queued') {
      setAiMessage(lead.reactivationMessage);
    } else {
      setAiMessage('');
      generateForLead(lead, defaultAngle, toneId);
    }
  }

  async function handleSendViaConnectedWhatsApp() {
    if (!selectedLead || !aiMessage.trim()) return;
    setIsSendingDirect(true);
    setBanner(null);
    try {
      const res = await sendDirectLeadWhatsAppAction({
        leadId: selectedLead.id,
        message: aiMessage,
      });
      if (!res.success) {
        setBanner({ type: 'error', text: res.error || 'Falha no envio via Evolution API.' });
      } else {
        setBanner({
          type: 'success',
          text: `Mensagem enviada para ${selectedLead.name} pelo seu WhatsApp conectado! O card foi movido para "Contato Realizado".`,
        });
        setSelectedLead(null);
        router.refresh();
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erro ao enviar WhatsApp.' });
    } finally {
      setIsSendingDirect(false);
    }
  }

  async function openWhatsAppWebManual() {
    if (!selectedLead) return;
    const cleanPhone = selectedLead.phone.replace(/\D/g, '');
    const phoneWithDDI = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`;
    const url = `https://wa.me/${phoneWithDDI}?text=${encodeURIComponent(aiMessage)}`;
    window.open(url, '_blank');
    await markLeadManualWhatsAppOpenedAction(selectedLead.id, aiMessage);
    setSelectedLead(null);
    router.refresh();
  }

  // =========================================================================
  // HANDLERS DE FILA EM LOTE ANTI-BLOQUEIO
  // =========================================================================
  function openBatchModal() {
    const firstTen = coldLeads.slice(0, 10).map((l) => l.id);
    setSelectedBatchIds(firstTen);
    setShowBatchModal(true);
  }

  function toggleBatchId(id: string) {
    setSelectedBatchIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleConfirmBatchQueue(e: React.FormEvent) {
    e.preventDefault();
    if (selectedBatchIds.length === 0) return;

    setIsQueueingBatch(true);
    setBanner(null);
    try {
      const res = await enqueueBulkReactivationAction({
        leadIds: selectedBatchIds,
        angle: batchAngle,
        toneId: batchToneId || undefined,
        intervalMinutes: Number(intervalMinutes || 4),
      });
      setShowBatchModal(false);
      setBanner({
        type: 'success',
        text: `${res.queuedCount} contato(s) preparados pela IA e colocados na Fila Segura! O 1º envio já foi iniciado e os demais sairão automaticamente a cada ${intervalMinutes} minutos.`,
      });
      router.refresh();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Erro ao enfileirar retomada em lote.',
      });
    } finally {
      setIsQueueingBatch(false);
    }
  }

  async function handleCancelQueue() {
    if (!window.confirm('Cancelar os envios restantes da fila de retomada?')) return;
    await cancelReactivationQueueAction();
    setBanner({ type: 'info', text: 'Fila de retomada cancelada.' });
    router.refresh();
  }

  async function handleMoveStage(id: string, stage: string) {
    await updateLeadStageAction(id, stage);
    router.refresh();
  }

  async function handleConvertToPatient(id: string) {
    if (
      window.confirm(
        'Deseja transformar este interessado em um Paciente oficial na sua lista de Pacientes & Prontuário?'
      )
    ) {
      await convertLeadToPatientAction(id);
      router.refresh();
    }
  }

  async function handleDeleteLead(lead: LeadItem) {
    if (!window.confirm(`Remover "${lead.name}" da lista de leads?`)) return;
    await deleteLeadAction(lead.id);
    router.refresh();
  }

  const copyPublicUrl = () => {
    navigator.clipboard.writeText(publicUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 3000);
  };

  const copyAiMessage = () => {
    navigator.clipboard.writeText(aiMessage);
    setCopiedMessage(true);
    setTimeout(() => setCopiedMessage(false), 2500);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* TOPO: TÍTULO + BOTÕES DE INCLUSÃO RÁPIDA, IMPORTAÇÃO E RETOMADA EM LOTE */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#E8E5DF] shadow-sm">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EBF3ED] text-[#1F4D36] text-xs font-bold">
              <Users className="w-3.5 h-3.5" />
              Captação, Retomada & Funil de Leads
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                whatsappConnected
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {whatsappConnected
                ? '● WhatsApp Conectado para Envio Direto'
                : '○ WhatsApp Desconectado (Envio via WhatsApp Web)'}
            </span>
          </div>
          <h1 className="text-xl font-bold text-[#222924]">
            Gestão de Interessados & Retomada Inteligente via WhatsApp
          </h1>
          <p className="text-xs text-[#6B726B] mt-0.5">
            Cadastre ou importe contatos antigos que esfriaram (apenas Nome + Celular) sem misturar com seus Pacientes e retome com IA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Adicionar Lead
          </button>

          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8D3C8] bg-[#FBF9F5] text-[#222924] text-xs font-bold hover:bg-white transition"
          >
            <Upload className="w-3.5 h-3.5 text-[#1F4D36]" />
            Importar Lista (Colar / CSV)
          </button>

          <button
            type="button"
            onClick={openBatchModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-700 text-white text-xs font-bold hover:bg-sky-800 shadow-sm transition"
          >
            <Zap className="w-3.5 h-3.5" />
            Retomar em Lote ({coldLeads.length})
          </button>

          <button
            type="button"
            onClick={copyPublicUrl}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E8E5DF] bg-white text-xs font-semibold text-[#525A54] hover:bg-[#F6F4EF]"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedLink ? 'Copiado!' : 'Link Público'}
          </button>
        </div>
      </div>

      {/* BANNER DE FEEDBACK */}
      {banner && (
        <div
          className={`p-4 rounded-2xl border text-xs font-medium flex items-center justify-between gap-3 ${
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

      {/* PAINEL AO VIVO DA FILA SEGURA DE RETOMADA (QUANDO HÁ ITENS ENFILEIRADOS) */}
      {queuedLeads.length > 0 && (
        <div className="bg-sky-50/90 border border-sky-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-bold text-sky-950 flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-sky-700 animate-spin" />
              Fila Segura Anti-Bloqueio Ativa: {queuedLeads.length} mensagem(ns) programada(s) em cadência humana
            </p>
            <p className="text-[11px] text-sky-900">
              Próximos envios:{' '}
              {queuedLeads
                .slice(0, 4)
                .map(
                  (q) =>
                    `${q.name.split(' ')[0]} (${q.reactivationScheduledDisplay || 'em breve'})`
                )
                .join(' • ')}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                await fetch('/api/leads/process-queue', { method: 'POST' });
                router.refresh();
              }}
              className="px-3 py-1.5 rounded-xl bg-sky-700 text-white text-xs font-bold hover:bg-sky-800"
            >
              Verificar Fila Agora
            </button>
            <button
              type="button"
              onClick={handleCancelQueue}
              className="px-3 py-1.5 rounded-xl bg-white border border-sky-300 text-sky-900 text-xs font-semibold hover:bg-sky-100"
            >
              Cancelar Fila
            </button>
          </div>
        </div>
      )}

      {/* GRID DO FUNIL (5 COLUNAS INCLUINDO CONTATOS ESFRIADOS) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-start">
        {STAGES.map((stage) => {
          const stageLeads = leads.filter((l) => l.stage === stage.id);

          return (
            <div
              key={stage.id}
              className="bg-white/90 rounded-2xl border border-[#E8E5DF] shadow-sm p-4 flex flex-col space-y-3 min-h-[340px]"
            >
              <div className="flex items-center justify-between pb-2.5 border-b border-[#E8E5DF]">
                <div className="flex items-center gap-2">
                  {stage.id === 'cold_lead' ? (
                    <Snowflake className="w-3.5 h-3.5 text-sky-600" />
                  ) : (
                    <span className={`w-2.5 h-2.5 rounded-full ${stage.dotColor}`} />
                  )}
                  <h3 className="text-xs font-bold text-[#222924] uppercase tracking-wider">
                    {stage.label}
                  </h3>
                </div>
                <span className="text-xs font-bold text-[#6B726B] px-2 py-0.5 rounded-full bg-[#FBF9F5] border border-[#E8E5DF]">
                  {stageLeads.length}
                </span>
              </div>

              <div className="space-y-3">
                {stageLeads.length === 0 ? (
                  <p className="text-[11px] text-gray-400 text-center py-8">
                    {stage.id === 'cold_lead'
                      ? 'Clique em "Adicionar Lead" ou "Importar Lista" para trazer contatos antigos do WhatsApp.'
                      : 'Nenhum contato nesta etapa.'}
                  </p>
                ) : (
                  stageLeads.map((lead) => (
                    <div
                      key={lead.id}
                      className="bg-[#FBF9F5] hover:bg-white p-3.5 rounded-xl border border-[#E8E5DF] transition-all shadow-xs space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(lead)}
                          className="min-w-0 text-left group"
                          title="Clique para editar dados e inserir novas informações do lead"
                        >
                          <h4 className="font-bold text-sm text-[#222924] group-hover:text-[#1F4D36] group-hover:underline truncate">
                            {lead.name}
                          </h4>
                          <span className="text-[10px] text-[#6B726B]">
                            {lead.source === 'whatsapp_antigo'
                              ? 'WhatsApp Antigo'
                              : lead.source === 'instagram'
                              ? 'Instagram'
                              : lead.source === 'facebook'
                              ? 'Facebook'
                              : lead.source === 'indicacao'
                              ? 'Indicação'
                              : 'Página / Manual'}
                          </span>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(lead)}
                            className="p-1 text-gray-500 hover:text-[#1F4D36] rounded hover:bg-white"
                            title="Editar informações e anotações do lead"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLead(lead)}
                            className="p-1 text-gray-400 hover:text-red-600 rounded hover:bg-white"
                            title="Excluir lead"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {lead.demand && (
                        <p className="text-xs text-[#222924]/85 bg-white p-2 rounded-lg border border-[#E8E5DF]/70 line-clamp-2 italic">
                          “{lead.demand}”
                        </p>
                      )}

                      {lead.notes && (
                        <p className="text-[11px] text-[#525A54] bg-amber-50/60 p-2 rounded-lg border border-amber-200/70 line-clamp-2">
                          <strong>Nota:</strong> {lead.notes}
                        </p>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-[#6B726B]">
                        <span className="flex items-center gap-1 font-medium text-[#222924]">
                          <Phone className="w-3 h-3 text-gray-400" />
                          {lead.phone}
                        </span>
                        {lead.lastContactedDisplay && (
                          <span className="text-[10px] text-emerald-700 font-semibold">
                            Enviado {lead.lastContactedDisplay}
                          </span>
                        )}
                      </div>

                      {lead.reactivationStatus === 'queued' && (
                        <div className="px-2 py-1 rounded-lg bg-sky-100 text-sky-900 text-[10px] font-bold flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Na fila para {lead.reactivationScheduledDisplay || 'em breve'}
                        </div>
                      )}

                      {lead.reactivationStatus === 'failed' && lead.reactivationError && (
                        <div className="px-2 py-1 rounded-lg bg-red-50 text-red-800 text-[10px] flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span className="truncate">{lead.reactivationError}</span>
                        </div>
                      )}

                      <div className="pt-2 border-t border-[#E8E5DF]/70 flex flex-wrap items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenAiModal(lead)}
                          className="px-2.5 py-1 rounded-lg bg-[#EBF3ED] text-[#1F4D36] text-[11px] font-bold hover:bg-[#dceade] transition flex items-center gap-1"
                        >
                          <Sparkles className="w-3 h-3" />
                          {lead.stage === 'cold_lead' ? 'Retomar IA' : 'Mensagem IA'}
                        </button>

                        {lead.stage !== 'converted' ? (
                          <button
                            type="button"
                            onClick={() => handleConvertToPatient(lead.id)}
                            className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 transition flex items-center gap-1"
                            title="Transformar em Paciente oficial quando agendar"
                          >
                            <UserPlus className="w-3 h-3" />
                            Virar Paciente
                          </button>
                        ) : (
                          <span className="text-[10px] text-emerald-700 font-bold flex items-center gap-0.5">
                            <Check className="w-3 h-3" /> Paciente
                          </span>
                        )}

                        <select
                          value={lead.stage}
                          onChange={(e) => handleMoveStage(lead.id, e.target.value)}
                          className="w-full text-[10px] font-medium text-gray-600 bg-white border border-[#E8E5DF] rounded-md py-1 px-1.5 focus:outline-none"
                        >
                          <option value="cold_lead">❄️ Contato Esfriado (Retomada)</option>
                          <option value="new_lead">📥 Novo Contato</option>
                          <option value="contacted">💬 Contato Realizado</option>
                          <option value="scheduled">📅 Sessão Agendada</option>
                          <option value="converted">🌟 Paciente Convertido</option>
                          <option value="lost">⏸️ Não avançou / Arquivar</option>
                        </select>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* CONTATOS ARQUIVADOS (OPCIONAL) */}
      {lostLeads.length > 0 && (
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowLostLeads((v) => !v)}
            className="text-xs font-semibold text-[#6B726B] hover:text-[#222924] underline"
          >
            {showLostLeads
              ? 'Ocultar contatos arquivados'
              : `Mostrar contatos arquivados / não avançaram (${lostLeads.length})`}
          </button>

          {showLostLeads && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
              {lostLeads.map((l) => (
                <div
                  key={l.id}
                  className="p-3 rounded-xl bg-white border border-[#E8E5DF] flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-[#222924]">{l.name}</p>
                    <p className="text-[11px] text-[#6B726B]">{l.phone}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleMoveStage(l.id, 'cold_lead')}
                    className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 text-[11px] font-bold"
                  >
                    Mover p/ Retomada
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          MODAL 1: ADICIONAR LEAD RÁPIDO (SÓ NOME + CELULAR)
      ===================================================================== */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <form
            onSubmit={handleCreateSingleLead}
            className="bg-white w-full max-w-md rounded-3xl p-6 shadow-xl border border-[#E8E5DF] space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E8E5DF] pb-3">
              <div>
                <h3 className="font-bold text-base text-[#222924]">Adicionar Lead no Sistema</h3>
                <p className="text-[11px] text-[#6B726B]">
                  Fica separado como Lead (não entra como Paciente até fechar sessão).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Nome da Pessoa *
                </label>
                <input
                  type="text"
                  required
                  value={newLeadName}
                  onChange={(e) => setNewLeadName(e.target.value)}
                  placeholder="Ex: Juliana Mendes"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D3C8] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Celular / WhatsApp com DDD *
                </label>
                <input
                  type="text"
                  required
                  value={newLeadPhone}
                  onChange={(e) => setNewLeadPhone(e.target.value)}
                  placeholder="Ex: (19) 99999-8888"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D3C8] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Classificação Inicial
                </label>
                <select
                  value={newLeadStage}
                  onChange={(e) => setNewLeadStage(e.target.value as 'cold_lead' | 'new_lead')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D3C8] text-xs font-semibold bg-white"
                >
                  <option value="cold_lead">❄️ Contato Antigo / Esfriado (Para Retomar)</option>
                  <option value="new_lead">📥 Novo Contato Recente</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Lembra do assunto? (Opcional — ajuda a IA a personalizar)
                </label>
                <input
                  type="text"
                  value={newLeadDemand}
                  onChange={(e) => setNewLeadDemand(e.target.value)}
                  placeholder="Deixe em branco se só tiver o nome e o telefone"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D3C8] text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E5DF]">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-xl border border-[#E8E5DF] text-xs font-semibold text-[#6B726B]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingSingle}
                className="px-5 py-2 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] disabled:opacity-60"
              >
                {isSavingSingle ? 'Salvando...' : 'Salvar Lead'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: IMPORTAR LISTA EM LOTE (COLAR OU ARQUIVO CSV)
      ===================================================================== */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <form
            onSubmit={handleConfirmImport}
            className="bg-white w-full max-w-xl rounded-3xl p-6 shadow-xl border border-[#E8E5DF] space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E8E5DF] pb-3">
              <div>
                <h3 className="font-bold text-base text-[#222924]">
                  Importar Lista de Contatos do WhatsApp
                </h3>
                <p className="text-[11px] text-[#6B726B]">
                  Cole várias linhas de uma vez (um contato por linha) ou suba uma planilha CSV. Números repetidos são ignorados automaticamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FBF9F5] border border-[#D8D3C8] text-xs font-bold text-[#1F4D36] cursor-pointer hover:bg-[#EBF3ED]">
                <Upload className="w-3.5 h-3.5" />
                Carregar arquivo .CSV ou .TXT
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleCsvFileUpload}
                  className="hidden"
                />
              </label>

              <span className="text-xs font-bold text-[#1F4D36]">
                {previewBulkCount} contato(s) reconhecido(s)
              </span>
            </div>

            <textarea
              rows={8}
              value={bulkRawText}
              onChange={(e) => setBulkRawText(e.target.value)}
              placeholder={`Exemplos aceitos (um por linha):\nMaria Silva, 19 99999-8888\nCarlos Eduardo; (11) 98888-7777; perguntou sobre sessão online\nFernanda Costa - 19987654321`}
              className="w-full p-3.5 rounded-2xl border border-[#D8D3C8] text-xs font-mono bg-[#FBF9F5] leading-relaxed"
            />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-[#525A54]">Enviar para coluna:</label>
                <select
                  value={bulkTargetStage}
                  onChange={(e) =>
                    setBulkTargetStage(e.target.value as 'cold_lead' | 'new_lead')
                  }
                  className="px-3 py-1.5 rounded-xl border border-[#D8D3C8] text-xs font-semibold bg-white"
                >
                  <option value="cold_lead">❄️ Contatos Esfriados (Retomada)</option>
                  <option value="new_lead">📥 Novos Contatos</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#E8E5DF] text-xs font-semibold text-[#6B726B]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isImporting || previewBulkCount === 0}
                  className="px-5 py-2 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] disabled:opacity-50"
                >
                  {isImporting
                    ? 'Importando...'
                    : `Importar ${previewBulkCount} Contato(s)`}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: RETOMADA / ABORDAGEM INDIVIDUAL COM IA
      ===================================================================== */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="bg-white w-full max-w-xl rounded-3xl p-6 shadow-xl border border-[#E8E5DF] space-y-4">
            <div className="flex items-center justify-between border-b border-[#E8E5DF] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#EBF3ED] text-[#1F4D36] flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[#222924]">
                    Retomada / Mensagem Personalizada para {selectedLead.name}
                  </h3>
                  <p className="text-[11px] text-[#6B726B]">
                    WhatsApp: {selectedLead.phone}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedLead.demand && (
              <div className="p-3 rounded-xl bg-[#FBF9F5] border border-[#E8E5DF] text-xs">
                <strong className="text-[#1F4D36] block mb-0.5">Contexto anotado:</strong>
                <p className="text-[#222924]">{selectedLead.demand}</p>
              </div>
            )}

            {/* SELETORES DE ÂNGULO DE RETOMADA E TOM DE CONVERSA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Estilo da Abordagem
                </label>
                <select
                  value={angle}
                  onChange={(e) => {
                    const nextAngle = e.target.value as ReactivationAngle;
                    setAngle(nextAngle);
                    generateForLead(selectedLead, nextAngle, toneId);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold bg-white"
                >
                  <option value="warm_checkin">🌱 Reconexão Leve & Cuidado (Sem pressão)</option>
                  <option value="schedule_opening">📅 Abertura de Horários na Semana</option>
                  <option value="bem_insight">✨ Toque Bioenergético B.E.M.</option>
                  <option value="first_contact">👋 Primeiro Acolhimento (Novo)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Tom da Conversa
                </label>
                <select
                  value={toneId}
                  onChange={(e) => {
                    const nextTone = e.target.value;
                    setToneId(nextTone);
                    generateForLead(selectedLead, angle, nextTone);
                  }}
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

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-[#222924]">
                  {isGeneratingAi
                    ? 'A IA B.E.M. está redigindo a mensagem...'
                    : 'Mensagem pronta (você pode editar como preferir):'}
                </label>
                <button
                  type="button"
                  onClick={copyAiMessage}
                  className="text-xs text-[#1F4D36] font-bold flex items-center gap-1 hover:underline"
                >
                  <Copy className="w-3 h-3" />
                  {copiedMessage ? 'Copiado!' : 'Copiar'}
                </button>
              </div>

              <textarea
                value={aiMessage}
                onChange={(e) => setAiMessage(e.target.value)}
                rows={6}
                placeholder="Gerando sugestão acolhedora..."
                className="w-full p-3.5 rounded-xl border border-[#D8D3C8] bg-[#FBF9F5] text-xs text-[#222924] leading-relaxed focus:outline-none focus:border-[#1F4D36]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E8E5DF]">
              <button
                type="button"
                onClick={openWhatsAppWebManual}
                disabled={!aiMessage || isGeneratingAi}
                className="px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-bold hover:bg-emerald-100 disabled:opacity-50 flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Abrir no WhatsApp Web/App
              </button>

              <button
                type="button"
                onClick={handleSendViaConnectedWhatsApp}
                disabled={!aiMessage || isGeneratingAi || isSendingDirect}
                className="px-5 py-2.5 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
              >
                <Send className="w-3.5 h-3.5" />
                {isSendingDirect
                  ? 'Enviando agora...'
                  : 'Enviar Direto pelo WhatsApp Conectado'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 4: RETOMADA EM LOTE (FILA CADENCIADA ANTI-BLOQUEIO)
      ===================================================================== */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <form
            onSubmit={handleConfirmBatchQueue}
            className="bg-white w-full max-w-2xl rounded-3xl p-6 shadow-xl border border-[#E8E5DF] space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E8E5DF] pb-3">
              <div>
                <h3 className="font-bold text-base text-[#222924] flex items-center gap-2">
                  <Zap className="w-4 h-4 text-sky-700" />
                  Campanha de Retomada Segura em Lote (Anti-Bloqueio)
                </h3>
                <p className="text-[11px] text-[#6B726B]">
                  A IA escreve uma mensagem individual variada para cada pessoa e dispara respeitando intervalo humano (recomendado 10 a 15 contatos por dia).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Estilo da Retomada
                </label>
                <select
                  value={batchAngle}
                  onChange={(e) => setBatchAngle(e.target.value as ReactivationAngle)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold bg-white"
                >
                  <option value="warm_checkin">🌱 Reconexão Leve & Cuidado</option>
                  <option value="schedule_opening">📅 Abertura de Horários</option>
                  <option value="bem_insight">✨ Toque Bioenergético B.E.M.</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Tom da Conversa
                </label>
                <select
                  value={batchToneId}
                  onChange={(e) => setBatchToneId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold bg-white"
                >
                  {tonePresets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#525A54] mb-1">
                  Intervalo entre Pessoas
                </label>
                <select
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-bold bg-white"
                >
                  <option value="4">A cada 4 minutos (Seguro)</option>
                  <option value="6">A cada 6 minutos (Mais conservador)</option>
                  <option value="10">A cada 10 minutos</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#222924]">
                  Selecione os Contatos Esfriados ({selectedBatchIds.length} selecionados):
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedBatchIds(coldLeads.slice(0, 12).map((l) => l.id))
                    }
                    className="text-[11px] font-bold text-sky-700 hover:underline"
                  >
                    Selecionar próximos 12
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBatchIds([])}
                    className="text-[11px] text-[#6B726B] hover:underline"
                  >
                    Limpar
                  </button>
                </div>
              </div>

              {coldLeads.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#FBF9F5] border border-dashed border-[#D8D3C8] text-center text-xs text-[#6B726B]">
                  Não há contatos na coluna <strong>Contatos Esfriados</strong> no momento. Importe sua lista primeiro!
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto rounded-2xl border border-[#E8E5DF] divide-y divide-[#F0EDE6] bg-[#FBF9F5]">
                  {coldLeads.map((l) => (
                    <label
                      key={l.id}
                      className="flex items-center justify-between px-3.5 py-2.5 text-xs cursor-pointer hover:bg-white"
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedBatchIds.includes(l.id)}
                          onChange={() => toggleBatchId(l.id)}
                          className="rounded border-gray-300 text-[#1F4D36]"
                        />
                        <span className="font-bold text-[#222924]">{l.name}</span>
                        {l.demand && (
                          <span className="text-[11px] text-[#6B726B] truncate max-w-[200px]">
                            — {l.demand}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#6B726B] font-mono">{l.phone}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E8E5DF]">
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="px-4 py-2 rounded-xl border border-[#E8E5DF] text-xs font-semibold text-[#6B726B]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isQueueingBatch || selectedBatchIds.length === 0}
                className="px-5 py-2.5 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] disabled:opacity-50 flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {isQueueingBatch
                  ? 'Gerando mensagens com IA...'
                  : `Gerar & Iniciar Fila (${selectedBatchIds.length})`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 5: EDITAR INFORMAÇÕES E ANOTAÇÕES DO LEAD
      ===================================================================== */}
      {editingLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <form
            onSubmit={handleSaveLeadEdit}
            className="bg-white w-full max-w-xl rounded-3xl p-6 shadow-xl border border-[#E8E5DF] space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E8E5DF] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#EBF3ED] text-[#1F4D36] flex items-center justify-center">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-[#222924]">
                    Editar Dados e Informações do Lead
                  </h3>
                  <p className="text-[11px] text-[#6B726B]">
                    As informações salvas aqui também alimentam a IA nas próximas abordagens e seguem para o cadastro quando virar Paciente.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingLead(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Celular / WhatsApp com DDD *
                </label>
                <input
                  type="text"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  E-mail (Opcional)
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="exemplo@email.com"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#D8D3C8] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Etapa no Funil
                </label>
                <select
                  value={editStage}
                  onChange={(e) => setEditStage(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs font-semibold bg-white"
                >
                  <option value="cold_lead">❄️ Contato Esfriado (Retomada)</option>
                  <option value="new_lead">📥 Novo Contato</option>
                  <option value="contacted">💬 Contato Realizado</option>
                  <option value="scheduled">📅 Sessão Agendada</option>
                  <option value="converted">🌟 Paciente Convertido</option>
                  <option value="lost">⏸️ Não avançou / Arquivado</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Modalidade Preferida
                </label>
                <select
                  value={editModality}
                  onChange={(e) => setEditModality(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs bg-white"
                >
                  <option value="online">Online</option>
                  <option value="in_person">Presencial</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Melhor Período / Horário
                </label>
                <input
                  type="text"
                  value={editPreferredTime}
                  onChange={(e) => setEditPreferredTime(e.target.value)}
                  placeholder="Ex: Tarde, Noite após 19h, Segundas..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#D8D3C8] text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Origem do Contato
                </label>
                <select
                  value={editSource}
                  onChange={(e) => setEditSource(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D3C8] text-xs bg-white"
                >
                  <option value="whatsapp_antigo">WhatsApp Antigo (Retomada)</option>
                  <option value="instagram">Instagram</option>
                  <option value="facebook">Facebook</option>
                  <option value="indicacao">Indicação</option>
                  <option value="pagina_publica">Página Pública de Agendamento</option>
                  <option value="manual">Cadastro Manual</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Queixa / Motivo Principal da Busca
                </label>
                <input
                  type="text"
                  value={editDemand}
                  onChange={(e) => setEditDemand(e.target.value)}
                  placeholder="Ex: Ansiedade constante, luto recente, tensão muscular, conflito familiar..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#D8D3C8] text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#222924] mb-1">
                  Anotações & Novas Informações da Conversa
                </label>
                <textarea
                  rows={4}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Anote detalhes importantes descobertos na conversa: disponibilidade, dúvidas sobre valores, quando combinaram de falar novamente..."
                  className="w-full p-3.5 rounded-xl border border-[#D8D3C8] bg-[#FBF9F5] text-xs leading-relaxed"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E8E5DF]">
              <button
                type="button"
                onClick={() => setEditingLead(null)}
                className="px-4 py-2 rounded-xl border border-[#E8E5DF] text-xs font-semibold text-[#6B726B]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="px-5 py-2.5 rounded-xl bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#173B29] disabled:opacity-50"
              >
                {isSavingEdit ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
