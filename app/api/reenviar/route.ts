import { supabaseAdmin } from '@/lib/supabase-admin';
import { bloqueioEscrita } from '@/lib/piloto';
import { gestorDaRequisicao, podeVer } from '@/lib/gestor';
import { enviarEmailFinal, ErroNegocio, type Just } from '@/lib/fluxo';
import { auditar } from '@/lib/auditoria';
import { explicarErroEmail } from '@/lib/email';
import { emHorarioAdministrativo } from '@/lib/tempo';
import { corpoJson, erro, ok, texto } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Reenvia o e-mail oficial de uma justificativa aprovada */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  const bl = bloqueioEscrita(r.ctx.empresa);
  if (bl) return erro(bl, 423);
  const id = texto((await corpoJson(req)).id, 40);
  const { data } = await db
    .from('justificativas')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', r.ctx.empresa.id)
    .eq('status', 'aprovado')
    .maybeSingle();
  const j = data as Just | null;
  if (!j || !podeVer(r.ctx, j.setor_id, j.turno_id, j.area_id, j.solicitante_nivel ?? 0, j.colaborador_cracha)) return erro('Justificativa aprovada não encontrada.', 404);
  try {
    if ((j.email_liberar_em && new Date(j.email_liberar_em).getTime() > Date.now()) || (j.modalidade === 'antecipada' && !j.confirmacao))
      return erro('Aviso antecipado: o e-mail oficial só vai para o RH depois que a gestão confirmar o que aconteceu (Pendentes › Confirmar para enviar ao RH).', 409);
    await enviarEmailFinal(db, r.ctx.empresa, j);
    await auditar(db, { empresaId: r.ctx.empresa.id, ator: { tipo: 'gestor', id: r.ctx.id, nome: r.ctx.nome }, acao: 'email.reenviado', entidade: 'justificativa', entidadeId: j.id, req });
    return ok({
      mensagem: emHorarioAdministrativo(r.ctx.empresa)
        ? 'E-mail enviado ao RH com sucesso.'
        : 'E-mail enviado ao RH com sucesso (envio manual, fora do horário administrativo).',
    });
  } catch (e) {
    console.error('reenviar', e);
    const motivo = e instanceof ErroNegocio && !/destino configurado/i.test(e.message) ? e.message : explicarErroEmail(e);
    await auditar(db, { empresaId: r.ctx.empresa.id, ator: { tipo: 'gestor', id: r.ctx.id, nome: r.ctx.nome }, acao: 'email.falhou', entidade: 'justificativa', entidadeId: j.id, detalhes: { resumo: `Falha ao reenviar o e-mail de ${j.colaborador_nome} (${j.data}): ${motivo}` }, req });
    return erro(`Não foi possível enviar: ${motivo}`, 502);
  }
}
