// Teste de carga · mede o tempo das telas e rotinas com os dados de scripts/carga/gerar.sql.
// USE SÓ EM AMBIENTE DE TESTE.
//   SUPABASE_URL=... ANON=... SERVICE=... APP=http://localhost:3000 CRON_SECRET=... node scripts/carga/medir.mjs
// Opcional: RODADAS=10 CONCORRENCIA=50 EMPRESA=carga-1
const SB = process.env.SUPABASE_URL ?? 'http://localhost:54321';
const APP = process.env.APP ?? 'http://localhost:3100';
const { ANON, SERVICE } = process.env;
const CRON = process.env.CRON_SECRET ?? 'cron-teste';
const RODADAS = Number(process.env.RODADAS ?? 10);
const CONC = Number(process.env.CONCORRENCIA ?? 50);
const EMP = process.env.EMPRESA ?? 'carga-1';
const N = EMP.replace('carga-', '');
const SENHA = 'CargaTeste!2026';
if (!ANON || !SERVICE) throw new Error('Defina ANON e SERVICE (chaves do Supabase de TESTE).');

const hoje = new Date().toISOString().slice(0, 10);
const diasAtras = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
const SELECT_JUST = 'id, data, tipo, setor_id, area_id, turno_nome, colaborador_nome, colaborador_cracha, hora_chegada, hora_saida, categoria, motivo, status, nivel_atual, decidido_em, decidido_por_desc, confirmacao, pergunta_em, email_enviado, email_erro, criado_em, setores(nome), decisor:gestores!justificativas_decidido_por_fkey(nome, cargo), anexos(id)';

async function http(url, init = {}) {
  const t = performance.now();
  const r = await fetch(url, init);
  const txt = await r.text();
  const ms = performance.now() - t;
  let j = null;
  try { j = JSON.parse(txt); } catch {}
  return { s: r.status, j, ms, h: r.headers };
}

async function garantirLogin(email) {
  await http(`${SB}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: SENHA, email_confirm: true }) });
  const r = await http(`${SB}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: SENHA }) });
  if (!r.j?.access_token) throw new Error(`login ${email}: ${JSON.stringify(r.j)}`);
  return r.j.access_token;
}

const rest = (tk, path, extra = {}) => http(`${SB}/rest/v1/${path}`, { ...extra, headers: { apikey: ANON, Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json', ...(extra.headers ?? {}) } });

function estat(v) {
  const o = [...v].sort((a, b) => a - b);
  const q = (p) => o[Math.min(o.length - 1, Math.floor(p * o.length))];
  return { p50: Math.round(q(0.5)), p95: Math.round(q(0.95)), max: Math.round(o[o.length - 1]) };
}

const linhas = [];
async function medir(nome, fn, limiteMs) {
  const tempos = [];
  let info = '';
  for (let i = 0; i < RODADAS; i++) {
    const r = await fn();
    if (r.s >= 400) throw new Error(`${nome}: HTTP ${r.s} ${JSON.stringify(r.j).slice(0, 200)}`);
    tempos.push(r.ms);
    info = Array.isArray(r.j) ? `${r.j.length} linha(s)` : r.h?.get('content-range') ?? '';
  }
  const e = estat(tempos);
  linhas.push({ teste: nome, ...e, ok: e.p95 <= limiteMs ? 'OK' : `ACIMA de ${limiteMs} ms`, info });
  console.log(`${e.p95 <= limiteMs ? '✓' : '✗'} ${nome.padEnd(58)} p50 ${String(e.p50).padStart(5)} ms  p95 ${String(e.p95).padStart(5)} ms  ${info}`);
}

console.log(`\nTeste de carga em ${EMP} · ${RODADAS} rodadas por item\n`);
// sem verificação em duas etapas para os perfis amplos (só no teste)
await http(`${SB}/rest/v1/empresas?slug=like.carga-*`, { method: 'PATCH', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ exigir_mfa_gestao: false }) });

const perfis = {};
for (const [cargo, k] of [['lider', 1], ['supervisor', 61], ['coordenador', 81], ['gerente', 91], ['rh', 96], ['diretoria', 99]]) perfis[cargo] = await garantirLogin(`${cargo}${k}.e${N}@carga.test`);

for (const [cargo, tk] of Object.entries(perfis)) {
  await medir(`[${cargo}] Pendentes (tela inicial)`, () => rest(tk, `justificativas?select=${encodeURIComponent(SELECT_JUST)}&status=eq.pendente&order=criado_em.asc&limit=500`), 800);
  await medir(`[${cargo}] Contador de pendências`, () => rest(tk, 'justificativas?select=id&status=eq.pendente', { method: 'HEAD', headers: { Prefer: 'count=exact' } }), 500);
  await medir(`[${cargo}] Histórico · últimos 30 dias (1ª página)`, () => rest(tk, `justificativas?select=${encodeURIComponent(SELECT_JUST)}&data=gte.${diasAtras(30)}&data=lte.${hoje}&order=data.desc,criado_em.desc&offset=0&limit=50`), 800);
  await medir(`[${cargo}] Histórico · 12 meses (página 10)`, () => rest(tk, `justificativas?select=${encodeURIComponent(SELECT_JUST)}&data=gte.${diasAtras(365)}&data=lte.${hoje}&order=data.desc,criado_em.desc&offset=450&limit=50`), 1200);
  await medir(`[${cargo}] Relatório agregado · 12 meses`, () => rest(tk, 'rpc/rel_agregado', { method: 'POST', body: JSON.stringify({ p_de: diasAtras(365), p_ate: hoje, p_setor: null, p_turno: null, p_tipo: null, p_colab: null, p_status: 'validas', p_area: null }) }), 2000);
  if (['coordenador', 'gerente', 'rh', 'diretoria'].includes(cargo)) await medir(`[${cargo}] Visão geral · 12 meses`, () => rest(tk, 'rpc/rel_mensal', { method: 'POST', body: JSON.stringify({ p_meses: 12 }) }), 2000);
  await medir(`[${cargo}] Alertas de recorrência`, () => rest(tk, 'rpc/alertas_recorrencia', { method: 'POST', body: '{}' }), 2000);
  await medir(`[${cargo}] API do painel (/api/gestor)`, () => http(`${APP}/api/gestor`, { headers: { Authorization: `Bearer ${tk}` } }), 1500);
}

await medir('[sistema] Verificação de saúde (/api/saude)', () => http(`${APP}/api/saude`), 1500);

// Pico: CONC gestores abrindo o painel ao mesmo tempo (troca de turno)
{
  const lideres = [];
  for (let k = 2; k <= Math.min(CONC, 60); k++) lideres.push(await garantirLogin(`lider${k}.e${N}@carga.test`));
  const base = lideres.length;
  while (lideres.length < CONC) lideres.push(lideres[lideres.length % base]);
  const t = performance.now();
  const rs = await Promise.all(lideres.map((tk) => rest(tk, `justificativas?select=${encodeURIComponent(SELECT_JUST)}&status=eq.pendente&order=criado_em.asc&limit=500`)));
  const total = performance.now() - t;
  const e = estat(rs.map((r) => r.ms));
  const falhas = rs.filter((r) => r.s >= 400).length;
  for (const r of rs.filter((x) => x.s >= 400).slice(0, 3)) console.log('  falha:', r.s, JSON.stringify(r.j).slice(0, 200));
  linhas.push({ teste: `[pico] ${CONC} gestores abrindo Pendentes ao mesmo tempo`, ...e, ok: falhas === 0 && e.p95 <= 3000 ? 'OK' : `falhas ${falhas}`, info: `total ${Math.round(total)} ms` });
  console.log(`${falhas === 0 && e.p95 <= 3000 ? '✓' : '✗'} [pico] ${CONC} gestores simultâneos · p50 ${e.p50} ms p95 ${e.p95} ms · total ${Math.round(total)} ms · falhas ${falhas}`);
}

// Rotina de 15 min com 10 empresas grandes
{
  const r = await http(`${APP}/api/cron/emails`, { headers: { Authorization: `Bearer ${CRON}` } });
  linhas.push({ teste: '[rotina] Fila de 15 min (todas as empresas)', p50: Math.round(r.ms), p95: Math.round(r.ms), max: Math.round(r.ms), ok: r.s === 200 && r.ms < 45000 ? 'OK' : `HTTP ${r.s}`, info: JSON.stringify(r.j).slice(0, 120) });
  console.log(`${r.s === 200 ? '✓' : '✗'} [rotina] fila de 15 min: ${Math.round(r.ms)} ms ${JSON.stringify(r.j).slice(0, 160)}`);
}

// Aprovação em lote: supervisor aprova 50 de uma vez
{
  const tk = perfis.supervisor;
  const p = await rest(tk, 'justificativas?select=id&status=eq.pendente&limit=50');
  const ids = (p.j ?? []).map((x) => x.id);
  if (ids.length) {
    const r = await http(`${APP}/api/decidir/lote`, { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ids, acao: 'aprovar' }) });
    const okN = (r.j?.resultados ?? []).filter((x) => x.ok).length;
    linhas.push({ teste: `[lote] Aprovar ${ids.length} de uma vez`, p50: Math.round(r.ms), p95: Math.round(r.ms), max: Math.round(r.ms), ok: r.s === 200 ? 'OK' : `HTTP ${r.s}`, info: `${okN} aprovadas · ${Math.round(r.ms / ids.length)} ms cada` });
    console.log(`${r.s === 200 ? '✓' : '✗'} [lote] ${ids.length} aprovações em ${Math.round(r.ms)} ms (${okN} ok)`);
  }
}

const { writeFileSync } = await import('fs');
writeFileSync(new URL('./resultado.json', import.meta.url), JSON.stringify({ quando: new Date().toISOString(), empresa: EMP, rodadas: RODADAS, linhas }, null, 2));
const acima = linhas.filter((l) => l.ok !== 'OK');
console.log(`\n${linhas.length - acima.length}/${linhas.length} dentro da meta. Resultado em scripts/carga/resultado.json`);
process.exit(acima.length ? 1 : 0);
