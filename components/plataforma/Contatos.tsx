'use client';

import { useMemo, useState } from 'react';
import { api } from '@/components/cliente';

export type Lead = { id: string; nome: string; empresa: string; cargo: string | null; email: string; telefone: string | null; colaboradores: string | null; mensagem: string | null; origem: Record<string, string> | null; status: string; anotacao: string | null; criado_em: string };
const SIT: [string, string][] = [['novo', 'Novos'], ['em_contato', 'Em contato'], ['piloto', 'Em piloto'], ['cliente', 'Clientes'], ['descartado', 'Descartados']];
const ROT: Record<string, string> = { novo: 'Novo', em_contato: 'Em contato', piloto: 'Em piloto', cliente: 'Cliente', descartado: 'Descartado' };
const TAG: Record<string, string> = { novo: 'recusado', em_contato: 'pendente', piloto: 'marca', cliente: 'aprovado', descartado: 'neutra' };

function origem(l: Lead) {
  const o = l.origem ?? {};
  if (o.utm_source) return `${o.utm_source}${o.utm_campaign ? ` / ${o.utm_campaign}` : ''}`;
  if (o.gclid) return 'Google Ads';
  try { if (o.referrer) return new URL(o.referrer).hostname; } catch {}
  return 'acesso direto';
}
const whats = (t: string) => `https://wa.me/${t.replace(/\D/g, '').replace(/^(?!55)/, '55')}`;

/** Contatos do site (formulário "piloto grátis"), organizados como um funil */
export function Contatos({ leads, recarregar, criarEmpresa }: { leads: Lead[]; recarregar: () => void; criarEmpresa: (l: Lead) => void }) {
  const [filtro, setFiltro] = useState<string>(leads.some((l) => l.status === 'novo') ? 'novo' : 'todos');
  const [busca, setBusca] = useState('');
  const [nota, setNota] = useState<Record<string, string>>({});
  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return leads
      .filter((l) => filtro === 'todos' || l.status === filtro)
      .filter((l) => !b || [l.empresa, l.nome, l.email, l.telefone, l.mensagem].some((x) => (x ?? '').toLowerCase().includes(b)));
  }, [leads, filtro, busca]);

  async function mudar(id: string, m: Record<string, unknown>) {
    await api('/api/plataforma/leads', { method: 'PATCH', body: { id, ...m } });
    recarregar();
  }

  return (
    <section className="coluna-gap">
      <div className="barra-filtros">
        <div className="chips-filtro" role="group" aria-label="Filtrar contatos" style={{ margin: 0 }}>
          {[...SIT, ['todos', 'Todos'] as [string, string]].map(([id, r]) => (
            <button key={id} type="button" className="chip-filtro" aria-pressed={filtro === id} onClick={() => setFiltro(id)}>
              {r}<span className="n">{id === 'todos' ? leads.length : leads.filter((l) => l.status === id).length}</span>
            </button>
          ))}
        </div>
        <input className="busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar empresa, pessoa, e-mail…" aria-label="Buscar contatos" />
      </div>
      {leads.length === 0 && <div className="vazio">Nenhum contato ainda. Eles chegam pelo formulário do site.</div>}
      {leads.length > 0 && lista.length === 0 && <div className="vazio">Nenhum contato nesta etapa.</div>}
      <div className="grade-cartoes">
        {lista.map((l) => (
          <div key={l.id} className={`cartao${l.status === 'novo' ? ' cartao-novo' : ''}`}>
            <div className="cab-cartao">
              <div style={{ minWidth: 0 }}>
                <div className="nome">{l.empresa}</div>
                <div className="sub">{l.nome}{l.cargo ? ` · ${l.cargo}` : ''}</div>
              </div>
              <span className={`tag ${TAG[l.status]}`}>{ROT[l.status]}</span>
            </div>
            <div className="fatos">
              <div><span className="meta">Porte </span><strong>{l.colaboradores ?? '—'}</strong></div>
              <div><span className="meta">Chegou </span><strong>{new Date(l.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</strong></div>
              <div><span className="meta">Origem </span><strong>{origem(l)}</strong></div>
            </div>
            {l.mensagem && <p className="trecho">“{l.mensagem}”</p>}
            <div className="acoes" style={{ flexWrap: 'wrap' }}>
              <a className="btn mini contorno" href={`mailto:${l.email}`}>E-mail</a>
              {l.telefone && <a className="btn mini contorno" href={whats(l.telefone)} target="_blank" rel="noreferrer">WhatsApp</a>}
              <button type="button" className="btn mini" onClick={() => criarEmpresa(l)}>Criar empresa</button>
            </div>
            <div className="meta" style={{ fontSize: 12 }}>{l.email}{l.telefone ? ` · ${l.telefone}` : ''}</div>
            <div className="grade2" style={{ alignItems: 'end' }}>
              <label className="campo compacto">Etapa
                <select value={l.status} onChange={(e) => mudar(l.id, { status: e.target.value })}>
                  {SIT.map(([k]) => <option key={k} value={k}>{ROT[k]}</option>)}
                </select>
              </label>
              <label className="campo compacto">Anotação
                <input value={nota[l.id] ?? l.anotacao ?? ''} onChange={(e) => setNota({ ...nota, [l.id]: e.target.value })} onBlur={() => nota[l.id] !== undefined && nota[l.id] !== (l.anotacao ?? '') && mudar(l.id, { anotacao: nota[l.id] })} placeholder="Ex.: demo marcada 02/10" />
              </label>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
