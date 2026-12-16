import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { gestorDaRequisicao } from '@/lib/gestor';
import { urlApp } from '@/lib/empresa';
import { mpConfigurado, criarAssinatura, valorMensal } from '@/lib/mercadopago';
import { auditar } from '@/lib/auditoria';
import { erro } from '@/lib/http';
import { CARGOS_ADMIN } from '@/lib/tipos';

export const dynamic = 'force-dynamic';

/** O administrador/RH da empresa gera o link de assinatura (Mercado Pago). */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req, { ignorarMfa: true });
  if ('erro' in r) return erro(r.erro, r.status);
  if (!CARGOS_ADMIN.includes(r.ctx.cargo)) return erro('Só a administração/RH pode contratar a assinatura.', 403);
  if (!mpConfigurado()) return erro('Pagamento online ainda não está configurado. Fale com o suporte do thepoit.', 503);

  const base = urlApp();
  try {
    const { id, initPoint } = await criarAssinatura({
      empresaId: r.ctx.empresa.id,
      empresaNome: r.ctx.empresa.nome,
      pagadorEmail: r.ctx.email,
      backUrl: `${base}/painel`,
      webhookUrl: `${base}/api/assinatura/webhook`,
    });
    await db.from('empresas').update({ assinatura_id: id, assinatura_status: 'pending' }).eq('id', r.ctx.empresa.id);
    await auditar(db, { empresaId: r.ctx.empresa.id, ator: { tipo: 'gestor', id: r.ctx.id, nome: r.ctx.nome }, acao: 'assinatura.link_gerado', entidade: 'empresa', entidadeId: r.ctx.empresa.id, detalhes: { valor: valorMensal() }, req });
    return NextResponse.json({ initPoint });
  } catch (e) {
    return erro((e as Error).message || 'Não foi possível iniciar a assinatura.', 502);
  }
}
