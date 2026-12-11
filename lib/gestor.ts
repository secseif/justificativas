import 'server-only';
import type { Db } from './supabase-admin';
import { empresaPorId, type Empresa } from './empresa';
import { CARGOS_AMPLOS, CARGOS_MFA, nivelDoCargo, nivelVe } from './tipos';

export type Escopo = { setor_id: string; area_id: string | null; turno_id: string | null };

/** Se o crachá pertence a alguém da gestão (ativo), devolve o nome — para mandar ao painel em vez do app do colaborador */
export async function gestorAtivoPorCracha(db: Db, empresaId: string, cracha: string): Promise<{ nome: string } | null> {
  if (!cracha) return null;
  const { data } = await db
    .from('gestores')
    .select('nome')
    .eq('empresa_id', empresaId)
    .eq('cracha', cracha)
    .eq('ativo', true)
    .maybeSingle();
  return (data as { nome: string } | null) ?? null;
}

/** A própria pessoa ou alguém que delegou para ela hoje */
export type Pessoa = {
  gestor_id: string;
  nome: string;
  cargo: string;
  escopos: Escopo[];
  amplo: boolean;
  delegado: boolean;
};

export type GestorCtx = {
  id: string;
  nome: string;
  email: string;
  cargo: string;
  telefone: string | null;
  cracha: string | null;
  termo_versao: string | null;
  empresa: Empresa;
  pessoas: Pessoa[];
  aal: string;
};

type Resultado = { ctx: GestorCtx } | { erro: string; status: number };

function aalDoJwt(token: string) {
  try {
    const carga = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    return String(carga.aal ?? 'aal1');
  } catch {
    return 'aal1';
  }
}

/** Valida o login do Supabase e carrega o gestor com seus escopos (e delegações). */
export async function gestorDaRequisicao(db: Db, req: Request, opts: { ignorarMfa?: boolean } = {}): Promise<Resultado> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return { erro: 'Faça login.', status: 401 };
  const { data: auth } = await db.auth.getUser(token);
  const email = auth?.user?.email?.toLowerCase();
  if (!email) return { erro: 'Sessão expirada. Entre novamente.', status: 401 };

  const { data: g } = await db
    .from('gestores')
    .select('id, nome, email, cargo, telefone, cracha, termo_versao, empresa_id, ativo, gestor_escopos(setor_id, area_id, turno_id)')
    .ilike('email', email)
    .maybeSingle();
  if (!g || !g.ativo) return { erro: 'Acesso não autorizado.', status: 403 };
  const empresa = await empresaPorId(db, g.empresa_id);
  if (!empresa) return { erro: 'Empresa inativa.', status: 403 };

  const aal = aalDoJwt(token);
  if (!opts.ignorarMfa && CARGOS_MFA.includes(g.cargo) && empresa.exigir_mfa_gestao && aal !== 'aal2') {
    return { erro: 'Confirme a verificação em duas etapas.', status: 403 };
  }

  const hoje = new Date().toISOString().slice(0, 10);
  const { data: dels } = await db
    .from('delegacoes')
    .select('gestor_id, gestores!delegacoes_gestor_id_fkey(id, nome, cargo, ativo, gestor_escopos(setor_id, area_id, turno_id))')
    .eq('substituto_id', g.id)
    .lte('inicio', hoje)
    .gte('fim', hoje);

  const montar = (x: { id: string; nome: string; cargo: string; gestor_escopos: Escopo[] }, delegado: boolean): Pessoa => ({
    gestor_id: x.id,
    nome: x.nome,
    cargo: x.cargo,
    escopos: x.gestor_escopos ?? [],
    amplo: CARGOS_AMPLOS.includes(x.cargo) && (x.gestor_escopos ?? []).length === 0,
    delegado,
  });

  const pessoas: Pessoa[] = [montar(g as never, false)];
  for (const d of dels ?? []) {
    const dg = (d as unknown as { gestores: { id: string; nome: string; cargo: string; ativo: boolean; gestor_escopos: Escopo[] } }).gestores;
    if (dg?.ativo) pessoas.push(montar(dg, true));
  }

  return {
    ctx: {
      id: g.id,
      nome: g.nome,
      email: g.email,
      cargo: g.cargo,
      telefone: g.telefone,
      cracha: g.cracha ?? null,
      termo_versao: g.termo_versao,
      empresa,
      pessoas,
      aal,
    },
  };
}

/** Escopo cobre setor + área + turno? (mesma regra do RLS: área/turno vazios = todos) */
export function escopoCobre(e: Escopo, setorId: string, turnoId: string, areaId?: string | null) {
  // sem área no registro: quem cuida de qualquer área do setor também enxerga (nada fica órfão)
  return e.setor_id === setorId && (!e.area_id || !areaId || e.area_id === areaId) && (!e.turno_id || e.turno_id === turnoId);
}

export function pessoaCobre(p: Pessoa, setorId: string, turnoId: string, areaId?: string | null) {
  if (p.amplo) return true;
  return p.escopos.some((e) => escopoCobre(e, setorId, turnoId, areaId));
}

/** Maior nível hierárquico com que a pessoa atua hoje (inclui substituições) */
export function meuNivel(ctx: GestorCtx) {
  return Math.max(0, ...ctx.pessoas.map((p) => nivelDoCargo(p.cargo)));
}

/** Enxerga este setor/área/turno? (mesma regra do RLS). `nivel` = nível de quem registrou (0 = colaborador) */
export function podeVer(ctx: GestorCtx, setorId: string, turnoId: string, areaId?: string | null, nivel = 0, cracha?: string | null) {
  if (nivel > 0 && (!nivelVe(meuNivel(ctx), nivel) || (cracha && ctx.cracha === cracha))) return false;
  return ctx.pessoas.some((p) => pessoaCobre(p, setorId, turnoId, areaId));
}

/** Setores que o gestor enxerga por inteiro (null = todos) */
export function setoresVisiveis(ctx: GestorCtx): string[] | null {
  if (ctx.pessoas.some((p) => p.amplo)) return null;
  return [...new Set(ctx.pessoas.flatMap((p) => p.escopos.map((e) => e.setor_id)))];
}

export function temCargo(ctx: GestorCtx, cargos: string[]) {
  return cargos.includes(ctx.cargo);
}
