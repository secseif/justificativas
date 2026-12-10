import 'server-only';
import { createHash, randomBytes } from 'crypto';
import type { Db } from './supabase-admin';
import type { Empresa } from './empresa';
import { ipDe } from './http';

export const HEADER_QUIOSQUE = 'x-quiosque';

export function novaChaveQuiosque() {
  const chave = 'qk_' + randomBytes(24).toString('base64url');
  return { chave, hash: hashChave(chave) };
}

export function hashChave(chave: string) {
  return createHash('sha256').update(chave).digest('hex');
}

/** Quiosque cadastrado de onde veio a requisição (cabeçalho com a chave guardada no aparelho) */
export async function quiosqueDaRequisicao(db: Db, req: Request, empresaId: string) {
  const chave = req.headers.get(HEADER_QUIOSQUE);
  if (!chave || !/^qk_[A-Za-z0-9_-]{20,60}$/.test(chave)) return null;
  const { data } = await db
    .from('quiosques')
    .select('id, nome, unidade_id')
    .eq('empresa_id', empresaId)
    .eq('chave_hash', hashChave(chave))
    .eq('ativo', true)
    .maybeSingle();
  if (!data) return null;
  await db.from('quiosques').update({ ultimo_uso: new Date().toISOString() }).eq('id', data.id);
  return data as { id: string; nome: string; unidade_id: string | null };
}

export type Unidade = { id: string | null; nome: string; cerca_lat: number | null; cerca_lng: number | null; cerca_raio_m: number; redes: string | null };

/** Unidades da empresa (ou o centro antigo, configurado direto na empresa, se ainda não houver unidades) */
async function unidadesDaEmpresa(db: Db, e: Empresa): Promise<Unidade[]> {
  const { data } = await db.from('unidades').select('id, nome, cerca_lat, cerca_lng, cerca_raio_m, redes').eq('empresa_id', e.id).eq('ativo', true);
  if (data?.length) return data as Unidade[];
  if ((e.cerca_lat !== null && e.cerca_lat !== undefined) || e.redes_empresa?.trim())
    return [{ id: null, nome: 'unidade', cerca_lat: e.cerca_lat ?? null, cerca_lng: e.cerca_lng ?? null, cerca_raio_m: e.cerca_raio_m ?? 1500, redes: e.redes_empresa ?? null }];
  return [];
}

/** O app deve pedir a localização? (alguma unidade tem centro configurado) */
export async function temCercaConfigurada(db: Db, e: Empresa) {
  return (await unidadesDaEmpresa(db, e)).some((u) => u.cerca_lat !== null && u.cerca_lng !== null);
}

/** Unidade(s) que valem para esta justificativa: a da área, senão a do setor, senão qualquer unidade da empresa */
async function unidadesAlvo(db: Db, e: Empresa, alvo?: { setor_id: string; area_id: string | null }) {
  const todas = await unidadesDaEmpresa(db, e);
  if (!alvo || !todas.some((u) => u.id)) return todas;
  const [{ data: area }, { data: setor }] = await Promise.all([
    alvo.area_id ? db.from('areas').select('unidade_id').eq('id', alvo.area_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from('setores').select('unidade_id').eq('id', alvo.setor_id).maybeSingle(),
  ]);
  const id = (area as { unidade_id: string | null } | null)?.unidade_id ?? (setor as { unidade_id: string | null } | null)?.unidade_id ?? null;
  const u = id ? todas.find((x) => x.id === id) : null;
  return u ? [u] : todas;
}

/** Distância em metros entre dois pontos (fórmula de haversine) */
export function distanciaM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

function ipv4ParaNum(ip: string) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

/** O IP está em alguma das redes da empresa? Aceita "177.10.20.30", "177.10.20.0/24" ou prefixo "177.10." */
export function ipNaRede(ip: string, redes?: string | null) {
  if (!ip || !redes) return false;
  const limpo = ip.replace(/^::ffff:/, '');
  for (const r of redes.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean)) {
    if (r.includes('/')) {
      const [base, bitsTxt] = r.split('/');
      const bits = Number(bitsTxt);
      const a = ipv4ParaNum(limpo);
      const b = ipv4ParaNum(base);
      if (a === null || b === null || !(bits >= 0 && bits <= 32)) continue;
      const mascara = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      if (((a & mascara) >>> 0) === ((b & mascara) >>> 0)) return true;
    } else if (limpo === r || (r.endsWith('.') && limpo.startsWith(r)) || (r.endsWith(':') && limpo.startsWith(r))) {
      return true;
    }
  }
  return false;
}

export type Local = { lat?: number; lng?: number; precisao?: number; erro?: string };

/** O que fica gravado: nunca as coordenadas, só distância, precisão e se estava dentro */
export type Origem = {
  canal: 'quiosque' | 'celular';
  quiosque?: string;
  unidade?: string;
  gps: 'dentro' | 'fora' | 'impreciso' | 'negado' | 'sem_cerca';
  distancia_m?: number;
  precisao_m?: number;
  rede_empresa: boolean;
  ip: string;
  presente: boolean;
  verificavel: boolean;
  texto: string;
};

const fmtDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${m} m`);
const daUnidade = (u?: Unidade | null) => (u && u.id ? `da unidade ${u.nome}` : 'da unidade');

/**
 * De onde a pessoa confirmou, comparando com a unidade da justificativa (área › setor › empresa).
 * Presente = quiosque cadastrado da unidade (ou da empresa toda), GPS dentro do raio, ou rede da unidade.
 */
export async function avaliarOrigem(
  db: Db, req: Request, empresa: Empresa, local: Local | null | undefined, alvo?: { setor_id: string; area_id: string | null }
): Promise<Origem> {
  const [quiosque, unidades] = await Promise.all([quiosqueDaRequisicao(db, req, empresa.id), unidadesAlvo(db, empresa, alvo)]);
  const ip = ipDe(req);
  const idsAlvo = new Set(unidades.map((u) => u.id));
  const quiosqueValido = !!quiosque && (!quiosque.unidade_id || idsAlvo.has(quiosque.unidade_id));
  const redeU = unidades.find((u) => ipNaRede(ip, u.redes));
  const comCerca = unidades.filter((u) => u.cerca_lat !== null && u.cerca_lng !== null);

  let gps: Origem['gps'] = 'sem_cerca';
  let distancia: number | undefined;
  let precisao: number | undefined;
  let maisPerto: Unidade | undefined;
  const coordsOk = local && typeof local.lat === 'number' && typeof local.lng === 'number' && Math.abs(local.lat) <= 90 && Math.abs(local.lng) <= 180;
  if (!coordsOk) {
    gps = comCerca.length ? 'negado' : 'sem_cerca';
  } else if (comCerca.length) {
    // a unidade em que a pessoa está dentro, ou a mais próxima
    const medidas = comCerca.map((u) => ({ u, d: distanciaM(local!.lat!, local!.lng!, u.cerca_lat!, u.cerca_lng!) }));
    const dentro = medidas.filter((m) => m.d <= m.u.cerca_raio_m).sort((a, b) => a.d - b.d)[0];
    const escolhida = dentro ?? medidas.sort((a, b) => a.d - b.d)[0];
    maisPerto = escolhida.u;
    distancia = escolhida.d;
    precisao = typeof local!.precisao === 'number' ? Math.round(local!.precisao) : undefined;
    if (precisao !== undefined && precisao > 1000) gps = 'impreciso';
    else gps = dentro ? 'dentro' : 'fora';
  }

  const presente = quiosqueValido || gps === 'dentro' || !!redeU;
  const verificavel = comCerca.length > 0 || unidades.some((u) => u.redes?.trim()) || quiosqueValido;
  const unidadeDaPresenca = gps === 'dentro' ? maisPerto : redeU ?? (quiosqueValido && quiosque?.unidade_id ? unidades.find((u) => u.id === quiosque.unidade_id) : undefined);

  const partes: string[] = [];
  if (quiosque) partes.push(`pelo quiosque ${quiosque.nome}${quiosqueValido ? '' : ' (de outra unidade)'}`);
  else partes.push('pelo celular/computador');
  if (gps === 'dentro') partes.push(`dentro ${daUnidade(maisPerto)} (a ${fmtDist(distancia!)}${precisao !== undefined ? `, precisão ${precisao} m` : ''})`);
  else if (gps === 'fora') partes.push(`FORA ${daUnidade(maisPerto)} (a ${fmtDist(distancia!)})`);
  else if (gps === 'impreciso') partes.push(`localização imprecisa (precisão ${precisao} m)`);
  else if (gps === 'negado' && !quiosqueValido) partes.push('localização não autorizada');
  if (redeU) partes.push(`rede ${redeU.id ? `da unidade ${redeU.nome}` : 'da empresa'}`);
  if (!verificavel) partes.push('presença não verificada (unidade não configurada)');

  return {
    canal: quiosque ? 'quiosque' : 'celular',
    quiosque: quiosque?.nome,
    unidade: unidadeDaPresenca?.id ? unidadeDaPresenca.nome : undefined,
    gps,
    distancia_m: distancia,
    precisao_m: precisao,
    rede_empresa: !!redeU,
    ip,
    presente,
    verificavel,
    texto: partes.join(', '),
  };
}
