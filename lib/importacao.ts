import 'server-only';
import type { Db } from './supabase-admin';
import { RE_DATA } from './http';

export type LinhaImport = {
  nome?: unknown;
  cracha?: unknown;
  matricula?: unknown;
  setor?: unknown;
  area?: unknown;
  turno?: unknown;
  email?: unknown;
  telefone?: unknown;
  nascimento?: unknown;
  ativo?: unknown;
};

function dataBr(v: unknown) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (RE_DATA.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : undefined;
}

/**
 * Cria/atualiza colaboradores pelo crachá. Usado pela planilha da Administração
 * e pela API de sincronização com ERP/folha.
 */
export async function importarColaboradores(
  db: Db,
  empresaId: string,
  linhas: LinhaImport[],
  opts: { criarFaltantes: boolean; desativarAusentes: boolean; limite: number | null }
) {
  const erros: { linha: number; cracha: string; erro: string }[] = [];
  let criados = 0;
  let atualizados = 0;

  const [{ data: setores }, { data: turnos }, { data: areas }] = await Promise.all([
    db.from('setores').select('id, nome').eq('empresa_id', empresaId),
    db.from('turnos').select('id, nome').eq('empresa_id', empresaId),
    db.from('areas').select('id, nome, setor_id').eq('empresa_id', empresaId),
  ]);
  // Supabase devolve no máximo 1000 linhas por vez: busca em páginas
  const existentes: { id: string; cracha: string; ativo: boolean; data_nascimento: string | null; setor_id: string; area_id: string | null }[] = [];
  for (let off = 0; ; off += 1000) {
    const { data } = await db
      .from('colaboradores')
      .select('id, cracha, ativo, data_nascimento, setor_id, area_id')
      .eq('empresa_id', empresaId)
      .order('cracha')
      .range(off, off + 999);
    existentes.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const mapaSetor = new Map((setores ?? []).map((s) => [s.nome.trim().toLowerCase(), s.id as string]));
  const mapaTurno = new Map((turnos ?? []).map((t) => [t.nome.trim().toLowerCase(), t.id as string]));
  const mapaColab = new Map(existentes.map((c) => [c.cracha, c]));
  // área: chave "<setor_id>|<nome>"
  const mapaArea = new Map((areas ?? []).map((a) => [`${a.setor_id}|${a.nome.trim().toLowerCase()}`, a.id as string]));

  async function resolverArea(setorId: string, nome: string) {
    const k = `${setorId}|${nome.trim().toLowerCase()}`;
    if (mapaArea.has(k)) return mapaArea.get(k)!;
    if (!opts.criarFaltantes) return null;
    const { data } = await db.from('areas').insert({ empresa_id: empresaId, setor_id: setorId, nome: nome.trim() }).select('id').single();
    if (data) mapaArea.set(k, data.id);
    return data?.id ?? null;
  }
  let ativos = existentes.filter((c) => c.ativo).length;

  async function resolver(tabela: 'setores' | 'turnos', mapa: Map<string, string>, nome: string) {
    const k = nome.trim().toLowerCase();
    if (mapa.has(k)) return mapa.get(k)!;
    if (!opts.criarFaltantes) return null;
    const { data } = await db.from(tabela).insert({ empresa_id: empresaId, nome: nome.trim() }).select('id').single();
    if (data) mapa.set(k, data.id);
    return data?.id ?? null;
  }

  const vistos = new Set<string>();
  const lote: { linha: number; novo: boolean; dados: Record<string, unknown> }[] = [];
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    const cracha = String(l.cracha ?? '').trim();
    const nome = String(l.nome ?? '').trim();
    const n = i + 2; // linha da planilha (1 = cabeçalho)
    if (!cracha || !nome) {
      erros.push({ linha: n, cracha, erro: 'Nome e crachá são obrigatórios.' });
      continue;
    }
    if (vistos.has(cracha)) {
      erros.push({ linha: n, cracha, erro: 'Crachá repetido na planilha.' });
      continue;
    }
    vistos.add(cracha);
    const setorId = await resolver('setores', mapaSetor, String(l.setor ?? ''));
    const turnoId = await resolver('turnos', mapaTurno, String(l.turno ?? ''));
    if (!setorId) { erros.push({ linha: n, cracha, erro: `Setor "${l.setor ?? ''}" não existe.` }); continue; }
    if (!turnoId) { erros.push({ linha: n, cracha, erro: `Turno "${l.turno ?? ''}" não existe.` }); continue; }
    const nomeArea = String(l.area ?? '').trim();
    let areaId: string | null = null;
    if (nomeArea) {
      areaId = await resolverArea(setorId, nomeArea);
      if (!areaId) { erros.push({ linha: n, cracha, erro: `Área "${nomeArea}" não existe no setor "${l.setor ?? ''}".` }); continue; }
    }
    const nasc = dataBr(l.nascimento);
    if (nasc === undefined) { erros.push({ linha: n, cracha, erro: 'Data de nascimento inválida (use DD/MM/AAAA).' }); continue; }
    const email = String(l.email ?? '').trim().toLowerCase() || null;
    const tel = String(l.telefone ?? '').replace(/\D/g, '') || null;
    const ativo = l.ativo === undefined || l.ativo === '' ? true : !['0', 'false', 'nao', 'não', 'n', 'inativo'].includes(String(l.ativo).toLowerCase());

    const atual = mapaColab.get(cracha);
    // área em branco: mantém a atual se continuar no mesmo setor
    if (!nomeArea && atual && atual.setor_id === setorId) areaId = atual.area_id;
    if (!atual && opts.limite !== null && ativo && ativos >= opts.limite) {
      erros.push({ linha: n, cracha, erro: `Limite do plano (${opts.limite} colaboradores ativos) atingido.` });
      continue;
    }
    if (ativo && !atual?.ativo) ativos++;
    if (!ativo && atual?.ativo) ativos--;
    lote.push({
      linha: n,
      novo: !atual,
      dados: {
        empresa_id: empresaId,
        cracha,
        nome: nome.slice(0, 200),
        setor_id: setorId,
        area_id: areaId,
        turno_id: turnoId,
        cadastro_status: 'aprovado',
        matricula: String(l.matricula ?? '').trim() || null,
        email,
        telefone: tel,
        ativo,
        data_nascimento: nasc ?? atual?.data_nascimento ?? null,
      },
    });
  }

  // Grava em blocos de 500 (rápido mesmo com milhares de pessoas)
  for (let i = 0; i < lote.length; i += 500) {
    const bloco = lote.slice(i, i + 500);
    const { error } = await db.from('colaboradores').upsert(bloco.map((b) => b.dados), { onConflict: 'empresa_id,cracha' });
    if (error) {
      console.error(error);
      for (const b of bloco) erros.push({ linha: b.linha, cracha: String(b.dados.cracha), erro: 'Falha ao gravar.' });
    } else {
      criados += bloco.filter((b) => b.novo).length;
      atualizados += bloco.filter((b) => !b.novo).length;
    }
  }

  let desativados = 0;
  if (opts.desativarAusentes && erros.length === 0) {
    const ausentes = existentes.filter((c) => c.ativo && !vistos.has(c.cracha)).map((c) => c.id);
    for (let i = 0; i < ausentes.length; i += 500) {
      await db.from('colaboradores').update({ ativo: false, desligado_em: new Date().toISOString().slice(0, 10) }).in('id', ausentes.slice(i, i + 500));
    }
    desativados = ausentes.length;
  }
  return { criados, atualizados, desativados, erros };
}
