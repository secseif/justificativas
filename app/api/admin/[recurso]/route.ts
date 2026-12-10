import { NextResponse } from 'next/server';
import { enviarLinkAcesso } from '@/lib/acesso';
import { supabaseAdmin, type Db } from '@/lib/supabase-admin';
import { bloqueioEscrita } from '@/lib/piloto';
import { adminDaRequisicao, refsDaEmpresa } from '@/lib/admin';
import { RECURSOS, type Recurso } from '@/lib/admin-campos';
import { validarCampos } from '@/lib/validar';
import { auditar } from '@/lib/auditoria';
import { urlApp } from '@/lib/empresa';
import { corpoJson, erro, ok, RE_UUID } from '@/lib/http';
import type { GestorCtx } from '@/lib/gestor';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ recurso: string }> };

async function preparar(req: Request, params: Params['params'], escrita: boolean) {
  const { recurso } = await params;
  const rec = RECURSOS[recurso];
  if (!rec) return { resposta: erro('Cadastro inexistente.', 404) };
  const db = supabaseAdmin();
  const r = await adminDaRequisicao(db, req, !!rec.somenteAdmin);
  if ('erro' in r) return { resposta: erro(r.erro, r.status) };
  if (escrita && rec.somenteLeitura) return { resposta: erro('Somente leitura.', 405) };
  const bl = escrita ? bloqueioEscrita(r.ctx.empresa) : null;
  if (bl) return { resposta: erro(bl, 423) };
  return { rec, db, ctx: r.ctx };
}

function ator(ctx: GestorCtx) {
  return { tipo: 'gestor' as const, id: ctx.id, nome: ctx.nome };
}

async function checarRefs(db: Db, ctx: GestorCtx, rec: Recurso, dados: Record<string, unknown>) {
  const refs = rec.campos
    .filter((c) => c.tipo === 'ref' && dados[c.nome])
    .map((c) => ({ tabela: c.ref!, id: dados[c.nome] }));
  return refsDaEmpresa(db, ctx.empresa.id, refs);
}

type EscopoIn = { setor_id: string; area_id: string | null; turno_id: string | null };

/** Área precisa ser do setor escolhido; setor com áreas exige área no colaborador */
async function checarArea(db: Db, ctx: GestorCtx, rec: Recurso, dados: Record<string, unknown>, antes?: Record<string, unknown>) {
  if (rec.id !== 'colaboradores') return null;
  if (!('setor_id' in dados) && !('area_id' in dados)) return null;
  const setor = (dados.setor_id ?? antes?.setor_id) as string | undefined;
  let area = ('area_id' in dados ? dados.area_id : antes?.area_id) as string | null | undefined;
  if (!setor) return null;
  const { data: areas } = await db.from('areas').select('id').eq('empresa_id', ctx.empresa.id).eq('setor_id', setor).eq('ativo', true);
  const ids = (areas ?? []).map((a) => a.id);
  if (area && !ids.includes(area)) {
    // trocou de setor e a área antiga não serve mais
    if (!('area_id' in dados)) area = null;
    else return 'A área escolhida não pertence a este setor.';
  }
  if (!area && ids.length) return 'Este setor tem áreas: escolha a área do colaborador.';
  dados.area_id = area ?? null;
  return null;
}

async function gravarEscopos(db: Db, ctx: GestorCtx, gestorId: string, escopos: unknown) {
  if (!Array.isArray(escopos)) return null;
  const lista: EscopoIn[] = [];
  for (const e of escopos as Record<string, unknown>[]) {
    const s = String(e?.setor_id ?? '');
    const a = e?.area_id ? String(e.area_id) : null;
    const t = e?.turno_id ? String(e.turno_id) : null;
    if (!RE_UUID.test(s) || (a && !RE_UUID.test(a)) || (t && !RE_UUID.test(t))) return 'Área de atuação inválida.';
    if (lista.some((x) => x.setor_id === s && x.area_id === a && x.turno_id === t)) continue;
    lista.push({ setor_id: s, area_id: a, turno_id: t });
  }
  const ok1 = await refsDaEmpresa(db, ctx.empresa.id, [
    ...lista.map((l) => ({ tabela: 'setores', id: l.setor_id })),
    ...lista.filter((l) => l.turno_id).map((l) => ({ tabela: 'turnos', id: l.turno_id })),
  ]);
  if (!ok1) return 'Área de atuação inválida.';
  const comArea = lista.filter((l) => l.area_id);
  if (comArea.length) {
    const { data: as } = await db.from('areas').select('id, setor_id').eq('empresa_id', ctx.empresa.id).in('id', comArea.map((l) => l.area_id!));
    if (comArea.some((l) => !(as ?? []).some((x) => x.id === l.area_id && x.setor_id === l.setor_id))) return 'A área não pertence ao setor escolhido.';
  }
  await db.from('gestor_escopos').delete().eq('gestor_id', gestorId);
  if (lista.length) await db.from('gestor_escopos').insert(lista.map((l) => ({ ...l, gestor_id: gestorId })));
  return null;
}

// ------------------------------------------------------------------
export async function GET(req: Request, { params }: Params) {
  const p = await preparar(req, params, false);
  if ('resposta' in p) return p.resposta;
  const { rec, db, ctx } = p;
  const url = new URL(req.url);
  const busca = (url.searchParams.get('busca') ?? '').replace(/[%,()*]/g, '').trim();
  const pagina = Math.max(0, Number(url.searchParams.get('pagina') ?? 0));
  const por = Math.min(200, Math.max(10, Number(url.searchParams.get('por') ?? 50)));
  const somenteAtivos = url.searchParams.get('ativos') === '1';

  let q = db.from(rec.tabela).select(rec.selecionar, { count: 'exact' });
  q = rec.id === 'entregas' ? q.eq('webhooks.empresa_id', ctx.empresa.id) : q.eq('empresa_id', ctx.empresa.id);
  if (busca && rec.busca?.length) q = q.or(rec.busca.map((c) => `${c}.ilike.%${busca}%`).join(','));
  if (somenteAtivos && rec.campos.some((c) => c.nome === 'ativo')) q = q.eq('ativo', true);
  const desc = ['criado_em', 'inicio'].includes(rec.ordem);
  q = q.order(rec.ordem, { ascending: !desc }).range(pagina * por, pagina * por + por - 1);

  const { data, count, error } = await q;
  if (error) {
    console.error(error);
    // Coluna que não existe = algum script SQL não foi rodado no Supabase: diz qual é para o administrador resolver
    const falta = /column .*"?([a-z_]+\.[a-z_]+)"? does not exist|column ([a-z_.]+) does not exist/i.exec(error.message ?? '');
    return erro(falta ? `Erro ao listar: o banco está sem o campo ${falta[1] ?? falta[2]}. Falta rodar um script no Supabase (veja o README ou fale com o suporte).` : `Erro ao listar (${error.message}).`, 500);
  }
  let linhas = (data ?? []) as unknown as Record<string, unknown>[];
  if (rec.id === 'colaboradores') {
    // nunca envia o hash do PIN para a tela
    linhas = linhas.map((l) => ({ ...l, pin_definido: !!l.pin_definido }));
  }
  return ok({ linhas, total: count ?? 0, pagina, por });
}


/** Crachá do gestor liga ao cadastro de colaborador dele: confere se é mesmo a mesma pessoa */
async function checarCrachaGestor(db: Db, empresaId: string, cracha: unknown, nome: string, idAtual: string | null, confirmado: boolean) {
  const c = typeof cracha === 'string' ? cracha.trim() : '';
  if (!c) return null;
  let q = db.from('gestores').select('id, nome').eq('empresa_id', empresaId).eq('cracha', c).eq('ativo', true);
  if (idAtual) q = q.neq('id', idAtual);
  const { data: outro } = await q.limit(1).maybeSingle();
  if (outro) return { erro: `O crachá ${c} já está ligado ao gestor ${outro.nome}. Cada crachá pertence a uma pessoa só.` };
  const { data: colab } = await db.from('colaboradores').select('nome').eq('empresa_id', empresaId).eq('cracha', c).maybeSingle();
  if (!colab) return { aviso: `Nenhum colaborador tem o crachá ${c} ainda. O vínculo passa a valer quando ele for cadastrado.` };
  const primeiro = (x: string) => x.trim().split(/\s+/)[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (primeiro(colab.nome as string) !== primeiro(nome) && !confirmado)
    return { confirmar: `O crachá ${c} é do colaborador ${colab.nome}, e este gestor se chama ${nome}. Se não for a mesma pessoa, corrija o crachá: as justificativas de ${colab.nome} passariam a ser tratadas como de alguém da gestão. É a mesma pessoa?` };
  return null;
}

// ------------------------------------------------------------------
export async function POST(req: Request, { params }: Params) {
  const p = await preparar(req, params, true);
  if ('resposta' in p) return p.resposta;
  const { rec, db, ctx } = p;
  if (rec.semCriar) return erro('Não é possível criar por aqui.', 405);
  const corpo = await corpoJson(req);
  const v = validarCampos(rec.campos, corpo, false);
  if ('erro' in v) return erro(v.erro!);
  const dados = v.dados!;
  if (!(await checarRefs(db, ctx, rec, dados))) return erro('Seleção inválida.');
  const eArea = await checarArea(db, ctx, rec, dados);
  if (eArea) return erro(eArea);
  if (rec.id === 'colaboradores') {
    dados.cadastro_origem = 'rh';
    dados.cadastro_status ??= 'aprovado';
  }

  if (rec.id === 'colaboradores' && ctx.empresa.limite_colaboradores !== null) {
    const { count } = await db.from('colaboradores').select('id', { count: 'exact', head: true }).eq('empresa_id', ctx.empresa.id).eq('ativo', true);
    if ((count ?? 0) >= ctx.empresa.limite_colaboradores) return erro(`Limite do plano atingido (${ctx.empresa.limite_colaboradores} colaboradores ativos).`, 402);
  }
  if (rec.id === 'delegacoes' && (dados.fim as string) < (dados.inicio as string)) return erro('O fim deve ser depois do início.');
  let avisoCracha: string | null = null;
  if (rec.id === 'gestores') {
    const cc = await checarCrachaGestor(db, ctx.empresa.id, dados.cracha, String(dados.nome ?? ''), null, corpo.confirmar_cracha === true);
    if (cc?.erro) return erro(cc.erro, 409);
    if (cc?.confirmar) return NextResponse.json({ erro: cc.confirmar, confirmar_cracha: true }, { status: 409 });
    avisoCracha = cc?.aviso ?? null;
  }

  const { data, error } = await db.from(rec.tabela).insert({ ...dados, empresa_id: ctx.empresa.id }).select('id').single();
  if (error) {
    if (error.code === '23505') return erro(`Já existe um ${rec.singular} com esses dados.`, 409);
    console.error(error);
    return erro('Não foi possível salvar.', 500);
  }

  let aviso: string | null = null;
  if (rec.id === 'gestores') {
    const e = await gravarEscopos(db, ctx, data.id, corpo.escopos);
    if (e) aviso = e;
    // Convite por e-mail para criar a senha (se ainda não tiver login)
    // (sai pelo próprio sistema, com a forma de envio da empresa: Graph, SMTP ou Resend)
    const conv = await enviarLinkAcesso(db, { email: String(dados.email), nome: String(dados.nome ?? ''), empresa: ctx.empresa, tipo: 'convite' });
    if (conv.userId) await db.from('gestores').update({ user_id: conv.userId }).eq('id', data.id);
    if (conv.erro) aviso = `Cadastrado, mas o e-mail com o link de acesso não saiu: ${conv.erro} Depois de resolver, use "Enviar link de acesso" no cadastro da pessoa.`;
    else if (conv.jaTinhaLogin) aviso = 'Esta pessoa já tinha login: enviamos um link para ela redefinir a senha, se precisar.';
  }

  await auditar(db, { empresaId: ctx.empresa.id, ator: ator(ctx), acao: `${rec.id}.criado`, entidade: rec.id, entidadeId: data.id, detalhes: dados, req });
  return ok({ id: data.id, aviso: [aviso, avisoCracha].filter(Boolean).join(' ') || null });
}

// ------------------------------------------------------------------
export async function PATCH(req: Request, { params }: Params) {
  const p = await preparar(req, params, true);
  if ('resposta' in p) return p.resposta;
  const { rec, db, ctx } = p;
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!RE_UUID.test(id)) return erro('Registro inválido.');
  const corpo = await corpoJson(req);
  const v = validarCampos(rec.campos, corpo, true);
  if ('erro' in v) return erro(v.erro!);
  const dados = v.dados!;
  if (!(await checarRefs(db, ctx, rec, dados))) return erro('Seleção inválida.');

  const { data: antes } = await db.from(rec.tabela).select('*').eq('id', id).eq('empresa_id', ctx.empresa.id).maybeSingle();
  if (!antes) return erro('Registro não encontrado.', 404);
  const eArea = await checarArea(db, ctx, rec, dados, antes);
  if (eArea) return erro(eArea);
  if (rec.id === 'colaboradores' && 'cadastro_status' in dados && !dados.cadastro_status) delete dados.cadastro_status;
  if (rec.id === 'colaboradores' && dados.cadastro_status && dados.cadastro_status !== antes.cadastro_status) {
    dados.validado_por = ctx.id;
    dados.validado_em = new Date().toISOString();
    if (dados.cadastro_status === 'aprovado') dados.cadastro_motivo_recusa = null;
  }

  let avisoCracha: string | null = null;
  if (rec.id === 'gestores' && 'cracha' in dados && dados.cracha !== antes.cracha) {
    const cc = await checarCrachaGestor(db, ctx.empresa.id, dados.cracha, String(dados.nome ?? antes.nome), id, corpo.confirmar_cracha === true);
    if (cc?.erro) return erro(cc.erro, 409);
    if (cc?.confirmar) return NextResponse.json({ erro: cc.confirmar, confirmar_cracha: true }, { status: 409 });
    avisoCracha = cc?.aviso ?? null;
  }
  if (rec.id === 'gestores' && id === ctx.id && (dados.ativo === false || (dados.cargo && dados.cargo !== ctx.cargo)))
    return erro('Você não pode desativar nem mudar o próprio cargo. Peça a outro administrador.');
  if (rec.id === 'solicitacoes' && dados.status && dados.status !== 'aberta') {
    dados.respondido_por = ctx.id;
    dados.respondido_em = new Date().toISOString();
  }
  if (rec.id === 'colaboradores' && dados.ativo === true && !antes.ativo && ctx.empresa.limite_colaboradores !== null) {
    const { count } = await db.from('colaboradores').select('id', { count: 'exact', head: true }).eq('empresa_id', ctx.empresa.id).eq('ativo', true);
    if ((count ?? 0) >= ctx.empresa.limite_colaboradores) return erro('Limite do plano atingido.', 402);
  }

  if (Object.keys(dados).length) {
    const { error } = await db.from(rec.tabela).update(dados).eq('id', id).eq('empresa_id', ctx.empresa.id);
    if (error) {
      if (error.code === '23505') return erro(`Já existe um ${rec.singular} com esses dados.`, 409);
      console.error(error);
      return erro('Não foi possível salvar.', 500);
    }
  }
  if (rec.id === 'gestores') {
    const e = await gravarEscopos(db, ctx, id, corpo.escopos);
    if (e) return erro(e);
    // Bloqueia/libera o login junto com o cadastro (offboarding)
    if (typeof dados.ativo === 'boolean' && antes.user_id) {
      await db.auth.admin.updateUserById(antes.user_id, { ban_duration: dados.ativo ? 'none' : '876000h' });
    }
  }

  const mudou = Object.fromEntries(Object.entries(dados).filter(([k, v2]) => JSON.stringify(antes[k]) !== JSON.stringify(v2)));
  await auditar(db, { empresaId: ctx.empresa.id, ator: ator(ctx), acao: `${rec.id}.alterado`, entidade: rec.id, entidadeId: id, detalhes: { ...mudou, escopos: corpo.escopos ? 'alterados' : undefined }, req });
  return ok({ aviso: avisoCracha });
}

// ------------------------------------------------------------------
export async function DELETE(req: Request, { params }: Params) {
  const p = await preparar(req, params, true);
  if ('resposta' in p) return p.resposta;
  const { rec, db, ctx } = p;
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!RE_UUID.test(id)) return erro('Registro inválido.');
  if (!rec.apagar) return erro('Não é possível apagar este registro.', 405);
  if (rec.id === 'gestores' && id === ctx.id) return erro('Você não pode se desativar.');

  if (rec.apagar === 'desativar') {
    const extra = rec.id === 'colaboradores' ? { desligado_em: new Date().toISOString().slice(0, 10) } : {};
    await db.from(rec.tabela).update({ ativo: false, ...extra }).eq('id', id).eq('empresa_id', ctx.empresa.id);
    if (rec.id === 'gestores') {
      const { data: g } = await db.from('gestores').select('user_id').eq('id', id).maybeSingle();
      if (g?.user_id) await db.auth.admin.updateUserById(g.user_id, { ban_duration: '876000h' });
    }
  } else {
    await db.from(rec.tabela).delete().eq('id', id).eq('empresa_id', ctx.empresa.id);
  }
  await auditar(db, { empresaId: ctx.empresa.id, ator: ator(ctx), acao: `${rec.id}.${rec.apagar === 'desativar' ? 'desativado' : 'excluido'}`, entidade: rec.id, entidadeId: id, req });
  return ok();
}
