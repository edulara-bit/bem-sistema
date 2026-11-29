import { ShieldCheck } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getCurrentTenant } from '@/lib/current-tenant';
import { getCurrentUserContext } from '@/lib/admin-guard';
import { ensureAiTables } from '@/lib/ai/init-db';
import { formatAppointmentDateTime } from '@/lib/schedule-utils';
import { RedesSociaisView } from './RedesSociaisView';

export const metadata = {
  title: 'Redes Sociais & Publicações IA — BEM',
  description:
    'Fábrica visual de carrosséis e posts B.E.M., agendamento automático Instagram/Facebook e monitoramento orgânico independente por consultório.',
};

export default async function RedesSociaisPage() {
  const [tenant, userCtx] = await Promise.all([
    getCurrentTenant(),
    getCurrentUserContext(),
  ]);

  if (!tenant) {
    return <div className="p-8 text-sm text-gray-600">Consultório não autenticado.</div>;
  }

  const isSuperAdmin = Boolean(userCtx?.isSuperAdmin);
  if (!(tenant as any).socialModuleEnabled && !isSuperAdmin) {
    return (
      <div className="max-w-xl mx-auto mt-12 bg-white p-8 rounded-3xl border border-[#E8E5DF] shadow-sm text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-[#EBF3ED] text-[#1F4D36] flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-[#222924]">
          Módulo de Redes Sociais não habilitado neste consultório
        </h1>
        <p className="text-xs text-[#6B726B] leading-relaxed">
          A automação de Instagram e Facebook é liberada por consultório pela Administração da plataforma B.E.M.
        </p>
      </div>
    );
  }

  await ensureAiTables(tenant.id);

  const [socialAccount, posts, tonePresets] = await Promise.all([
    prisma.socialAccount.findUnique({
      where: { tenantId: tenant.id },
    }),
    prisma.socialPost.findMany({
      where: { tenantId: tenant.id },
      orderBy: [{ createdAt: 'desc' }],
      take: 60,
    }),
    prisma.aiTonePreset.findMany({
      where: { tenantId: tenant.id },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    }),
  ]);

  const nowParts = formatAppointmentDateTime(new Date(Date.now() + 2 * 60 * 60 * 1000));

  return (
    <RedesSociaisView
      tenant={{
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        instagram: tenant.instagram || '',
        logoUrl: tenant.logoUrl || null,
      }}
      account={
        socialAccount
          ? {
              igUsername: socialAccount.igUsername || '',
              igUserId: socialAccount.igUserId || '',
              fbPageName: socialAccount.fbPageName || '',
              fbPageId: socialAccount.fbPageId || '',
              adAccountId: socialAccount.adAccountId || '',
              hasToken: Boolean(socialAccount.accessTokenEnc),
              brandPrimaryColor: socialAccount.brandPrimaryColor || '#1F4D36',
              brandAccentColor: socialAccount.brandAccentColor || '#EBF3ED',
              brandBgColor: socialAccount.brandBgColor || '#FBF9F5',
              brandHandle: socialAccount.brandHandle || tenant.instagram || `@${tenant.slug}`,
              brandHeaderMode:
                ((socialAccount as any).brandHeaderMode as 'name' | 'logo' | 'both' | 'none') ||
                (tenant.logoUrl ? 'logo' : 'name'),
              status: socialAccount.status as 'connected' | 'disconnected' | 'error',
              lastSyncAt: socialAccount.lastSyncAt
                ? socialAccount.lastSyncAt.toLocaleString('pt-BR', {
                    timeZone: 'America/Sao_Paulo',
                  })
                : null,
            }
          : {
              igUsername: '',
              igUserId: '',
              fbPageName: '',
              fbPageId: '',
              adAccountId: '',
              hasToken: false,
              brandPrimaryColor: '#1F4D36',
              brandAccentColor: '#EBF3ED',
              brandBgColor: '#FBF9F5',
              brandHandle: tenant.instagram || `@${tenant.slug}`,
              brandHeaderMode: tenant.logoUrl ? 'logo' : 'name',
              status: 'disconnected',
              lastSyncAt: null,
            }
      }
      tonePresets={tonePresets.map((t) => ({
        id: t.id,
        name: t.name,
      }))}
      defaultScheduleDate={nowParts.dateStr}
      defaultScheduleTime="18:00"
      posts={posts.map((p) => {
        const schedParts = p.scheduledFor ? formatAppointmentDateTime(p.scheduledFor) : null;
        return {
          id: p.id,
          title: p.title,
          format: p.format as 'carousel' | 'single_image' | 'reels_script',
          visualTheme: p.visualTheme,
          channels: p.channels as 'ig_fb' | 'ig_only' | 'fb_only',
          toneName: p.toneName || '',
          caption: p.caption,
          hashtags: p.hashtags || '',
          slides: JSON.parse(p.slidesJson || '[]'),
          layoutConfig: (p as any).layoutConfigJson
            ? JSON.parse((p as any).layoutConfigJson)
            : null,
          mediaUrls: p.mediaUrlsJson ? JSON.parse(p.mediaUrlsJson) : [],
          status: p.status as 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed',
          updatedDisplay: p.updatedAt.toLocaleString('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          }),
          scheduledDisplay: p.scheduledFor
            ? p.scheduledFor.toLocaleString('pt-BR', {
                timeZone: 'America/Sao_Paulo',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })
            : null,
          scheduledDateStr: schedParts?.dateStr || nowParts.dateStr,
          scheduledTimeStr: schedParts?.timeStr || '18:00',
          publishedDisplay: p.publishedAt
            ? p.publishedAt.toLocaleString('pt-BR', {
                timeZone: 'America/Sao_Paulo',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })
            : null,
          igPermalink: p.igPermalink || null,
          fbPostId: p.fbPostId || null,
          errorMsg: p.errorMsg || null,
          reach: p.reach,
          likesCount: p.likesCount,
          commentsCount: p.commentsCount,
          savesCount: p.savesCount,
          sharesCount: p.sharesCount,
        };
      })}
    />
  );
}
