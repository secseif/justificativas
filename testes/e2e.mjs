// Testes de ponta a ponta contra o app rodando em localhost:3100 + Supabase local
import { createHmac } from 'crypto';
import { readFileSync } from 'fs';

const APP = 'http://localhost:3100';
const SB = 'http://localhost:54321';
const env = Object.fromEntries(readFileSync('/var/tmp/sb/chaves.env', 'utf8').trim().split('\n').map((l) => l.split(/=(.*)/s).slice(0, 2)));
const SERVICE = env.SERVICE;
const ANON = env.ANON;
const resultados = [];
const t = (nome, ok, extra = '') => { resultados.push({ nome, ok }); console.log(`${ok ? 'OK  ' : 'FALHOU'} ${nome}${extra ? ' — ' + extra : ''}`); };

async function j(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  let corpo; try { corpo = await r.json(); } catch { corpo = null; }
  return { s: r.status, j: corpo, h: r.headers };
}
const G = (tk) => ({ Authorization: `Bearer ${tk}` });
const api = (tk, rota, method = 'GET', body) => j(APP + rota, { method, headers: G(tk), body });
const sql = async (q) => (await import('child_process')).execSync(`psql -h /var/tmp/pgtest -p 5499 -U postgres -d sb -At -c ${JSON.stringify(q)}`).toString().trim();

// ---------- TOTP ----------
function b32(s) { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of s.replace(/=+$/, '')) bits += a.indexOf(c).toString(2).padStart(5, '0'); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); }
function totp(secret) { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = createHmac('sha1', b32(secret)).update(c).digest(); const o = h[h.length - 1] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0'); }

async function login(email, senha) {
  const r = await j(`${SB}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON }, body: { email, password: senha } });
  return r.j?.access_token;
}
async function mfaAal2(token) {
  const e = await j(`${SB}/auth/v1/factors`, { method: 'POST', headers: G(token), body: { factor_type: 'totp', friendly_name: 'teste' + Date.now() } });
  const ch = await j(`${SB}/auth/v1/factors/${e.j.id}/challenge`, { method: 'POST', headers: G(token), body: {} });
  const v = await j(`${SB}/auth/v1/factors/${e.j.id}/verify`, { method: 'POST', headers: G(token), body: { challenge_id: ch.j.id, code: totp(e.j.totp.secret) } });
  return { token: v.j?.access_token, segredo: e.j.totp.secret, fator: e.j.id };
}
async function definirSenha(email, senha) {
  const id = await sql(`select id from auth.users where email='${email}'`);
  if (id) await j(`${SB}/auth/v1/admin/users/${id}`, { method: 'PUT', headers: { ...G(SERVICE), apikey: SERVICE }, body: { password: senha, email_confirm: true } });
  else await j(`${SB}/auth/v1/admin/users`, { method: 'POST', headers: { ...G(SERVICE), apikey: SERVICE }, body: { email, password: senha, email_confirm: true } });
}
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cuiaba' }).format(new Date());
const dia = (d) => { const x = new Date(hoje + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };

// Colaborador (cookie)
class Colab {
  constructor() { this.cookie = ''; }
  async req(rota, method = 'GET', body) {
    const r = await fetch(APP + rota, { method, headers: { 'Content-Type': 'application/json', cookie: this.cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0];
    let c; try { c = await r.json(); } catch { c = null; } return { s: r.status, j: c };
  }
}

// =====================================================================
console.log('\n== 1. Administrador, verificação em duas etapas');
let admin = await login('admin@acme.com', 'SenhaForte123!');
t('admin entra com senha', !!admin);
let r = await api(admin, '/api/gestor');
t('painel pede MFA obrigatória para admin', r.j?.precisaMfa === true);
r = await api(admin, '/api/admin/setores');
t('admin sem MFA é bloqueado na administração', r.s === 403, r.j?.erro);
const m = await mfaAal2(admin); admin = m.token;
r = await api(admin, '/api/admin/setores');
t('admin com MFA acessa administração', r.s === 200);

console.log('\n== 2. Cadastros');
const criar = async (rec, body) => { const x = await api(admin, `/api/admin/${rec}`, 'POST', body); if (x.s !== 200) console.log('   ', rec, x.j); return x.j?.id; };
const sProd = await criar('setores', { nome: 'Produção', ativo: true, email_destino: 'rh.producao@acme.com' });
const sLog = await criar('setores', { nome: 'Logística', ativo: true });
const t1 = await criar('turnos', { nome: '1º Turno', inicio: '06:00', fim: '14:00', intervalo_min: 60, ativo: true });
const t2 = await criar('turnos', { nome: '2º Turno', inicio: '14:00', fim: '22:00', intervalo_min: 60, ativo: true });
const t3 = await criar('turnos', { nome: '3º Turno', inicio: '22:00', fim: '06:00', intervalo_min: 60, ativo: true });
t('cria setores e turnos', !!(sProd && sLog && t1 && t2 && t3));
r = await api(admin, '/api/admin/setores', 'POST', { nome: 'Produção' });
t('bloqueia setor duplicado', r.s === 409);
r = await api(admin, '/api/admin/setores', 'POST', { nome: 'X', email_destino: 'nao-e-email' });
t('valida e-mail do setor', r.s === 400);

const gL = await criar('gestores', { nome: 'Léo Líder', email: 'lider@acme.com', cargo: 'lider', ativo: true, notif_email: true, escopos: [{ setor_id: sProd, turno_id: t1 }] });
const gA = await criar('gestores', { nome: 'Aline Analista', email: 'analista@acme.com', cargo: 'analista', ativo: true, escopos: [{ setor_id: sProd, turno_id: null }] });
const gS = await criar('gestores', { nome: 'Sérgio Supervisor', email: 'sup@acme.com', cargo: 'supervisor', ativo: true, escopos: [{ setor_id: sProd, turno_id: null }] });
const gC = await criar('gestores', { nome: 'Carla Coordenadora', email: 'coord@acme.com', cargo: 'coordenador', ativo: true, escopos: [{ setor_id: sLog, turno_id: null }] });
t('cria gestores com área', !!(gL && gA && gS && gC));
const emails = (() => { try { return readFileSync('/var/tmp/sb/emails.log', 'utf8'); } catch { return ''; } })();
t('convites enviados por e-mail (SMTP)', (emails.match(/lider@acme.com|sup@acme.com/g) ?? []).length >= 2);
t('login do gestor vinculado (user_id)', (await sql(`select count(*) from gestores where user_id is not null and email='lider@acme.com'`)) === '1');

r = await api(admin, '/api/admin/regras', 'POST', { nome: 'Falta na Produção: 2 etapas', setor_id: sProd, tipo: 'falta', cargos_nivel1: ['lider', 'analista'], cargos_nivel2: ['supervisor', 'coordenador'], ativo: true });
t('cria regra de 2 etapas', r.s === 200);

r = await api(admin, '/api/admin/acoes', 'POST', {
  acao: 'importar', criarFaltantes: false, desativarAusentes: false,
  linhas: [
    { nome: 'João Pereira', cracha: '10482', matricula: 'M1', setor: 'Produção', turno: '1º Turno', nascimento: '15/04/1990', email: 'joao@x.com' },
    { nome: 'Ana Souza', cracha: '11207', setor: 'Produção', turno: '2º Turno', nascimento: '1992-01-20' },
    { nome: 'Caio Lima', cracha: '09931', setor: 'Logística', turno: '3º Turno', nascimento: '01/01/1985' },
    { nome: 'Sem Setor', cracha: '999', setor: 'Inexistente', turno: '1º Turno' },
  ],
});
t('importa planilha (3 ok, 1 erro)', r.j?.criados === 3 && r.j?.erros?.length === 1, JSON.stringify({ c: r.j?.criados, e: r.j?.erros?.length }));
r = await api(admin, '/api/admin/colaboradores?busca=Jo');
t('lista colaboradores sem expor hash do PIN', r.j?.linhas?.[0] && r.j.linhas[0].pin_definido === false && !String(JSON.stringify(r.j)).includes('scrypt'));

for (const e of ['lider', 'analista', 'sup', 'coord']) await definirSenha(`${e}@acme.com`, 'SenhaForte123!');
const lider = await login('lider@acme.com', 'SenhaForte123!');
const analista = await login('analista@acme.com', 'SenhaForte123!');
const sup = await login('sup@acme.com', 'SenhaForte123!');
const coord = await login('coord@acme.com', 'SenhaForte123!');
t('gestores entram (sem MFA obrigatória para liderança)', !!(lider && analista && sup && coord));
for (const tk of [lider, analista, sup, coord]) await api(tk, '/api/gestor', 'POST', { acao: 'termo' });

console.log('\n== 3. Colaborador: primeiro acesso, PIN, LGPD');
const joao = new Colab();
r = await joao.req('/api/colaborador/entrar', 'POST', { slug: 'acme', cracha: '10482', pin: '' });
t('sem PIN: pede primeiro acesso', r.s === 409 && r.j?.primeiroAcesso);
r = await joao.req('/api/colaborador/primeiro-acesso', 'POST', { slug: 'acme', cracha: '10482', nascimento: '1990-04-16', pin: '4826', aceite: true });
t('primeiro acesso com nascimento errado é recusado', r.s === 401);
r = await joao.req('/api/colaborador/primeiro-acesso', 'POST', { slug: 'acme', cracha: '10482', nascimento: '1990-04-15', pin: '1234', aceite: true });
t('PIN fraco (sequência) é recusado', r.s === 400, r.j?.erro);
r = await joao.req('/api/colaborador/primeiro-acesso', 'POST', { slug: 'acme', cracha: '10482', nascimento: '1990-04-15', pin: '4826', aceite: true });
t('primeiro acesso cria PIN e entra', r.s === 200 && joao.cookie.startsWith('sj_colab='));
r = await joao.req('/api/colaborador/eu');
t('colaborador vê dados e motivos', r.j?.colaborador?.nome === 'João Pereira' && r.j?.motivos?.length === 8 && r.j?.termoPendente === false);

console.log('\n== 4. Envio de justificativas');
r = await joao.req('/api/justificativas', 'POST', { tipo: 'saida_antecipada', data: hoje, hora_saida: '12:00', categoria: 'Transporte / trânsito', motivo: 'Ônibus' });
const jSaida = r.j?.id;
t('envia saída antecipada', r.s === 200 && !!jSaida);
t('calcula 120 min fora da jornada (turno 06–14)', (await sql(`select minutos from justificativas where id='${jSaida}'`)) === '120');
r = await joao.req('/api/justificativas', 'POST', { tipo: 'saida_antecipada', data: hoje, hora_saida: '12:30', categoria: 'Transporte / trânsito' });
t('bloqueia duplicidade (mesmo dia e tipo)', r.s === 400 && /já tem/.test(r.j?.erro ?? ''), r.j?.erro);
r = await joao.req('/api/justificativas', 'POST', { tipo: 'chegada_atrasada', data: dia(-5), hora_chegada: '07:00', categoria: 'Transporte / trânsito' });
t('bloqueia retroativa fora do prazo (48h)', r.s === 400, r.j?.erro);
r = await joao.req('/api/justificativas', 'POST', { tipo: 'intervalo', data: dia(3), hora_saida: '10:00', hora_retorno: '11:30', categoria: 'Saúde / consulta médica', motivo: 'Exame' });
t('pedido futuro vira "antecipada" e pede comprovante', r.s === 200 && r.j?.modalidade === 'antecipada' && r.j?.exige_anexo === true);
const jInterv = r.j?.id;
t('intervalo: 90 min', (await sql(`select minutos from justificativas where id='${jInterv}'`)) === '90');
r = await joao.req('/api/justificativas', 'POST', { tipo: 'falta', data: dia(-1), categoria: 'Saúde / consulta médica' });
const jFalta = r.j?.id;
t('falta na Produção usa regra de 2 etapas', r.s === 200 && r.j?.niveis === 2);
t('falta: 420 min (8h − 1h intervalo)', (await sql(`select minutos from justificativas where id='${jFalta}'`)) === '420');
r = await joao.req('/api/justificativas', 'POST', { tipo: 'chegada_atrasada', data: hoje, hora_chegada: '06:40', categoria: 'Outro' });
t('"Outro" exige descrição', r.s === 400);

const caio = new Colab();
await caio.req('/api/colaborador/primeiro-acesso', 'POST', { slug: 'acme', cracha: '09931', nascimento: '1985-01-01', pin: '7391', aceite: true });
r = await caio.req('/api/justificativas', 'POST', { tipo: 'chegada_atrasada', data: hoje, hora_chegada: '23:15', categoria: 'Transporte / trânsito' });
const jCaio = r.j?.id;
t('turno da madrugada (22–06): atraso de 75 min', (await sql(`select minutos from justificativas where id='${jCaio}'`)) === '75');

console.log('\n== 5. Visibilidade por setor/turno (RLS no banco)');
const ver = async (tk) => {
  const x = await j(`${SB}/rest/v1/justificativas?select=colaborador_nome`, { headers: { ...G(tk), apikey: ANON } });
  return [...new Set((x.j ?? []).map((y) => y.colaborador_nome))].sort().join(',');
};
t('líder P/1º turno vê só João', (await ver(lider)) === 'João Pereira', await ver(lider));
t('coordenadora da Logística vê só Caio', (await ver(coord)) === 'Caio Lima', await ver(coord));
t('anônimo não vê nada', (await j(`${SB}/rest/v1/justificativas?select=id`, { headers: { Authorization: `Bearer ${ANON}`, apikey: ANON } })).s !== 200);

console.log('\n== 6. Aprovação');
r = await api(lider, '/api/decidir', 'POST', { id: jCaio, acao: 'aprovar' });
t('líder não aprova outro setor', r.s === 403, r.j?.erro);
r = await api(lider, '/api/decidir', 'POST', { id: jSaida, acao: 'recusar', comentario: 'x' });
t('recusa exige motivo', r.s === 400);
r = await api(lider, '/api/decidir', 'POST', { id: jSaida, acao: 'aprovar' });
t('líder aprova saída (1 etapa)', r.s === 200 && r.j?.status === 'aprovado' && r.j?.final === true);
t('e-mail do RH falhou (Resend bloqueado aqui) e o sistema avisou', typeof r.j?.aviso === 'string' && r.j.aviso.includes('Reenviar'));
r = await api(analista, '/api/decidir', 'POST', { id: jSaida, acao: 'aprovar' });
t('segunda decisão na mesma é rejeitada', r.s === 409);

r = await api(lider, '/api/decidir', 'POST', { id: jFalta, acao: 'aprovar' });
t('falta: líder aprova etapa 1', r.s === 200 && r.j?.final === false && r.j?.nivel === 2);
r = await api(analista, '/api/decidir', 'POST', { id: jFalta, acao: 'aprovar' });
t('falta: analista não aprova etapa 2 (cargo)', r.s === 403, r.j?.erro);
r = await api(sup, '/api/decidir', 'POST', { id: jFalta, acao: 'aprovar' });
t('falta: supervisor aprova etapa 2', r.s === 200 && r.j?.status === 'aprovado');
t('registra as 2 etapas', (await sql(`select count(*) from aprovacoes where justificativa_id='${jFalta}'`)) === '2');

r = await api(sup, '/api/decidir', 'POST', { id: jInterv, acao: 'recusar', comentario: 'Pedido sem atestado. Traga o comprovante do exame.' });
t('supervisor recusa com motivo', r.s === 200 && r.j?.status === 'recusado');
r = await joao.req('/api/colaborador/eu');
t('colaborador vê o motivo da recusa', r.j?.historico?.some((h) => h.status === 'recusado' && h.motivo_recusa?.includes('atestado')));

console.log('\n== 7. Substituição (férias) e escalonamento');
r = await api(coord, '/api/gestor/delegacao', 'POST', { substituto_id: gL, inicio: dia(-1), fim: dia(5) });
t('coordenadora define substituto', r.s === 200);
t('líder passa a ver a Logística', (await ver(lider)).includes('Caio Lima'), await ver(lider));
r = await api(lider, '/api/decidir', 'POST', { id: jCaio, acao: 'aprovar' });
t('líder aprova no lugar da coordenadora', r.s === 200);
t('aprovação registra "em nome de"', (await sql(`select count(*) from aprovacoes where justificativa_id='${jCaio}' and em_nome_de='${gC}'`)) === '1');

const ana = new Colab();
await ana.req('/api/colaborador/primeiro-acesso', 'POST', { slug: 'acme', cracha: '11207', nascimento: '1992-01-20', pin: '5093', aceite: true });
r = await ana.req('/api/justificativas', 'POST', { tipo: 'chegada_atrasada', data: hoje, hora_chegada: '14:30', categoria: 'Transporte / trânsito' });
const jAna = r.j?.id;
await sql(`update regras_aprovacao set ativo=false where tipo='falta'`);
await sql(`update justificativas set cargos_nivel1='{lider}', criado_em=now()-interval '30 hours' where id='${jAna}'`);
r = await api(sup, '/api/decidir', 'POST', { id: jAna, acao: 'aprovar' });
t('antes do escalonamento, supervisor não aprova etapa só de líder', r.s === 403);
r = await j(`${APP}/api/cron/escalonar`, { headers: { Authorization: 'Bearer errado' } });
t('tarefa agendada exige segredo', r.s === 401);
r = await j(`${APP}/api/cron/escalonar`, { headers: { Authorization: 'Bearer cron-teste' } });
t('escalonamento sobe pendência parada >24h', r.j?.escaladas === 1, JSON.stringify(r.j));
r = await api(sup, '/api/decidir', 'POST', { id: jAna, acao: 'aprovar' });
t('depois de escalada, supervisor aprova', r.s === 200);

console.log('\n== 8. Relatórios, alertas e extratos');
const rpc = async (tk, fn, args) => j(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...G(tk), apikey: ANON }, body: args });
r = await rpc(sup, 'rel_agregado', { p_de: dia(-30), p_ate: dia(30), p_status: 'todas' });
t('relatório agregado do supervisor (Produção)', r.s === 200 && r.j?.total >= 3 && Array.isArray(r.j?.ranking), `total=${r.j?.total}`);
const rl = await rpc(lider, 'rel_agregado', { p_de: dia(-30), p_ate: dia(30), p_status: 'todas' });
t('relatório do líder respeita a área', rl.j?.ranking?.every((x) => ['João Pereira', 'Caio Lima'].includes(x.nome)));
r = await rpc(sup, 'rel_mensal', { p_meses: 12 });
t('visão mensal', r.s === 200 && Array.isArray(r.j));
await sql(`update empresas set recorrencia_qtd=3, recorrencia_dias=30`);
r = await rpc(sup, 'alertas_recorrencia', {});
t('recusadas não contam para recorrência (João tem 2 válidas)', r.s === 200 && !r.j?.some((a) => a.nome === 'João Pereira'));
await joao.req('/api/justificativas', 'POST', { tipo: 'chegada_atrasada', data: hoje, hora_chegada: '06:20', categoria: 'Transporte / trânsito' });
t('alerta de recorrência sai uma única vez por pessoa na janela', (await sql(`select count(*) from auditoria where acao='alerta.recorrencia'`)) === '1', await sql(`select count(*) from auditoria where acao='alerta.recorrencia'`));
r = await rpc(sup, 'alertas_recorrencia', {});
t('alerta de recorrência (João com 3+)', r.s === 200 && r.j?.some((a) => a.nome === 'João Pereira'), JSON.stringify(r.j?.map((a) => a.nome + ':' + a.qtd)));
r = await api(lider, `/api/extrato?escopo=setor&setor=${sProd}&de=${dia(-30)}&ate=${dia(30)}`);
t('líder não baixa extrato', r.s === 403);
r = await api(sup, `/api/extrato?escopo=setor&setor=${sProd}&de=${dia(-30)}&ate=${dia(30)}&status=todas`);
t('supervisor baixa extrato do setor', r.s === 200 && r.j?.linhas?.length >= 3);
r = await api(sup, `/api/extrato?escopo=setor&setor=${sLog}&de=${dia(-30)}&ate=${dia(30)}`);
t('supervisor não baixa extrato de outro setor', r.s === 403 || r.j?.linhas?.length === 0);
t('extrato registrado na auditoria', Number(await sql(`select count(*) from auditoria where acao='extrato.gerado'`)) >= 1);

console.log('\n== 9. Segurança do colaborador');
const intruso = new Colab();
for (let i = 0; i < 5; i++) r = await intruso.req('/api/colaborador/entrar', 'POST', { slug: 'acme', cracha: '10482', pin: String(1000 + i * 7) });
t('bloqueia PIN após 5 erros', r.s === 423, r.j?.erro);
r = await joao.req('/api/colaborador/entrar', 'POST', { slug: 'acme', cracha: '10482', pin: '4826' });
t('PIN correto também bloqueado durante a trava', r.s === 423);
r = await api(admin, '/api/admin/acoes', 'POST', { acao: 'redefinir_pin', id: await sql(`select id from colaboradores where cracha='10482'`) });
t('RH redefine PIN', r.s === 200);
r = await (new Colab()).req('/api/justificativas', 'POST', { tipo: 'falta', data: hoje, categoria: 'Outro', motivo: 'x' });
t('sem sessão não envia', r.s === 401);
r = await fetch(`${APP}/api/justificativas`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: 'sj_colab=forjado.assinatura' }, body: '{}' });
t('cookie forjado é rejeitado', r.status === 401);

console.log('\n== 10. LGPD e auditoria');
r = await caio.req('/api/colaborador/lgpd');
t('colaborador baixa todos os seus dados', r.s === 200 && r.j?.cadastro?.nome === 'Caio Lima' && Array.isArray(r.j?.justificativas));
r = await caio.req('/api/colaborador/lgpd', 'POST', { tipo: 'correcao', descricao: 'Meu turno está errado no cadastro.' });
t('abre solicitação LGPD', r.s === 200);
r = await api(admin, '/api/admin/solicitacoes');
t('RH vê a solicitação', r.j?.linhas?.length === 1);
let erroAud = ''; try { await sql(`update auditoria set acao='x' where id=(select min(id) from auditoria)`); } catch (e) { erroAud = String(e.stderr ?? e); }
t('auditoria não pode ser alterada', erroAud.includes('não podem ser alterados'));
t('auditoria registra acessos e decisões', Number(await sql(`select count(distinct acao) from auditoria`)) >= 10, await sql(`select count(*) from auditoria`) + ' registros');

console.log('\n== 11. Integrações (API pública)');
r = await api(admin, '/api/admin/acoes', 'POST', { acao: 'criar_chave', nome: 'Ponto', escopos: ['leitura', 'ponto'] });
const chave = r.j?.chave;
t('cria chave de API', /^jst_[0-9a-f]{10}_/.test(chave ?? ''));
r = await j(`${APP}/api/v1/justificativas?status=aprovado&nao_sincronizadas=true`, { headers: G(chave) });
t('ponto lê aprovadas não sincronizadas', r.s === 200 && r.j?.itens?.length >= 3, `n=${r.j?.itens?.length}`);
t('motivo de saúde não vai para integração', r.j?.itens?.filter((i) => i.categoria.startsWith('Saúde')).every((i) => i.motivo === null));
r = await j(`${APP}/api/v1/justificativas/${jSaida}/sincronizado`, { method: 'POST', headers: G(chave) });
t('ponto confirma lançamento', r.s === 200);
r = await j(`${APP}/api/v1/colaboradores`, { method: 'PUT', headers: G(chave), body: { colaboradores: [{ nome: 'X', cracha: '1', setor: 'Produção', turno: '1º Turno' }] } });
t('chave sem permissão "cadastro" não sincroniza', r.s === 403);
r = await j(`${APP}/api/v1/justificativas`, { headers: G('jst_0000000000_invalidainvalidainvalida') });
t('chave inválida é rejeitada', r.s === 401);
r = await api(admin, '/api/admin/webhooks', 'POST', { nome: 'Teste', url: 'https://127.0.0.1:9/hook', eventos: ['justificativa.criada'], ativo: true });
await joao.req('/api/colaborador/primeiro-acesso', 'POST', { slug: 'acme', cracha: '10482', nascimento: '1990-04-15', pin: '8264', aceite: true });
r = await joao.req('/api/justificativas', 'POST', { tipo: 'chegada_adiantada', data: hoje, hora_chegada: '05:30', categoria: 'Transporte / trânsito' });
t('webhook com falha fica na fila de nova tentativa', (await sql(`select count(*) from webhook_entregas where entregue_em is null and proxima_tentativa is not null`)) === '1');

console.log('\n== 12. Multiempresa (SaaS) e retenção');
r = await api(admin, '/api/plataforma', 'POST', { nome: 'Beta Ltda', slug: 'beta', admin_nome: 'Bia', admin_email: 'bia@beta.com', limite: 2 });
t('plataforma cria nova empresa', r.s === 200);
await definirSenha('bia@beta.com', 'SenhaForte123!');
let bia = await login('bia@beta.com', 'SenhaForte123!');
bia = (await mfaAal2(bia)).token;
t('admin da Beta não vê nada da ACME', (await ver(bia)) === '');
r = await api(bia, '/api/admin/colaboradores');
t('administração da Beta começa vazia', r.j?.total === 0);
await j(`${APP}/api/admin/setores`, { method: 'POST', headers: G(bia), body: { nome: 'Adm', ativo: true } });
await j(`${APP}/api/admin/turnos`, { method: 'POST', headers: G(bia), body: { nome: 'Único', ativo: true } });
r = await api(bia, '/api/admin/acoes', 'POST', { acao: 'importar', linhas: [1, 2, 3].map((i) => ({ nome: 'P' + i, cracha: 'b' + i, setor: 'Adm', turno: 'Único' })) });
t('limite do plano (2 colaboradores) é respeitado', r.j?.criados === 2 && r.j?.erros?.length === 1);
r = await joao.req('/api/colaborador/entrar', 'POST', { slug: 'beta', cracha: '10482', pin: '8264' });
t('crachá da ACME não entra na Beta', r.s === 401);

await sql(`insert into justificativas (empresa_id,colaborador_id,setor_id,turno_id,turno_nome,colaborador_nome,colaborador_cracha,data,tipo,categoria,modalidade,cargos_nivel1,status) select empresa_id,id,setor_id,turno_id,'t',nome,cracha,current_date - interval '7 years','falta','Outro','retroativa','{lider}','aprovado' from colaboradores where cracha='09931'`);
r = await j(`${APP}/api/cron/diario`, { headers: { Authorization: 'Bearer cron-teste' } });
t('rotina diária roda', r.s === 200, JSON.stringify(r.j));
t('retenção apaga dados com mais de 5 anos', (await sql(`select count(*) from justificativas where data < current_date - interval '6 years'`)) === '0');

// ---------------------------------------------------------------------
const falhas = resultados.filter((x) => !x.ok);
console.log(`\n${resultados.length - falhas.length}/${resultados.length} testes passaram`);
if (falhas.length) { console.log('Falharam:', falhas.map((f) => f.nome)); process.exit(1); }
