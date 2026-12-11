'use client';

import { useState } from 'react';
import { api } from '@/components/cliente';
import { CARGOS } from '@/lib/tipos';

const CARGOS_GESTAO = ['lider', 'analista', 'coordenador', 'supervisor', 'gerente', 'diretoria', 'rh'] as const;

type Resultado = { nome: string; email: string; senha: string; cargo: string };

export default function PromoverGestor() {
  const [cracha, setCracha] = useState('');
  const [cargo, setCargo] = useState<string>('lider');
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [res, setRes] = useState<Resultado | null>(null);
  const [copiado, setCopiado] = useState('');

  async function promover(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (!cracha.trim()) return setErro('Informe o crachá do colaborador.');
    setOcupado(true);
    const r = await api<Resultado>('/api/admin/acoes', {
      method: 'POST',
      body: { acao: 'promover', cracha: cracha.trim(), cargo, email: email.trim() },
    });
    setOcupado(false);
    if (!r.ok) return setErro(r.j.erro || 'Não foi possível promover.');
    setRes(r.j);
  }

  function copiar(texto: string, qual: string) {
    navigator.clipboard?.writeText(texto).then(() => { setCopiado(qual); setTimeout(() => setCopiado(''), 2000); }, () => {});
  }

  function novo() {
    setRes(null); setCracha(''); setEmail(''); setCargo('lider'); setErro('');
  }

  if (res)
    return (
      <div className="coluna-gap" style={{ maxWidth: 520 }}>
        <h2 style={{ margin: 0 }}>Acesso de gestão criado</h2>
        <div className="aviso ok">
          <strong>{res.nome}</strong> agora é {CARGOS[res.cargo] ?? res.cargo}. Passe os dados abaixo para a pessoa. No primeiro acesso ao painel, ela vai <strong>trocar a senha</strong> obrigatoriamente.
        </div>
        <div className="cartao coluna-gap" style={{ gap: 10 }}>
          <div>
            <div className="rotulo">E-mail (login)</div>
            <div className="linha" style={{ alignItems: 'center', gap: 8 }}>
              <code style={{ fontSize: 15 }}>{res.email}</code>
              <button type="button" className="btn mini contorno" onClick={() => copiar(res.email, 'email')}>{copiado === 'email' ? 'Copiado' : 'Copiar'}</button>
            </div>
          </div>
          <div>
            <div className="rotulo">Senha temporária</div>
            <div className="linha" style={{ alignItems: 'center', gap: 8 }}>
              <code style={{ fontSize: 15, letterSpacing: 1 }}>{res.senha}</code>
              <button type="button" className="btn mini contorno" onClick={() => copiar(res.senha, 'senha')}>{copiado === 'senha' ? 'Copiado' : 'Copiar'}</button>
            </div>
          </div>
        </div>
        <div className="aviso info">A pessoa entra pelo <strong>painel de gestão</strong> ( /painel ) com esse e-mail e senha. Pelo crachá, no app do colaborador, ela não entra mais — é avisada para usar o painel.</div>
        <button className="btn contorno" onClick={novo}>Promover outra pessoa</button>
      </div>
    );

  return (
    <form onSubmit={promover} className="coluna-gap" style={{ maxWidth: 520 }}>
      <div>
        <h2 style={{ margin: '0 0 4px' }}>Promover colaborador para gestão</h2>
        <p className="meta" style={{ margin: 0 }}>Dá acesso de gestão a quem já é colaborador. O crachá dele fica vinculado, e você recebe uma senha temporária para entregar.</p>
      </div>
      <label className="campo">Crachá do colaborador
        <input value={cracha} onChange={(e) => setCracha(e.target.value)} inputMode="numeric" required />
      </label>
      <label className="campo">Cargo na gestão
        <select value={cargo} onChange={(e) => setCargo(e.target.value)}>
          {CARGOS_GESTAO.map((c) => <option key={c} value={c}>{CARGOS[c] ?? c}</option>)}
        </select>
      </label>
      <label className="campo">E-mail de acesso
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="deixe em branco para usar o e-mail do cadastro" />
        <span className="dica">É por aqui que a pessoa faz login no painel e recebe recuperação de senha.</span>
      </label>
      <div className="aviso info">O escopo inicial vem do cadastro: <strong>líder</strong> cobre o próprio setor e turno; coordenador, supervisor, gerente e analista cobrem o setor inteiro; RH e diretoria, a empresa toda. Depois você ajusta em “Gestão e acessos”.</div>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      <button className="btn" disabled={ocupado}>{ocupado ? 'Promovendo…' : 'Promover e gerar senha'}</button>
    </form>
  );
}
