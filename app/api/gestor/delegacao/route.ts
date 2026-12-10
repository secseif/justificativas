import { supabaseAdmin } from '@/lib/supabase-admin';
import { bloqueioEscrita } from '@/lib/piloto';
import { gestorDaRequisicao } from '@/lib/gestor';
import { auditar } from '@/lib/auditoria';
import { enviarEmail, moldura, esc } from '@/lib/email';
import { corpoJson, erro, ok, texto, RE_DATA, RE_UUID } from '@/lib/http';
import { fmtData } from '@/lib/tipos';

export const dynamic = 'force-dynamic';

/** Minhas delegações (quem me substitui) e quem eu substituo */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req, { ignorarMfa: true });
  if ('erro' in r) return erro(r.erro, r.status);
  const hoje = new Date().toISOString().slice(0, 10);
  const [{ data: minhas }, { data: substituo }, { data: colegas }] = await Promise.all([
    db.from('delegacoes').select('id, inicio, fim, motivo, substituto:gestores!delegacoes_substituto_id_fkey(nome, cargo)').eq('gestor_id', r.ctx.id).gte('fim', hoje).order('inicio'),
    db.from('delegacoes').select('id, inicio, fim, titular:gestores!delegacoes_gestor_id_fkey(nome, cargo)').eq('substituto_id', r.ctx.id).gte('fim', hoje).order('inicio'),
    db.from('gestores').select('id, nome, cargo').eq('empresa_id', r.ctx.empresa.id).eq('ativo', true).neq('id', r.ctx.id).in('cargo', ['lider', 'analista', 'coordenador', 'supervisor', 'gerente', 'diretoria']).order('nome'),
  ]);
  return ok({ minhas: minhas ?? [], substituo: substituo ?? [], colegas: colegas ?? [] });
}

/** Indica um substituto para um período (férias, afastamento) */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req, { ignorarMfa: true });
  if ('erro' in r) return erro(r.erro, r.status);
  const bl = bloqueioEscrita(r.ctx.empresa);
  if (bl) return erro(bl, 423);
  const b = await corpoJson(req);
  const sub = texto(b.substituto_id, 40);
  const inicio = texto(b.inicio, 10);
  const fim = texto(b.fim, 10);
  if (!RE_UUID.test(sub) || !RE_DATA.test(inicio) || !RE_DATA.test(fim) || fim < inicio) return erro('Preencha substituto e período.');
  const { data: s } = await db.from('gestores').select('id, nome, email, ativo').eq('id', sub).eq('empresa_id', r.ctx.empresa.id).maybeSingle();
  if (!s?.ativo || s.id === r.ctx.id) return erro('Substituto inválido.');
  const { data } = await db
    .from('delegacoes')
    .insert({ empresa_id: r.ctx.empresa.id, gestor_id: r.ctx.id, substituto_id: sub, inicio, fim, motivo: texto(b.motivo, 200) || null })
    .select('id')
    .single();
  await auditar(db, { empresaId: r.ctx.empresa.id, ator: { tipo: 'gestor', id: r.ctx.id, nome: r.ctx.nome }, acao: 'delegacao.criada', entidade: 'delegacao', entidadeId: data?.id, detalhes: { substituto: s.nome, inicio, fim }, req });
  await enviarEmail({
    empresa: r.ctx.empresa,
    to: [s.email],
    assunto: `Você vai substituir ${r.ctx.nome} nas aprovações`,
    html: moldura(r.ctx.empresa, `<p>${esc(r.ctx.nome)} indicou você para aprovar as justificativas da área dele(a) de <strong>${fmtData(inicio)}</strong> a <strong>${fmtData(fim)}</strong>.</p>`),
    texto: `${r.ctx.nome} indicou você como substituto(a) de ${fmtData(inicio)} a ${fmtData(fim)}.`,
  }).catch((e) => console.error(e));
  return ok();
}

export async function DELETE(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req, { ignorarMfa: true });
  if ('erro' in r) return erro(r.erro, r.status);
  const bl = bloqueioEscrita(r.ctx.empresa);
  if (bl) return erro(bl, 423);
  const id = texto((await corpoJson(req)).id, 40);
  await db.from('delegacoes').delete().eq('id', id).eq('gestor_id', r.ctx.id);
  await auditar(db, { empresaId: r.ctx.empresa.id, ator: { tipo: 'gestor', id: r.ctx.id, nome: r.ctx.nome }, acao: 'delegacao.removida', entidade: 'delegacao', entidadeId: id, req });
  return ok();
}
