import { supabaseAdmin } from '@/lib/supabase-admin';
import { bloqueioEscrita } from '@/lib/piloto';
import { autenticarApi } from '@/lib/apikey';
import { importarColaboradores } from '@/lib/importacao';
import { auditar } from '@/lib/auditoria';
import { empresaPorId } from '@/lib/empresa';
import { corpoJson, erro, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** GET: lista colaboradores (paginado) */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const a = await autenticarApi(db, req, 'leitura');
  if ('erro' in a) return erro(a.erro, a.status);
  const p = new URL(req.url).searchParams;
  const pagina = Math.max(0, Number(p.get('pagina') ?? 0));
  const por = Math.min(1000, Math.max(1, Number(p.get('por') ?? 500)));
  const { data, count } = await db
    .from('colaboradores')
    .select('id, nome, cracha, matricula, email, ativo, desligado_em, setores(nome), areas(nome), turnos(nome)', { count: 'exact' })
    .eq('empresa_id', a.empresaId)
    .order('cracha')
    .range(pagina * por, pagina * por + por - 1);
  return ok({ itens: data ?? [], total: count ?? 0, pagina, por });
}

/**
 * PUT: sincroniza colaboradores com o ERP/folha (cria ou atualiza pelo crachá).
 * Corpo: { colaboradores: [{ nome, cracha, matricula, setor, area, turno, email, telefone, nascimento, ativo }],
 *          criar_setores_turnos: true, desativar_ausentes: false }
 */
export async function PUT(req: Request) {
  const db = supabaseAdmin();
  const a = await autenticarApi(db, req, 'cadastro');
  if ('erro' in a) return erro(a.erro, a.status);
  const b = await corpoJson(req);
  const linhas = Array.isArray(b.colaboradores) ? b.colaboradores : [];
  if (!linhas.length || linhas.length > 20000) return erro('Envie de 1 a 20.000 colaboradores.');
  const empresa = await empresaPorId(db, a.empresaId);
  const bl = empresa ? bloqueioEscrita(empresa) : null;
  if (bl) return erro(bl, 423);
  const res = await importarColaboradores(db, a.empresaId, linhas, {
    criarFaltantes: b.criar_setores_turnos === true,
    desativarAusentes: b.desativar_ausentes === true,
    limite: empresa?.limite_colaboradores ?? null,
  });
  await auditar(db, { empresaId: a.empresaId, ator: { tipo: 'api', id: a.chaveId, nome: a.nome }, acao: 'api.colaboradores_sincronizados', detalhes: { ...res, erros: res.erros.length }, req });
  return ok(res);
}
