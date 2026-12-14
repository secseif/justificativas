'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { CARGOS, fmtData } from '@/lib/tipos';
import { api, hojeISO, fotoParaDataUrl } from '../cliente';
import Modal from '../Modal';
import { CadastrarMfa } from './Mfa';
import { Avatar } from './Avatar';
import type { Contexto } from './tipos';

function chaveUint8(base64: string) {
  const p = '='.repeat((4 - (base64.length % 4)) % 4);
  const b = atob((base64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...b].map((c) => c.charCodeAt(0)));
}

type Del = { id: string; inicio: string; fim: string; motivo?: string | null; substituto?: { nome: string; cargo: string }; titular?: { nome: string; cargo: string } };

export default function MinhaConta({ ctx, aoMudar }: { ctx: Contexto; aoMudar: () => void }) {
  const sb = supabaseBrowser();
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null);
  const [prefs, setPrefs] = useState({ notif_email: ctx.gestor.notif_email, notif_push: ctx.gestor.notif_push, notif_whatsapp: ctx.gestor.notif_whatsapp, resumo_diario: !!ctx.gestor.resumo_diario, telefone: ctx.gestor.telefone ?? '' });
  const [fatores, setFatores] = useState<{ id: string; friendly_name?: string; created_at: string }[]>([]);
  const [cadastrandoMfa, setCadastrandoMfa] = useState(false);
  const [pushAqui, setPushAqui] = useState<'sim' | 'nao' | 'indisponivel'>('nao');
  const [dels, setDels] = useState<{ minhas: Del[]; substituo: Del[]; colegas: { id: string; nome: string; cargo: string }[] } | null>(null);
  const [nova, setNova] = useState({ substituto_id: '', inicio: hojeISO(), fim: hojeISO(7), motivo: '' });
  const [senha, setSenha] = useState('');
  const [salvandoFoto, setSalvandoFoto] = useState(false);

  async function trocarFoto(f?: File | null) {
    if (!f) return;
    setMsg(null);
    setSalvandoFoto(true);
    try {
      const dataUrl = await fotoParaDataUrl(f, 256);
      const r = await api('/api/gestor', { method: 'PATCH', body: { foto_url: dataUrl } });
      if (!r.ok) throw new Error(r.j.erro || 'Erro ao salvar.');
      setMsg({ t: 'ok', m: 'Foto atualizada.' });
      aoMudar();
    } catch (e) {
      setMsg({ t: 'erro', m: (e as Error).message || 'Não foi possível salvar a foto.' });
    } finally {
      setSalvandoFoto(false);
    }
  }
  async function removerFoto() {
    const r = await api('/api/gestor', { method: 'PATCH', body: { foto_url: null } });
    if (r.ok) {
      setMsg({ t: 'ok', m: 'Foto removida.' });
      aoMudar();
    }
  }

  async function carregarFatores() {
    const { data } = await sb.auth.mfa.listFactors();
    setFatores((data?.totp ?? []) as never);
  }
  async function carregarDels() {
    const r = await api<NonNullable<typeof dels>>('/api/gestor/delegacao');
    if (r.ok) setDels(r.j);
  }

  useEffect(() => {
    carregarFatores();
    carregarDels();
    (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !ctx.pushChave) return setPushAqui('indisponivel');
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setPushAqui(sub ? 'sim' : 'nao');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function salvarPrefs() {
    const r = await api('/api/gestor', { method: 'PATCH', body: prefs });
    setMsg(r.ok ? { t: 'ok', m: 'Preferências salvas.' } : { t: 'erro', m: r.j.erro || 'Erro.' });
    if (r.ok) aoMudar();
  }

  async function ativarPush() {
    try {
      if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted')
        return setMsg({ t: 'erro', m: 'Permissão de notificação negada no navegador.' });
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveUint8(ctx.pushChave!) });
      const r = await api('/api/gestor/push', { method: 'POST', body: sub.toJSON() });
      if (!r.ok) throw new Error(r.j.erro);
      setPushAqui('sim');
      setMsg({ t: 'ok', m: 'Este aparelho vai receber notificações.' });
    } catch (e) {
      setMsg({ t: 'erro', m: `Não foi possível ativar: ${(e as Error).message || 'erro'}. No iPhone, primeiro adicione o site à tela de início.` });
    }
  }

  async function desativarPush() {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await api('/api/gestor/push', { method: 'DELETE', body: { endpoint: sub.endpoint } });
      await sub.unsubscribe();
    }
    setPushAqui('nao');
  }

  async function criarDel(e: React.FormEvent) {
    e.preventDefault();
    const r = await api('/api/gestor/delegacao', { method: 'POST', body: nova });
    setMsg(r.ok ? { t: 'ok', m: 'Substituto definido. A pessoa foi avisada por e-mail.' } : { t: 'erro', m: r.j.erro || 'Erro.' });
    if (r.ok) carregarDels();
  }

  async function trocarSenha(e: React.FormEvent) {
    e.preventDefault();
    if (senha.length < 10) return setMsg({ t: 'erro', m: 'Use ao menos 10 caracteres.' });
    const { error } = await sb.auth.updateUser({ password: senha });
    setMsg(error ? { t: 'erro', m: error.message } : { t: 'ok', m: 'Senha alterada.' });
    if (!error) setSenha('');
  }

  const ehAprovador = ctx.atuacao.some((a) => ['lider', 'analista', 'coordenador', 'supervisor', 'gerente'].includes(a.cargo) && !a.delegado);

  return (
    <div className="grade-rel">
      {msg && <div className={`aviso ${msg.t === 'ok' ? 'ok' : 'erro'} painel-sec largo`} role="status" style={{ padding: '10px 12px' }}>{msg.m}</div>}

      <section className="painel-sec">
        <h2>Meu perfil</h2>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <Avatar foto={ctx.gestor.foto_url} nome={ctx.gestor.nome} tamanho={64} />
          <div style={{ minWidth: 0 }}>
            <strong>{ctx.gestor.nome}</strong>
            <br />
            <span className="meta">{CARGOS[ctx.gestor.cargo] ?? ctx.gestor.cargo}</span>
            <br />
            <span className="meta" style={{ wordBreak: 'break-all' }}>{ctx.gestor.email}</span>
          </div>
        </div>
        <div className="acoes" style={{ marginTop: 10, gap: 8 }}>
          <label className="btn pequeno" style={{ cursor: 'pointer' }}>
            {salvandoFoto ? 'Enviando…' : ctx.gestor.foto_url ? 'Trocar foto' : 'Adicionar foto'}
            <input type="file" accept="image/*" hidden disabled={salvandoFoto} onChange={(e) => trocarFoto(e.target.files?.[0])} />
          </label>
          {ctx.gestor.foto_url && <button className="btn pequeno perigo" onClick={removerFoto}>Remover</button>}
        </div>
        <p className="meta">Seu nome, cargo e e-mail de acesso são definidos pela empresa. Para corrigir, fale com o administrador.</p>
      </section>

      <section className="painel-sec">
        <h2>Minha área</h2>
        {ctx.atuacao.map((a, i) => (
          <div key={i} className="leitura">
            <strong>{a.delegado ? `Substituindo ${a.nome}` : a.nome}</strong> · {CARGOS[a.cargo]}
            <br />
            <span className="meta">{a.amplo ? 'Empresa inteira' : a.escopos.map((e) => `${e.setor}${e.area ? ` › ${e.area}` : ''}${e.turno ? ` (${e.turno})` : ''}`).join(', ') || 'Sem área definida — fale com o administrador'}</span>
          </div>
        ))}
      </section>

      <section className="painel-sec">
        <h2>Verificação em duas etapas</h2>
        <p className="meta">{ctx.mfaObrigatorio ? 'Obrigatória para o seu cargo.' : 'Recomendada: protege o acesso a dados de colaboradores.'}</p>
        {fatores.length > 0 ? (
          <>
            <div className="aviso ok">Ativada com app autenticador desde {fmtData(fatores[0].created_at)}.</div>
            {!ctx.mfaObrigatorio && (
              <button className="btn pequeno perigo" onClick={async () => { await sb.auth.mfa.unenroll({ factorId: fatores[0].id }); carregarFatores(); }}>Desativar</button>
            )}
          </>
        ) : (
          <button className="btn pequeno" onClick={() => setCadastrandoMfa(true)}>Ativar agora</button>
        )}
      </section>

      <section className="painel-sec">
        <h2>Como quero ser avisado</h2>
        <label className="check"><input type="checkbox" checked={prefs.notif_email} onChange={(e) => setPrefs({ ...prefs, notif_email: e.target.checked })} /> E-mail</label>
        <label className="check"><input type="checkbox" checked={prefs.notif_push} onChange={(e) => setPrefs({ ...prefs, notif_push: e.target.checked })} /> Notificação no celular/computador</label>
        <label className="check"><input type="checkbox" checked={prefs.resumo_diario} onChange={(e) => setPrefs({ ...prefs, resumo_diario: e.target.checked })} /> Resumo diário por e-mail (pendentes, aprovadas e recusadas de ontem, avisos do dia)</label>
        {ctx.whatsappDisponivel && (
          <>
            <label className="check"><input type="checkbox" checked={prefs.notif_whatsapp} onChange={(e) => setPrefs({ ...prefs, notif_whatsapp: e.target.checked })} /> WhatsApp</label>
            <label className="campo compacto">WhatsApp (DDI + DDD + número)
              <input inputMode="tel" value={prefs.telefone} onChange={(e) => setPrefs({ ...prefs, telefone: e.target.value })} placeholder="5565999999999" />
            </label>
          </>
        )}
        <button className="btn pequeno" onClick={salvarPrefs}>Salvar</button>
        <div className="meta">
          Notificações neste aparelho:{' '}
          {pushAqui === 'indisponivel' ? 'indisponível neste navegador' : pushAqui === 'sim' ? <>ativas · <button className="botao-link" onClick={desativarPush}>desativar</button></> : <button className="botao-link" onClick={ativarPush}>ativar</button>}
        </div>
      </section>

      {ehAprovador && dels && (
        <section className="painel-sec">
          <h2>Férias e ausências</h2>
          <p className="meta">Indique quem aprova por você no período. A pessoa passa a ver sua área e receber seus avisos.</p>
          {dels.minhas.map((d) => (
            <div key={d.id} className="acoes" style={{ justifyContent: 'space-between' }}>
              <span className="leitura">{d.substituto?.nome} · {fmtData(d.inicio)} a {fmtData(d.fim)}</span>
              <button className="btn mini perigo" onClick={async () => { await api('/api/gestor/delegacao', { method: 'DELETE', body: { id: d.id } }); carregarDels(); }}>Remover</button>
            </div>
          ))}
          <form onSubmit={criarDel} className="coluna-gap" style={{ gap: 10 }}>
            <label className="campo compacto">Substituto
              <select value={nova.substituto_id} onChange={(e) => setNova({ ...nova, substituto_id: e.target.value })} required>
                <option value="">Escolha</option>
                {dels.colegas.map((c) => <option key={c.id} value={c.id}>{c.nome} · {CARGOS[c.cargo]}</option>)}
              </select>
            </label>
            <div className="grade2">
              <label className="campo compacto">De<input type="date" value={nova.inicio} onChange={(e) => setNova({ ...nova, inicio: e.target.value })} required /></label>
              <label className="campo compacto">Até<input type="date" value={nova.fim} onChange={(e) => setNova({ ...nova, fim: e.target.value })} required /></label>
            </div>
            <button className="btn pequeno">Definir substituto</button>
          </form>
          {dels.substituo.length > 0 && (
            <div className="aviso info">Você substitui: {dels.substituo.map((d) => `${d.titular?.nome} (${fmtData(d.inicio)} a ${fmtData(d.fim)})`).join('; ')}</div>
          )}
        </section>
      )}

      <section className="painel-sec">
        <h2>Senha</h2>
        <form onSubmit={trocarSenha} className="coluna-gap" style={{ gap: 10 }}>
          <label className="campo compacto">Nova senha (mín. 10 caracteres)
            <input type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
          </label>
          <button className="btn pequeno">Alterar senha</button>
        </form>
      </section>

      {cadastrandoMfa && (
        <Modal titulo="Ativar verificação em duas etapas" aoFechar={() => setCadastrandoMfa(false)}>
          <CadastrarMfa aoConcluir={() => { setCadastrandoMfa(false); carregarFatores(); setMsg({ t: 'ok', m: 'Verificação em duas etapas ativada.' }); }} />
        </Modal>
      )}
    </div>
  );
}
