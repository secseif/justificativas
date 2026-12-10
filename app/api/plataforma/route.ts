import { superadmin } from '@/lib/superadmin';
import { enviarLinkAcesso } from '@/lib/acesso';
import { auditar } from '@/lib/auditoria';
import { urlApp } from '@/lib/empresa';
import { corpoJson, erro, ok, texto } from '@/lib/http';
import { agoraNoFuso } from '@/lib/tempo';
import { excluirEmpresa, DIAS_SOMENTE_LEITURA } from '@/lib/piloto';
import type { Empresa } from '@/lib/empresa';

const somaDias = (data: string, n: number) => { const d = new Date(data + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export const dynamic = 'force-dynamic';

/**
 * Painel do dono da plataforma (SaaS): cria e gerencia empresas-clientes.
 * Acesso: e-mails em SUPERADMIN_EMAILS + login com verificação em duas etapas.
 */
export async function GET(req: Request) {
  const s = await superadmin(req);
  if ('erro' in s) return erro(s.erro!, s.status);
  const { data: empresas } = await s.db
    .from('empresas')
    .select('id, nome, slug, plano, limite_colaboradores, ativo, criado_em, dominio, situacao, piloto_fim, exclusao_em')
    .order('criado_em', { ascending: false });
  const ids = (empresas ?? []).map((e) => e.id);
  const contagens: Record<string, { colaboradores: number; mes: number }> = {};
  const inicioMes = new Date().toISOString().slice(0, 8) + '01';
  for (const id of ids) {
    const [{ count: c }, { count: j }] = await Promise.all([
      s.db.from('colaboradores').select('id', { count: 'exact', head: true }).eq('empresa_id', id).eq('ativo', true),
      s.db.from('justificativas').select('id', { count: 'exact', head: true }).eq('empresa_id', id).gte('data', inicioMes),
    ]);
    contagens[id] = { colaboradores: c ?? 0, mes: j ?? 0 };
  }
  const { data: exclusoes } = await s.db.from('plataforma_exclusoes').select('protocolo, empresa_nome, empresa_slug, motivo, executado_em, arquivos, contagens').order('executado_em', { ascending: false }).limit(50);
  return ok({ empresas: (empresas ?? []).map((e) => ({ ...e, ...contagens[e.id] })), exclusoes: exclusoes ?? [] });
}

/** Cria empresa + primeiro administrador (recebe convite por e-mail) */
export async function POST(req: Request) {
  const s = await superadmin(req);
  if ('erro' in s) return erro(s.erro!, s.status);
  const b = await corpoJson(req);
  const nome = texto(b.nome, 120);
  const slug = texto(b.slug, 40).toLowerCase();
  const adminNome = texto(b.admin_nome, 120);
  const adminEmail = texto(b.admin_email, 200).toLowerCase();
  const plano = texto(b.plano, 40) || 'padrao';
  const limite = b.limite ? Number(b.limite) : null;
  const pilotoDias = b.piloto_dias === undefined || b.piloto_dias === '' ? 90 : Number(b.piloto_dias);
  if (!(pilotoDias >= 0 && pilotoDias <= 365)) return erro('Dias de piloto: de 0 (assinatura) a 365.');
  if (!nome || !/^[a-z0-9-]{2,40}$/.test(slug)) return erro('Nome e apelido (letras minúsculas, números e hífen).');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) || !adminNome) return erro('Informe nome e e-mail do administrador.');

  const { data: antigo } = await s.db.from('empresa_apelidos_antigos').select('apelido').eq('apelido', slug).maybeSingle();
  if (antigo) return erro('Apelido já usado (é o link antigo de outra empresa).');
  const hoje = agoraNoFuso('America/Cuiaba').data;
  const ciclo = pilotoDias > 0 ? { situacao: 'piloto', piloto_fim: somaDias(hoje, pilotoDias) } : { situacao: 'ativa' };
  const { data: emp, error } = await s.db.from('empresas').insert({ nome, slug, plano, limite_colaboradores: limite, ...ciclo }).select('id').single();
  if (error) return erro(error.code === '23505' ? 'Apelido já usado.' : 'Falha ao criar empresa.');
  await s.db.rpc('preparar_empresa', { p_empresa: emp.id });
  const { data: g, error: ge } = await s.db.from('gestores').insert({ empresa_id: emp.id, nome: adminNome, email: adminEmail, cargo: 'admin' }).select('id').single();
  if (ge) return erro('Empresa criada, mas o e-mail do administrador já está em uso em outra empresa.');
  const { data: empNova } = await s.db.from('empresas').select('*').eq('id', emp.id).single();
  const conv = await enviarLinkAcesso(s.db, { email: adminEmail, nome: adminNome, empresa: empNova as Empresa, tipo: 'convite' });
  if (conv.userId) await s.db.from('gestores').update({ user_id: conv.userId }).eq('id', g.id);
  await auditar(s.db, { empresaId: emp.id, ator: { tipo: 'plataforma', id: null, nome: s.email }, acao: 'plataforma.empresa_criada', detalhes: { nome, slug, plano, limite, ...ciclo }, req });
  return ok({ id: emp.id, link: `${urlApp()}/e/${slug}`, aviso: conv.erro ? `O convite do administrador não saiu por e-mail: ${conv.erro}` : null });
}

/** Ativar/suspender, plano e limite; ciclo do piloto (estender, converter, somente leitura, excluir) */
export async function PATCH(req: Request) {
  const s = await superadmin(req);
  if ('erro' in s) return erro(s.erro!, s.status);
  const b = await corpoJson(req);
  const id = texto(b.id, 40);
  const { data: emp } = await s.db.from('empresas').select('*').eq('id', id).maybeSingle();
  if (!emp) return erro('Empresa não encontrada.', 404);
  const e = emp as Empresa;
  const ator = { tipo: 'plataforma' as const, id: null, nome: s.email };
  const limpaCiclo = { somente_leitura_desde: null, exclusao_em: null, aviso_fim_piloto_em: null, aviso_exclusao_em: null };

  // Exclusão imediata (ex.: pedido do cliente): exige digitar o apelido
  if (b.excluir !== undefined) {
    if (b.excluir !== e.slug) return erro('Para excluir, digite exatamente o apelido da empresa.');
    const r = await excluirEmpresa(s.db, e, texto(b.motivo, 300) || 'Pedido do cliente');
    return ok({ protocolo: r.protocolo });
  }
  if (b.acao === 'apelido') {
    const novo = texto(b.apelido, 40).toLowerCase();
    if (!/^[a-z0-9-]{2,40}$/.test(novo)) return erro('Apelido: de 2 a 40 letras minúsculas, números ou hífen.');
    if (novo === e.slug) return ok();
    const { error } = await s.db.rpc('trocar_apelido_empresa', { p_atual: e.slug, p_novo: novo });
    if (error) return erro(/em uso/.test(error.message) ? 'Este apelido já está em uso por outra empresa.' : 'Não foi possível trocar o apelido.');
    await auditar(s.db, { empresaId: id, ator, acao: 'plataforma.apelido', detalhes: { resumo: `Link trocado de /e/${e.slug} para /e/${novo} (o antigo continua redirecionando)` }, req });
    return ok({ mensagem: `Apelido trocado. Novo link: /e/${novo} (o antigo /e/${e.slug} continua funcionando).` });
  }
  if (b.acao === 'converter') {
    await s.db.from('empresas').update({ situacao: 'ativa', ...limpaCiclo }).eq('id', id);
    await auditar(s.db, { empresaId: id, ator, acao: 'plataforma.assinatura', detalhes: { resumo: 'Assinatura contratada: sistema liberado (fim do piloto / somente leitura cancelados)' }, req });
    return ok();
  }
  if (b.acao === 'estender') {
    const dias = Number(b.dias ?? 30);
    if (!(dias >= 1 && dias <= 180)) return erro('Estender de 1 a 180 dias.');
    const hoje = agoraNoFuso(e.fuso).data;
    const base = e.situacao === 'piloto' && e.piloto_fim && e.piloto_fim > hoje ? e.piloto_fim : hoje;
    const fim = somaDias(base, dias);
    await s.db.from('empresas').update({ situacao: 'piloto', piloto_fim: fim, ...limpaCiclo }).eq('id', id);
    await auditar(s.db, { empresaId: id, ator, acao: 'plataforma.piloto_estendido', detalhes: { resumo: `Piloto até ${fim.split('-').reverse().join('/')}` }, req });
    return ok();
  }
  if (b.acao === 'somente_leitura') {
    const exclusao = new Date(Date.now() + DIAS_SOMENTE_LEITURA * 86400000).toISOString();
    await s.db.from('empresas').update({ situacao: 'somente_leitura', somente_leitura_desde: new Date().toISOString(), exclusao_em: exclusao, aviso_exclusao_em: null }).eq('id', id);
    await auditar(s.db, { empresaId: id, ator, acao: 'plataforma.somente_leitura', detalhes: { resumo: `Somente leitura manual; exclusão prevista para ${exclusao.slice(0, 10).split('-').reverse().join('/')}` }, req });
    return ok();
  }
  const mud: Record<string, unknown> = {};
  if (typeof b.ativo === 'boolean') mud.ativo = b.ativo;
  if (b.plano) mud.plano = texto(b.plano, 40);
  if (b.limite !== undefined) mud.limite_colaboradores = b.limite === null || b.limite === '' ? null : Number(b.limite);
  await s.db.from('empresas').update(mud).eq('id', id);
  await auditar(s.db, { empresaId: id, ator: { tipo: 'plataforma', id: null, nome: s.email }, acao: 'plataforma.empresa_alterada', detalhes: mud, req });
  return ok();
}
