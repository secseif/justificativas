'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';

/** Criar/recuperar senha (link do convite ou do "esqueci minha senha") */
export default function Senha() {
  const sb = supabaseBrowser();
  const [pronto, setPronto] = useState<boolean | null>(null);
  const [senha, setSenha] = useState('');
  const [senha2, setSenha2] = useState('');
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState(false);
  const [token, setToken] = useState<{ k: string; t: 'invite' | 'recovery' } | null>(null);
  const [validando, setValidando] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const k = q.get('k');
    if (k) {
      // link enviado pelo sistema: só usa o token quando a pessoa toca em "Continuar"
      setToken({ k, t: q.get('t') === 'invite' ? 'invite' : 'recovery' });
      setPronto(false);
      return;
    }
    const t = setTimeout(async () => {
      const { data } = await sb.auth.getSession();
      setPronto(!!data.session);
    }, 600);
    return () => clearTimeout(t);
  }, [sb]);

  async function continuar() {
    if (!token) return;
    setValidando(true);
    setErro('');
    const { data, error } = await sb.auth.verifyOtp({ token_hash: token.k, type: token.t });
    setValidando(false);
    window.history.replaceState(null, '', '/painel/senha');
    setToken(null);
    if (error || !data.session) {
      const { data: s } = await sb.auth.getSession();
      if (s.session) return setPronto(true); // já validado nesta aba
      return setPronto(false);
    }
    setPronto(true);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (senha.length < 10) return setErro('Use ao menos 10 caracteres.');
    if (senha !== senha2) return setErro('As senhas não conferem.');
    const { error } = await sb.auth.updateUser({ password: senha });
    if (error) return setErro(error.message);
    setOk(true);
    setTimeout(() => (window.location.href = '/painel'), 1500);
  }

  return (
    <>
      <header className="topo"><div className="topo-in"><div><h1>Criar senha</h1><p>Gestão de justificativas</p></div></div></header>
      <main className="conteudo">
        {pronto === null && !token && <div className="meta">Verificando o link…</div>}
        {token && (
          <div className="coluna-gap">
            <p>{token.t === 'invite' ? 'Bem-vindo! Toque abaixo para criar a sua senha de acesso.' : 'Toque abaixo para criar uma nova senha.'}</p>
            <button className="btn" onClick={continuar} disabled={validando}>{validando ? 'Validando…' : 'Continuar'}</button>
          </div>
        )}
        {pronto === false && !token && <div className="aviso erro">Link inválido ou expirado. Peça um novo convite ou use “Esqueci minha senha” na tela de login.</div>}
        {pronto && !ok && (
          <form onSubmit={salvar} className="coluna-gap">
            <label className="campo">Nova senha (mínimo 10 caracteres)
              <input type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
            </label>
            <label className="campo">Repita a senha
              <input type="password" autoComplete="new-password" value={senha2} onChange={(e) => setSenha2(e.target.value)} required />
            </label>
            {erro && <div className="aviso erro" role="alert">{erro}</div>}
            <button className="btn">Salvar e entrar</button>
          </form>
        )}
        {ok && <div className="aviso ok">Senha criada. Abrindo o painel…</div>}
      </main>
    </>
  );
}
