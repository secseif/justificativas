import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { auditar } from '@/lib/auditoria';
import { gestoresQueCobrem } from '@/lib/destinatarios';
import { enviarEmail, moldura, esc } from '@/lib/email';
import { corpoJson, erro, ok, texto } from '@/lib/http';
import { urlApp } from '@/lib/empresa';

export const dynamic = 'force-dynamic';

/** GET: baixa todos os meus dados (direito de acesso — LGPD art. 18) */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx || ctx.quiosque) return erro('Sessão expirada.', 401);
  const { colab, empresa } = ctx;

  const [{ data: cad }, { data: just }, { data: sol }] = await Promise.all([
    db.from('colaboradores').select('nome, cracha, matricula, email, telefone, data_nascimento, termo_versao, termo_aceito_em, criado_em, setores(nome), turnos(nome)').eq('id', colab.id).single(),
    db.from('justificativas').select('data, tipo, situacao, hora_chegada, hora_saida, hora_retorno, hora_fim, minutos, categoria, motivo, modalidade, canal, status, motivo_recusa, decidido_em, criado_em, anexos(nome_original, enviado_em, conferido), aprovacoes(nivel, decisao, comentario, criado_em)').eq('colaborador_id', colab.id).order('data'),
    db.from('solicitacoes_lgpd').select('tipo, descricao, status, resposta, criado_em, respondido_em').eq('colaborador_id', colab.id),
  ]);

  await auditar(db, { empresaId: empresa.id, ator: { tipo: 'colaborador', id: colab.id, nome: colab.nome }, acao: 'lgpd.dados_exportados', req });

  const conteudo = {
    gerado_em: new Date().toISOString(),
    controlador: empresa.nome,
    cadastro: cad,
    justificativas: just,
    solicitacoes_lgpd: sol,
  };
  return new NextResponse(JSON.stringify(conteudo, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="meus-dados-${colab.cracha}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}

/** POST: abre uma solicitação LGPD (correção, exclusão, etc.) */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx || ctx.quiosque) return erro('Sessão expirada.', 401);
  const b = await corpoJson(req);
  const tipo = String(b.tipo);
  const descricao = texto(b.descricao, 2000);
  if (!['acesso', 'correcao', 'exclusao', 'outro'].includes(tipo)) return erro('Tipo inválido.');
  if (descricao.length < 5) return erro('Descreva o que você precisa.');

  const { data } = await db
    .from('solicitacoes_lgpd')
    .insert({ empresa_id: ctx.empresa.id, colaborador_id: ctx.colab.id, colaborador_nome: ctx.colab.nome, tipo, descricao })
    .select('id')
    .single();
  await auditar(db, { empresaId: ctx.empresa.id, ator: { tipo: 'colaborador', id: ctx.colab.id, nome: ctx.colab.nome }, acao: 'lgpd.solicitacao_aberta', entidade: 'solicitacao_lgpd', entidadeId: data?.id, detalhes: { tipo }, req });

  // Avisa RH/admin
  const dest = await gestoresQueCobrem(db, ctx.empresa.id, ctx.colab.setor_id, ctx.colab.turno_id, ['rh', 'admin'], ctx.colab.area_id);
  for (const g of dest.filter((d) => d.notif_email)) {
    await enviarEmail({
      empresa: ctx.empresa,
      to: [g.email],
      assunto: 'Nova solicitação LGPD de colaborador',
      html: moldura(ctx.empresa, `<p>${esc(ctx.colab.nome)} abriu uma solicitação de <strong>${esc(tipo)}</strong>. O prazo legal de resposta é de até 15 dias.</p><p><a href="${urlApp()}/painel?aba=admin">Abrir painel</a></p>`),
      texto: `${ctx.colab.nome} abriu uma solicitação LGPD (${tipo}).`,
    }).catch((e) => console.error(e));
  }
  return ok();
}
