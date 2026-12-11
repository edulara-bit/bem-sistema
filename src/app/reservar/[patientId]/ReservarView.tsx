'use client';

import { useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  Video,
  MapPin,
  CheckCircle2,
  Sparkles,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  CalendarCheck,
  MessageCircle,
  ShieldCheck,
  AlertCircle,
  Check,
} from 'lucide-react';
import { bookPatientSlotAction } from '../actions';
import { DaySchedule } from '@/lib/schedule-utils';

interface ReservarViewProps {
  patient: {
    id: string;
    name: string;
    modalityPreference?: string;
    sessionTypePreference?: string;
  };
  therapist: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string | null;
    headline?: string | null;
    whatsapp?: string | null;
    consultationPrice: number;
    onlineDurationMin?: number;
    inPersonDurationMin?: number;
    address?: string | null;
  };
  availableDays: DaySchedule[];
}

export function ReservarView({ patient, therapist, availableDays }: ReservarViewProps) {
  const firstAvailableIndex = availableDays.findIndex((d) => d.totalAvailable > 0);
  const firstAvailableDay = firstAvailableIndex >= 0 ? availableDays[firstAvailableIndex] : null;

  // Inicia sem dia pré-marcado silenciosamente para que o toque em qualquer dia (inclusive o 1º livre)
  // dispare feedback visual imediato e leve o paciente direto aos horários no celular.
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [modality] = useState<'online' | 'in_person'>((patient.modalityPreference as any) || 'online');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState<any>(null);
  const [showAllDays, setShowAllDays] = useState<boolean>(firstAvailableIndex >= 12);
  const [unavailableNotice, setUnavailableNotice] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [highlightSlots, setHighlightSlots] = useState(false);

  const slotsSectionRef = useRef<HTMLDivElement | null>(null);
  const confirmSectionRef = useRef<HTMLDivElement | null>(null);

  const activeDay = availableDays.find((d) => d.date === selectedDate);
  const availableSlots = activeDay?.slots.filter((s) => s.available) || [];
  const visibleDays = showAllDays ? availableDays : availableDays.slice(0, 12);
  const hiddenDaysCount = Math.max(0, availableDays.length - visibleDays.length);

  const triggerSlotsHighlightAndScroll = () => {
    setHighlightSlots(true);
    setTimeout(() => setHighlightSlots(false), 1400);

    setTimeout(() => {
      if (slotsSectionRef.current && typeof window !== 'undefined' && window.innerWidth < 768) {
        slotsSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  const handleSelectDay = (day: DaySchedule) => {
    setBookingError(null);

    if (day.totalAvailable <= 0) {
      const reasonText = day.isHoliday
        ? `O dia ${day.dayName}, ${day.formattedDate} está bloqueado (${day.holidayReason || 'Feriado/Recesso'}).`
        : day.dayOfWeek === 0 || day.dayOfWeek === 6
        ? `Não há expediente aberto em ${day.dayName} (${day.formattedDate}).`
        : `Todos os horários de ${day.dayName}, ${day.formattedDate} já passaram ou foram preenchidos.`;

      setUnavailableNotice(reasonText);
      return;
    }

    setUnavailableNotice(null);
    if (selectedDate !== day.date) {
      setSelectedTime('');
    }
    setSelectedDate(day.date);
    triggerSlotsHighlightAndScroll();
  };

  const handleSelectTime = (time: string) => {
    setBookingError(null);
    setSelectedTime(time);

    setTimeout(() => {
      if (confirmSectionRef.current && typeof window !== 'undefined' && window.innerWidth < 768) {
        confirmSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 80);
  };

  const handleBooking = async () => {
    setBookingError(null);
    if (!selectedDate || !selectedTime) {
      setBookingError('Selecione primeiro um dia disponível e um horário para confirmar.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await bookPatientSlotAction({
        patientId: patient.id,
        date: selectedDate,
        time: selectedTime,
        modality,
        notes,
      });

      if (!res.success) {
        setBookingError(res.error || 'Não foi possível confirmar este horário. Escolha outro horário disponível.');
        return;
      }

      setConfirmedBooking(res);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err: any) {
      setBookingError(err.message || 'Erro inesperado ao confirmar agendamento. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatCleanWaPhone = (raw?: string | null) => {
    if (!raw) return '';
    const digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    return digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  };

  const getGoogleCalendarUrl = (booking: any) => {
    if (!booking) return '';
    const start = new Date(booking.scheduledAt);
    const durMin =
      booking.durationMin ||
      (booking.modality === 'in_person'
        ? therapist.inPersonDurationMin || 90
        : therapist.onlineDurationMin || 50);
    const end = new Date(start.getTime() + durMin * 60000);
    const startIso = start.toISOString().replace(/-|:|\.\d\d\d/g, '');
    const endIso = end.toISOString().replace(/-|:|\.\d\d\d/g, '');
    const title = encodeURIComponent(`Sessão B.E.M. com ${booking.therapistName}`);
    const details = encodeURIComponent(
      `Sessão Terapêutica (${booking.modality === 'online' ? 'Online' : 'Presencial'}).\nLink/Endereço: ${
        booking.meetingUrl || booking.address || 'A combinar'
      }`
    );
    const location = encodeURIComponent(
      booking.modality === 'online' ? booking.meetingUrl || 'Google Meet' : booking.address || 'Consultório'
    );
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${startIso}/${endIso}&details=${details}&location=${location}`;
  };

  const getWhatsappConfirmationUrl = (booking: any) => {
    const waPhone = formatCleanWaPhone(therapist.whatsapp);
    if (!booking || !waPhone) return '';
    const d = new Date(booking.scheduledAt);
    const dateFormatted = d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'America/Sao_Paulo',
    });
    const timeFormatted = d.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    });
    const msg = `Olá ${therapist.name}! Acabei de reservar meu horário pelo link online para o dia ${dateFormatted} às ${timeFormatted} (${
      booking.modality === 'online' ? 'Online' : 'Presencial'
    }). Aguardo confirmação!`;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
  };

  // Tela de Sucesso após confirmação
  if (confirmedBooking) {
    const scheduledDate = new Date(confirmedBooking.scheduledAt);
    const dateFormatted = scheduledDate.toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'America/Sao_Paulo',
    });
    const timeFormatted = scheduledDate.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    });

    return (
      <div className="min-h-screen bg-[#FBF9F5] py-12 px-4 sm:px-6 max-w-xl mx-auto flex items-center justify-center">
        <div className="bg-white p-8 rounded-3xl border border-[#E8E5DF] shadow-xl text-center space-y-6 w-full animate-fade-in">
          <div className="w-16 h-16 rounded-full bg-[#EBF3ED] text-[#1F4D36] flex items-center justify-center mx-auto shadow-sm">
            <CheckCircle2 className="w-10 h-10 stroke-[2.5]" />
          </div>

          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#1F4D36] bg-[#EBF3ED] px-3 py-1 rounded-full">
              Reserva Confirmada
            </span>
            <h1 className="text-2xl font-bold text-[#222924] mt-2">Horário Reservado!</h1>
            <p className="text-sm text-[#6B726B] mt-1">
              Olá, <strong>{patient.name}</strong>. Sua sessão com <strong>{therapist.name}</strong> foi agendada no sistema com sucesso.
            </p>
          </div>

          <div className="bg-[#FBF9F5] p-5 rounded-2xl border border-[#E8E5DF] text-left space-y-3">
            <div className="flex items-center gap-3 text-sm text-[#222924]">
              <CalendarIcon className="w-4 h-4 text-[#1F4D36] shrink-0" />
              <span className="capitalize font-semibold">{dateFormatted}</span>
            </div>
            <div className="flex items-center gap-3 text-sm text-[#222924]">
              <Clock className="w-4 h-4 text-[#1F4D36] shrink-0" />
              <span>
                Horário: <strong>{timeFormatted}</strong> (horário de Brasília)
              </span>
            </div>
            <div className="flex items-center gap-3 text-sm text-[#222924]">
              {confirmedBooking.modality === 'online' ? (
                <>
                  <Video className="w-4 h-4 text-[#1F4D36] shrink-0" />
                  <span>
                    Modalidade: <strong>Atendimento Online (Google Meet)</strong>
                  </span>
                </>
              ) : (
                <>
                  <MapPin className="w-4 h-4 text-[#D97736] shrink-0" />
                  <span>
                    Modalidade: <strong>Presencial no Consultório</strong> {therapist.address && `(${therapist.address})`}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <a
              href={getGoogleCalendarUrl(confirmedBooking)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1F4D36] hover:bg-[#183C2A] text-white font-semibold text-sm transition-all shadow-sm"
            >
              <CalendarCheck className="w-4 h-4" />
              <span>Salvar no Google Agenda</span>
            </a>

            {therapist.whatsapp && (
              <a
                href={getWhatsappConfirmationUrl(confirmedBooking)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-black font-bold text-sm transition-all shadow-sm"
              >
                <MessageCircle className="w-4 h-4 fill-black" />
                <span>Avisar Terapeuta no WhatsApp</span>
              </a>
            )}
          </div>

          <p className="text-[11px] text-[#6B726B] pt-2">
            Caso precise remarcar, entre em contato diretamente com o terapeuta com antecedência.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FBF9F5] py-6 sm:py-10 px-4 sm:px-6 max-w-4xl mx-auto space-y-5">
      {/* Cabeçalho */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#E8E5DF] shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {therapist.logoUrl && (
            <img
              src={therapist.logoUrl}
              alt={therapist.name}
              className="h-13 w-auto max-w-[130px] rounded-2xl object-contain border border-[#E8E5DF] bg-white p-1.5 shadow-xs shrink-0"
            />
          )}
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EBF3ED] text-[#1F4D36] text-xs font-semibold mb-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Agendamento Online em 2 Passos
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#222924] tracking-tight">
              Olá, {patient.name} 👋
            </h1>
            <p className="text-xs sm:text-sm text-[#6B726B] mt-0.5">
              Toque em um <strong>dia com horários verdes</strong> e em seguida escolha o melhor horário com{' '}
              <strong className="text-[#1F4D36]">{therapist.name}</strong>.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center bg-[#FBF9F5] px-3.5 py-2 rounded-2xl border border-[#E8E5DF]">
          <Clock className="w-4 h-4 text-[#1F4D36]" />
          <span className="text-xs font-medium text-[#6B726B]">
            Janela: <strong>Próximos 30 dias</strong>
          </span>
        </div>
      </div>

      {/* Caso não exista absolutamente nenhum horário nos próximos 30 dias */}
      {!firstAvailableDay && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-amber-900 text-xs sm:text-sm">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Agenda completa nos próximos 30 dias</p>
              <p className="text-amber-800 mt-0.5">
                Não há horários livres automáticos no momento. Chame diretamente no WhatsApp para verificar encaixe.
              </p>
            </div>
          </div>
          {therapist.whatsapp && (
            <a
              href={`https://wa.me/${formatCleanWaPhone(therapist.whatsapp)}?text=${encodeURIComponent(
                `Olá ${therapist.name}! Tentei agendar pelo link, mas não encontrei horários livres. Podemos ver um encaixe?`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 rounded-xl bg-[#25D366] text-black font-bold text-xs inline-flex items-center gap-1.5 shrink-0"
            >
              <MessageCircle className="w-4 h-4 fill-black" />
              Falar no WhatsApp
            </a>
          )}
        </div>
      )}

      {/* Grid Principal: Passo 1 (Dia) + Passo 2 (Horário) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        {/* Coluna Esquerda: 1. Escolha o Dia */}
        <div className="md:col-span-7 bg-white p-5 sm:p-6 rounded-3xl border border-[#E8E5DF] shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#222924] flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#1F4D36] text-white text-xs font-bold inline-flex items-center justify-center">
                1
              </span>
              Escolha o Dia
            </h2>
            <span className="text-[11px] text-[#6B726B] font-medium">
              Toque em uma data disponível
            </span>
          </div>

          {/* Aviso amigável caso o paciente clique num dia esgotado / sem expediente */}
          {unavailableNotice && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-fade-in">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{unavailableNotice}</span>
              </div>
              {firstAvailableDay && (
                <button
                  type="button"
                  onClick={() => handleSelectDay(firstAvailableDay)}
                  className="px-3 py-1.5 rounded-xl bg-[#1F4D36] text-white font-bold text-[11px] shrink-0 self-start sm:self-center hover:bg-[#183C2A] transition"
                >
                  Ir para {firstAvailableDay.dayName}, {firstAvailableDay.formattedDate}
                </button>
              )}
            </div>
          )}

          {/* Grade de Dias (sem scroll interno preso no celular para não travar toque no WhatsApp) */}
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {visibleDays.map((d) => {
              const isSelected = selectedDate === d.date;
              const hasSlots = d.totalAvailable > 0;

              return (
                <button
                  key={d.date}
                  type="button"
                  aria-disabled={!hasSlots}
                  onClick={() => handleSelectDay(d)}
                  className={`relative p-3 rounded-2xl text-center border transition-all flex flex-col items-center justify-center touch-manipulation select-none ${
                    isSelected
                      ? 'bg-[#1F4D36] text-white border-[#1F4D36] shadow-md ring-2 ring-[#1F4D36]/30 scale-[1.02]'
                      : hasSlots
                      ? 'bg-white hover:bg-[#EBF3ED]/60 active:bg-[#EBF3ED] border-[#CFE3D5] text-[#222924] cursor-pointer shadow-2xs'
                      : 'bg-gray-50 border-gray-200/80 text-gray-400 opacity-65'
                  }`}
                >
                  {isSelected && (
                    <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-white text-[#1F4D36] flex items-center justify-center">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                  <span
                    className={`text-[10px] uppercase font-bold ${
                      isSelected ? 'text-white/85' : hasSlots ? 'text-[#1F4D36]' : 'text-gray-400'
                    }`}
                  >
                    {d.dayName}
                  </span>
                  <span className="text-lg font-bold my-0.5">{d.formattedDate}</span>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : hasSlots
                        ? 'bg-[#EBF3ED] text-[#1F4D36]'
                        : 'bg-gray-200/80 text-gray-500'
                    }`}
                  >
                    {d.isHoliday
                      ? 'Feriado'
                      : hasSlots
                      ? `${d.totalAvailable} ${d.totalAvailable === 1 ? 'horário' : 'horários'}`
                      : 'Indisponível'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Botão Ver Mais / Ver Menos Dias */}
          {availableDays.length > 12 && (
            <button
              type="button"
              onClick={() => setShowAllDays((prev) => !prev)}
              className="w-full py-2.5 px-4 rounded-2xl border border-[#E8E5DF] bg-[#FBF9F5] hover:bg-[#EBF3ED]/40 text-xs font-semibold text-[#1F4D36] flex items-center justify-center gap-1.5 transition"
            >
              {showAllDays ? (
                <>
                  <ChevronUp className="w-4 h-4" />
                  <span>Mostrar menos datas</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-4 h-4" />
                  <span>Ver mais datas (+{hiddenDaysCount} dias deste mês)</span>
                </>
              )}
            </button>
          )}

          {/* Barra de confirmação rápida no celular após clicar no dia */}
          {activeDay && availableSlots.length > 0 && (
            <button
              type="button"
              onClick={triggerSlotsHighlightAndScroll}
              className="md:hidden w-full py-3 px-4 rounded-2xl bg-[#EBF3ED] border border-[#1F4D36]/25 text-[#1F4D36] text-xs font-bold flex items-center justify-between shadow-2xs"
            >
              <span>
                ✓ Dia {activeDay.dayName}, {activeDay.formattedDate} selecionado!
              </span>
              <span className="inline-flex items-center gap-1 underline">
                Ver {availableSlots.length} horários ↓
              </span>
            </button>
          )}
        </div>

        {/* Coluna Direita: 2. Escolha o Horário e Confirme */}
        <div
          ref={slotsSectionRef}
          className={`md:col-span-5 bg-white p-5 sm:p-6 rounded-3xl border shadow-sm flex flex-col justify-between space-y-5 scroll-mt-4 transition-all duration-300 ${
            highlightSlots
              ? 'border-[#1F4D36] ring-4 ring-[#1F4D36]/15'
              : 'border-[#E8E5DF]'
          }`}
        >
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#222924] flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-full text-xs font-bold inline-flex items-center justify-center ${
                    activeDay ? 'bg-[#1F4D36] text-white' : 'bg-[#EBF3ED] text-[#1F4D36]'
                  }`}
                >
                  2
                </span>
                Escolha o Horário
              </h2>
              <p className="text-xs text-[#6B726B] mt-1">
                {activeDay
                  ? `Horários livres para ${activeDay.dayName}, ${activeDay.formattedDate} (Brasília):`
                  : 'Selecione primeiro um dia disponível no Passo 1'}
              </p>
            </div>

            {!activeDay ? (
              <div className="p-6 text-center bg-[#FBF9F5] rounded-2xl border border-dashed border-[#CFE3D5] space-y-3">
                <p className="text-xs text-[#6B726B]">
                  Toque em um <strong>dia disponível</strong> na lista para exibir os horários livres aqui.
                </p>
                {firstAvailableDay && (
                  <button
                    type="button"
                    onClick={() => handleSelectDay(firstAvailableDay)}
                    className="px-4 py-2 rounded-xl bg-[#EBF3ED] hover:bg-[#dcebe0] text-[#1F4D36] font-bold text-xs transition inline-flex items-center gap-1.5"
                  >
                    <CalendarIcon className="w-3.5 h-3.5" />
                    <span>
                      Ver próximo dia livre ({firstAvailableDay.dayName}, {firstAvailableDay.formattedDate})
                    </span>
                  </button>
                )}
              </div>
            ) : availableSlots.length === 0 ? (
              <div className="p-6 text-center bg-[#FBF9F5] rounded-2xl border border-dashed border-[#E8E5DF] text-xs text-[#6B726B]">
                {activeDay.isHoliday
                  ? `Dia bloqueado (${activeDay.holidayReason || 'Feriado/Recesso'}). Escolha outro dia.`
                  : 'Nenhum horário livre restante neste dia. Selecione outra data no Passo 1.'}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5">
                {availableSlots.map((s) => {
                  const isTimeSelected = selectedTime === s.time;
                  return (
                    <button
                      key={s.time}
                      type="button"
                      onClick={() => handleSelectTime(s.time)}
                      className={`py-3 px-3 rounded-xl text-sm font-bold border transition-all touch-manipulation ${
                        isTimeSelected
                          ? 'bg-[#1F4D36] text-white border-[#1F4D36] shadow-md ring-2 ring-[#1F4D36]/25 scale-[1.02]'
                          : 'bg-white hover:bg-[#EBF3ED] active:bg-[#EBF3ED] border-[#CFE3D5] text-[#222924] cursor-pointer'
                      }`}
                    >
                      {s.time}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Modalidade */}
            <div className="pt-1 p-3.5 rounded-2xl bg-[#FBF9F5] border border-[#E8E5DF] flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold text-[#6B726B] block">Formato de Atendimento:</span>
                <span className="text-xs font-bold text-[#1F4D36] flex items-center gap-1.5 mt-0.5">
                  {modality === 'in_person' ? (
                    <>
                      <MapPin className="w-4 h-4 text-[#D97736]" />
                      Atendimento Presencial no Consultório
                    </>
                  ) : (
                    <>
                      <Video className="w-4 h-4 text-[#1F4D36]" />
                      Atendimento Online (Google Meet)
                    </>
                  )}
                </span>
              </div>
              <span className="text-[10px] text-gray-500 bg-white px-2 py-1 rounded-lg border border-[#E8E5DF] shrink-0">
                {modality === 'in_person'
                  ? `${therapist.inPersonDurationMin || 90} min`
                  : `${therapist.onlineDurationMin || 50} min`}
              </span>
            </div>

            {/* Observações Opcionais */}
            <div>
              <label className="block text-xs font-medium text-[#6B726B] mb-1">
                Alguma observação para esta sessão? (Opcional)
              </label>
              <input
                type="text"
                placeholder="Ex: foco no estresse do trabalho..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2.5 text-xs rounded-xl border border-[#E8E5DF] bg-white text-[#222924] focus:outline-none focus:ring-2 focus:ring-[#1F4D36]/20"
              />
            </div>

            {/* Erro visível inline (nunca depende de alert bloqueado no WebView do WhatsApp) */}
            {bookingError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{bookingError}</span>
              </div>
            )}
          </div>

          {/* Botão de Confirmação */}
          <div ref={confirmSectionRef} className="pt-3 border-t border-[#E8E5DF]">
            <button
              type="button"
              disabled={!selectedDate || !selectedTime || isSubmitting}
              onClick={handleBooking}
              className={`w-full py-4 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-sm touch-manipulation ${
                !selectedDate || !selectedTime || isSubmitting
                  ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                  : 'bg-[#1F4D36] hover:bg-[#183C2A] text-white hover:scale-[1.01] active:scale-[0.99] shadow-md'
              }`}
            >
              {isSubmitting ? (
                <span>Confirmando sua reserva...</span>
              ) : selectedDate && selectedTime ? (
                <>
                  <span>
                    Confirmar {activeDay?.dayName}, {activeDay?.formattedDate} às {selectedTime}
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </>
              ) : !selectedDate ? (
                <span>1º Toque em um dia disponível</span>
              ) : (
                <span>2º Toque em um horário acima</span>
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="text-center text-xs text-[#6B726B] flex items-center justify-center gap-1.5 pt-1">
        <ShieldCheck className="w-3.5 h-3.5 text-[#1F4D36]" />
        <span>Reserva protegida sob sigilo profissional • BEM Plataforma</span>
      </div>
    </div>
  );
}
