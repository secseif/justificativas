'use client';

import { useMemo, useState } from 'react';
import { ChamadoPlataforma } from '@/components/suporte/ChamadoPlataforma';
import type { Chamado } from '@/components/SaudeSistema';

const SIT: Record<string, string> = { aberto: 'Aberto', em_andamento: 'Em andamento', resolvido: 'Resolvido' };
const quando = (d?: string | null) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
type Filtro = 'responder' | 'abertos' | 'resolvidos' | 'todos';

/** Chamados de suporte: o que precisa de resposta primeiro */
export function Chamados({ chamados, recarregar, abrirId }: { chamados: Chamado[]; recarregar: () => void; abrirId?: string | null }) {
  const [filtro, setFiltro] = useState<Filtro>(chamados.some((c) => c.novidade_suporte) ? 'responder' : 'abertos');
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<string | null>(abrirId ?? null);
  const [limite, setLimite] = useState(24);
  const cont = {
    responder: chamados.filter((c) => c.novidade_suporte).length,
    abertos: chamados.filter((c) => c.status !== 'resolvido').length,
    resolvidos: chamados.filter((c) => c.status === 'resolvido').length,
    todos: chamados.length,
  };
  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return chamados
      .filter((c) => (filtro === 'responder' ? c.novidade_suporte : filtro === 'abertos' ? c.status !== 'resolvido' : filtro === 'resolvidos' ? c.status === 'resolvido' : true))
      .filter((c) => !b || [c.protocolo, c.empresa_nome, c.nome, c.contato, c.assunto, c.mensagem].some((x) => (x ?? '').toLowerCase().includes(b)))
      .sort((a, b2) => Number(b2.novidade_suporte) - Number(a.novidade_suporte) || (b2.ultima_atividade_em ?? b2.criado_em).localeCompare(a.ultima_atividade_em ?? a.criado_em));
  }, [chamados, filtro, busca]);

  return (
    <section className="coluna-gap">
      <div className="barra-filtros">
        <div className="chips-filtro" role="group" aria-label="Filtrar chamados" style={{ margin: 0 }}>
          {([['responder', 'Precisam de resposta'], ['abertos', 'Em aberto'], ['resolvidos', 'Resolvidos'], ['todos', 'Todos']] as [Filtro, string][]).map(([id, r]) => (
            <button key={id} type="button" className="chip-filtro" aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{r}<span className="n">{cont[id]}</span></button>
          ))}
        </div>
        <input className="busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar protocolo, empresa, pessoa…" aria-label="Buscar chamados" />
      </div>
      {lista.length === 0 && <div className="vazio">{filtro === 'responder' ? 'Nenhum chamado esperando resposta.' : 'Nenhum chamado aqui.'}</div>}
      <div className="grade-cartoes">
        {lista.slice(0, limite).map((c) => (
          <button key={c.id} type="button" className={`cartao cartao-clicavel${c.novidade_suporte ? ' cartao-novo' : ''}`} onClick={() => setAberto(c.id)}>
            <div className="cab-cartao">
              <div style={{ minWidth: 0 }}>
                <div className="nome">{c.assunto}</div>
                <div className="sub">{c.protocolo} · {c.empresa_nome ?? 'sem empresa'}</div>
              </div>
              <span className={`tag ${c.status === 'resolvido' ? 'aprovado' : c.status === 'em_andamento' ? 'marca' : 'pendente'}`}>{SIT[c.status]}</span>
            </div>
            <p className="trecho">{c.mensagem.slice(0, 180)}{c.mensagem.length > 180 ? '…' : ''}</p>
            <div className="meta">{c.nome ?? '—'}{c.contato ? ` · ${c.contato}` : ''} · {c.origem}</div>
            <div className="rodape-cartao">
              <span className="meta">Última atividade {quando(c.ultima_atividade_em ?? c.criado_em)}</span>
              {c.novidade_suporte ? <span className="selo-novo">Responder</span> : <span className="botao-link">Abrir conversa</span>}
            </div>
          </button>
        ))}
      </div>
      {lista.length > limite && <button type="button" className="btn contorno pequeno" style={{ alignSelf: 'center' }} onClick={() => setLimite((x) => x + 24)}>Mostrar mais ({lista.length - limite})</button>}
      {aberto && <ChamadoPlataforma id={aberto} aoFechar={(mudou) => { setAberto(null); if (mudou) recarregar(); }} />}
    </section>
  );
}
