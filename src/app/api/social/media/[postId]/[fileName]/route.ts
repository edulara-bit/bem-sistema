import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSocialMediaStorageDir } from '@/lib/social/meta-graph';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ postId: string; fileName: string }> }
) {
  try {
    const { postId, fileName } = await context.params;
    const safeFile = path.basename(fileName);
    if (!postId || !safeFile || safeFile !== fileName) {
      return new NextResponse('Not found', { status: 404 });
    }

    const post = await prisma.socialPost.findUnique({
      where: { id: postId },
      select: { tenantId: true },
    });
    if (!post) {
      return new NextResponse('Not found', { status: 404 });
    }

    const filePath = path.join(getSocialMediaStorageDir(post.tenantId, postId), safeFile);
    if (!fs.existsSync(filePath)) {
      return new NextResponse('Not found', { status: 404 });
    }

    const buffer = fs.readFileSync(filePath);
    const ext = path.extname(safeFile).toLowerCase();
    const mime =
      ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
        ? 'image/webp'
        : 'image/png';

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new NextResponse('Internal error', { status: 500 });
  }
}
