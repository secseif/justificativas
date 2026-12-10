import { superadmin } from '@/lib/superadmin';
import { verificarSaude } from '@/lib/monitor';
import { corpoJson, erro, ok, texto, RE_UUID } from '@/lib/http';
import { responderComoSuporte } from '@/lib/suporte';

export const dynamic = 'force-dynamic';

/** Saúde do sistema, erros agrupados, rotinas e chamados de suporte (painel /plataforma) */
export async function GET(req: Request) {
  const s = await superadmin(req);
  if ('erro' in s) return erro(s.erro!, s.status);
  const [saude, erros, rotinas, chamados] = await Promise.all([
    verificarSaude(s.db),
    s.db.from('erros_sistema').select('id, origem, mensagem, detalhe, rota, contagem, primeiro_em, ultimo_em, resolvido, empresas(nome)').order('resolvido').order('ultimo_em', { ascending: false }).limit(60),
    s.db.from('rotinas_execucoes').select('*').order('rotina'),
    s.db.from('chamados').select('id, protocolo, empresa_nome, origem, nome, contato, assunto, mensagem, pagina, status, resposta, criado_em, ultima_atividade_em, novidade_suporte').order('status').order('ultima_atividade_em', { ascending: false }).limit(100),
  ]);
  return ok({ saude, erros: erros.data ?? [], rotinas: rotinas.data ?? [], chamados: chamados.data ?? [] });
}

export async function PATCH(req: Request) {
  const s = await superadmin(req);
  if ('erro' in s) return erro(s.erro!, s.status);
  const b = await corpoJson(req);
  if (b.acao === 'resolver_erro') {
    const ids = (Array.isArray(b.ids) ? b.ids : [b.id]).map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (!ids.length) return erro('Informe o erro.');
    await s.db.from('erros_sistema').update({ resolvido: true, resolvido_em: new Date().toISOString() }).in('id', ids);
    return ok({ resolvidos: ids.length });
  }
  if (b.acao === 'chamado') {
    const id = String(b.id ?? '');
    if (!RE_UUID.test(id)) return erro('Chamado inválido.');
    const status = String(b.status ?? '');
    if (!['aberto', 'em_andamento', 'resolvido'].includes(status)) return erro('Situação inválida.');
    const r = await responderComoSuporte(s.db, id, { texto: texto(b.resposta, 3000) || null, status, notificar: b.notificar !== false });
    if ('erro' in r) return erro(r.erro, r.codigo);
    return ok({ status: r.status });
  }
  return erro('Ação inválida.');
}
