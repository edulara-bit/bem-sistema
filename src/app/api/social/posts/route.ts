import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getCurrentTenant } from '@/lib/current-tenant';
import { getCurrentUserContext } from '@/lib/admin-guard';
import {
  persistPostSlideImages,
  persistPostStoryImage,
  publishSocialPostNow,
} from '@/lib/social/meta-graph';

/**
 * Route Handler dedicado para salvar rascunhos, agendar publicações e publicar agora
 * com upload seguro dos slides PNG 1080x1350 (evita limites de Server Action).
 */
export async function POST(req: NextRequest) {
  try {
    const [tenant, userCtx] = await Promise.all([
      getCurrentTenant(),
      getCurrentUserContext(),
    ]);
    if (!tenant) {
      return NextResponse.json({ error: 'Consultório não autenticado.' }, { status: 401 });
    }
    if (!(tenant as any).socialModuleEnabled && !userCtx?.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Módulo de Redes Sociais não habilitado para este consultório.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const actionMode: 'draft' | 'schedule' | 'publish_now' = body.actionMode || 'draft';
    const postId: string | undefined = body.postId || undefined;

    const title = String(body.title || 'Publicação B.E.M.').trim();
    const format = String(body.format || 'carousel');
    const visualTheme = String(body.visualTheme || 'classic_bem');
    const channels = String(body.channels || 'ig_fb');
    const toneName = body.toneName ? String(body.toneName) : null;
    const caption = String(body.caption || '').trim();
    const hashtags = body.hashtags ? String(body.hashtags).trim() : null;
    const slides = Array.isArray(body.slides) ? body.slides : [];
    const layoutConfigJson = body.layoutConfig
      ? JSON.stringify(body.layoutConfig)
      : null;
    const imageDataUrls: string[] = Array.isArray(body.imageDataUrls)
      ? body.imageDataUrls
      : [];

    if (!caption) {
      return NextResponse.json({ error: 'Escreva a legenda da publicação.' }, { status: 400 });
    }

    let scheduledFor: Date | null = null;
    if (actionMode === 'schedule') {
      if (!body.scheduledDateStr || !body.scheduledTimeStr) {
        return NextResponse.json(
          { error: 'Informe a data e o horário para programar a publicação.' },
          { status: 400 }
        );
      }
      scheduledFor = new Date(
        `${String(body.scheduledDateStr).trim()}T${String(body.scheduledTimeStr).trim()}:00-03:00`
      );
      if (Number.isNaN(scheduledFor.getTime())) {
        return NextResponse.json({ error: 'Data/horário inválido.' }, { status: 400 });
      }
    }

    const existing = postId
      ? await prisma.socialPost.findFirst({
          where: { id: postId, tenantId: tenant.id },
        })
      : null;

    const savedPost = existing
      ? await prisma.socialPost.update({
          where: { id: existing.id },
          data: {
            title,
            format,
            visualTheme,
            channels,
            toneName,
            caption,
            hashtags,
            slidesJson: JSON.stringify(slides),
            layoutConfigJson,
            status: actionMode === 'schedule' ? 'scheduled' : existing.status === 'published' ? 'published' : 'draft',
            scheduledFor: actionMode === 'schedule' ? scheduledFor : existing.scheduledFor,
            errorMsg: null,
          },
        })
      : await prisma.socialPost.create({
          data: {
            tenantId: tenant.id,
            title,
            format,
            visualTheme,
            channels,
            toneName,
            caption,
            hashtags,
            slidesJson: JSON.stringify(slides),
            layoutConfigJson,
            status: actionMode === 'schedule' ? 'scheduled' : 'draft',
            scheduledFor,
          },
        });

    const proto = req.headers.get('x-forwarded-proto') || 'https';
    const host =
      req.headers.get('x-forwarded-host') ||
      req.headers.get('host') ||
      'bem.edulara.com.br';
    const publicBaseUrl =
      process.env.NEXT_PUBLIC_APP_URL && !process.env.NEXT_PUBLIC_APP_URL.includes('localhost')
        ? process.env.NEXT_PUBLIC_APP_URL
        : `${proto}://${host}`;

    if (imageDataUrls.length > 0) {
      const publicUrls = persistPostSlideImages({
        tenantId: tenant.id,
        postId: savedPost.id,
        imageDataUrls,
        publicBaseUrl,
      });

      await prisma.socialPost.update({
        where: { id: savedPost.id },
        data: { mediaUrlsJson: JSON.stringify(publicUrls) },
      });
    }

    if (typeof body.storyImageDataUrl === 'string' && body.storyImageDataUrl.startsWith('data:image/')) {
      persistPostStoryImage({
        tenantId: tenant.id,
        postId: savedPost.id,
        storyImageDataUrl: body.storyImageDataUrl,
        publicBaseUrl,
      });
    }

    let publishResult: any = null;
    if (actionMode === 'publish_now') {
      publishResult = await publishSocialPostNow(tenant.id, savedPost.id);
    }

    revalidatePath('/redes-sociais');

    return NextResponse.json({
      ok: true,
      postId: savedPost.id,
      publishResult,
    });
  } catch (err: any) {
    console.error('[POST /api/social/posts] Erro:', err);
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao salvar publicação.' },
      { status: 500 }
    );
  }
}
