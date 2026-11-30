import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getCurrentTenant } from '@/lib/current-tenant';
import { processDueLeadReactivations } from '@/lib/leads/reactivation';

export async function POST() {
  try {
    const tenant = await getCurrentTenant();
    if (!tenant) {
      return NextResponse.json({ error: 'Consultório não autenticado.' }, { status: 401 });
    }

    const res = await processDueLeadReactivations(tenant.id);
    if (res.sentCount > 0 || res.failedCount > 0) {
      revalidatePath('/captacao');
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro ao processar fila de retomada.' },
      { status: 500 }
    );
  }
}
