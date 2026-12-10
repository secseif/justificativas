'use client';

import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';

const SSO: Record<string, string> = { azure: 'Microsoft 365', google: 'Google Workspace' };

export function Login() {
  const sb = supabaseBrowser();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [info, setInfo] = useState('');
  const [entrando, setEntrando] = useState(false);
  const provedores = (process.env.NEXT_PUBLIC_SSO ?? '').split(',').map((s) => s.trim()).filter((s) => s in SSO);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setEntrando(true);
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: senha });
    setEntrando(false);
    if (error) setErro(/banned/i.test(error.message) ? 'Acesso desativado. Fale com o administrador.' : 'E-mail ou senha incorretos.');
  }

  async function esqueci() {
    setErro('');
    if (!email.trim()) return setErro('Digite seu e-mail primeiro.');
    // O link sai pelo próprio sistema (pela forma de envio da empresa), não pelo e-mail do Supabase
    const r = await fetch('/api/gestao/esqueci', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setErro(j.erro || 'Não foi possível enviar agora. Tente de novo.');
    setInfo(j.mensagem || 'Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha.');
  }

  return (
    <form onSubmit={entrar} className="coluna-gap">
      {provedores.map((p) => (
        <button
          key={p}
          type="button"
          className="btn contorno"
          onClick={() => sb.auth.signInWithOAuth({ provider: p as 'azure' | 'google', options: { scopes: 'email', redirectTo: `${window.location.origin}/painel` } })}
        >
          Entrar com {SSO[p]}
        </button>
      ))}
      {provedores.length > 0 && <div className="meta" style={{ textAlign: 'center' }}>ou com e-mail e senha</div>}
      <label className="campo">E-mail corporativo
        <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <label className="campo">Senha
        <input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
      </label>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {info && <div className="aviso info" role="status">{info}</div>}
      <button className="btn" disabled={entrando}>{entrando ? 'Entrando…' : 'Entrar'}</button>
      <button type="button" className="botao-link" onClick={esqueci}>Esqueci minha senha</button>
      <a className="meta" href="/ajuda" style={{ textAlign: 'center' }}>Precisa de ajuda?</a>
    </form>
  );
}

export function Termo({ texto, versao, aoAceitar }: { texto: string; versao: string; aoAceitar: () => void }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="coluna-gap">
      <h2 style={{ margin: 0, fontSize: 20 }}>Termo de confidencialidade</h2>
      <div className="cartao"><div className="rotulo">Versão {versao}</div><div className="motivo">{texto}</div></div>
      <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> Li e concordo</label>
      <button className="btn" disabled={!ok} onClick={aoAceitar}>Continuar</button>
    </div>
  );
}
