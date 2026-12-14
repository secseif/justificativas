'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { TIPOS } from '@/lib/tipos';
import { api, hojeISO } from '../cliente';
import CartaoJust from './CartaoJust';
import { marcarTocado } from './visto';
import ConfirmarDia, { gestaoPodeConfirmar } from './ConfirmarDia';
import { SELECT_JUST, cargosDaEtapa, type Contexto, type Just, type Opcao } from './tipos';
import { memoria } from './memoria';

const POR_PAGINA = 30;

type Chip = 'todas' | 'mim' | 'aguardando' | 'dia' | 'agendado' | 'concluidas' | 'recusadas' | 'canceladas';
const CHIPS: { id: Chip; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'mim', rotulo: 'Precisam de mim' },
  { id: 'aguardando', rotulo: 'Aguardando aprovação' },
  { id: 'dia', rotulo: 'Aguardando o dia' },
  { id: 'agendado', rotulo: 'E-mail agendado' },
  { id: 'concluidas', rotulo: 'Concluídas' },
  { id: 'recusadas', rotulo: 'Recusadas' },
  { id: 'canceladas', rotulo: 'Canceladas' },
];
type Ordem = 'mov' | 'data' | 'enviadas';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function aplicarChip(q: any, chip: Chip) {
  const agora = `"${new Date().toISOString()}"`;
  switch (chip) {
    case 'mim':
      return q.or(
        `status.eq.pendente,and(status.eq.aprovado,modalidade.eq.antecipada,confirmacao.is.null,pergunta_em.lte.${agora}),and(status.eq.aprovado,modalidade.eq.antecipada,confirmacao.is.null,declaracao.not.is.null),and(status.eq.aprovado,email_enviado.is.false,email_erro.not.is.null)`
      );
    case 'aguardando': return q.eq('status', 'pendente');
    case 'dia': return q.eq('status', 'aprovado').eq('modalidade', 'antecipada').is('confirmacao', null).is('declaracao', null).gt('pergunta_em', new Date().toISOString());
    case 'agendado': return q.eq('status', 'aprovado').eq('email_agendado', true).eq('email_enviado', false);
    case 'concluidas': return q.eq('status', 'aprovado').eq('email_enviado', true);
    case 'recusadas': return q.eq('status', 'recusado');
    case 'canceladas': return q.eq('status', 'cancelado');
    default: return q;
  }
}

export default function Historico({ setores, ctx, destacar }: { setores: Opcao[]; ctx?: Contexto; destacar?: string | null }) {
  const meusCargos = (ctx?.atuacao ?? []).map((a) => a.cargo);
  const possoAgir = (j: Just) => j.status === 'pendente' && cargosDaEtapa(j).some((c) => meusCargos.includes(c));
  const [chip, setChip] = useState<Chip>('todas');
  const [ordem, setOrdem] = useState<Ordem>('mov');
  const [contagem, setContagem] = useState<Partial<Record<Chip, number>>>(() => memoria.ler<Partial<Record<Chip, number>>>('historico:contagem') ?? {});
  const sb = supabaseBrowser();
  const [de, setDe] = useState(hojeISO(-30));
  const [ate, setAte] = useState(hojeISO(60));
  const [setor, setSetor] = useState('');
  const [tipo, setTipo] = useState('');
  const [busca, setBusca] = useState('');
  const [aplicada, setAplicada] = useState('');
  const [itens, setItens] = useState<Just[]>(() => memoria.ler<Just[]>('historico:itens') ?? []);
  const [fim, setFim] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [msg, setMsg] = useState('');
  const [envio, setEnvio] = useState<Record<string, { estado: 'enviando' | 'ok' | 'erro'; texto?: string }>>({});

  const buscar = useCallback(
    async (offset: number) => {
      setCarregando(true);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const base = (q: any) => {
        let x = q.gte('data', de).lte('data', ate);
        if (setor) x = x.eq('setor_id', setor);
        if (tipo) x = x.eq('tipo', tipo);
        const b = aplicada.replace(/[%,()*"]/g, '').trim();
        if (b) x = x.or(`colaborador_nome.ilike.%${b}%,colaborador_cracha.eq.${b}`);
        return x;
      };
      let q = aplicarChip(base(sb.from('justificativas').select(SELECT_JUST)), chip);
      q = ordem === 'mov'
        ? q.order('atualizado_em', { ascending: false })
        : ordem === 'enviadas'
          ? q.order('criado_em', { ascending: false })
          : q.order('data', { ascending: false }).order('criado_em', { ascending: false });
      q = q.range(offset, offset + POR_PAGINA - 1);
      if (offset === 0) {
        // quantas em cada filtro (com os mesmos filtros de período, setor, ocorrência e busca)
        Promise.all(CHIPS.map(async (c) => {
          const { count } = await aplicarChip(base(sb.from('justificativas').select('id', { count: 'exact', head: true })), c.id);
          return [c.id, count ?? 0] as const;
        })).then((xs) => { const cg = Object.fromEntries(xs); setContagem(cg); memoria.gravar('historico:contagem', cg); });
      }
      const { data, error } = await q;
      if (error) {
        console.error('historico', error);
        setMsg(`Não foi possível carregar o histórico (${error.message}). Avise o administrador.`);
      }
      const lista = (data ?? []) as unknown as Just[];
      setItens((prev) => (offset === 0 ? lista : [...prev, ...lista]));
      if (offset === 0) memoria.gravar('historico:itens', lista);
      setFim(lista.length < POR_PAGINA);
      setCarregando(false);
    },
    [sb, de, ate, setor, tipo, chip, ordem, aplicada]
  );

  useEffect(() => {
    buscar(0);
  }, [buscar]);
  const rolou = useRef<string | null>(null);
  useEffect(() => {
    if (!destacar || rolou.current === destacar || !itens.some((j) => j.id === destacar)) return;
    rolou.current = destacar;
    const t = setTimeout(() => document.getElementById(`just-${destacar}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
    return () => clearTimeout(t);
  }, [destacar, itens]);

  async function reenviar(id: string) {
    setEnvio((x) => ({ ...x, [id]: { estado: 'enviando' } }));
    const r = await api<{ mensagem?: string }>('/api/reenviar', { method: 'POST', body: { id } });
    setEnvio((x) => ({
      ...x,
      [id]: r.ok
        ? { estado: 'ok', texto: r.j.mensagem || 'E-mail enviado ao RH com sucesso.' }
        : { estado: 'erro', texto: r.j.erro || 'Não foi possível enviar. Contate o suporte.' },
    }));
    if (r.ok) buscar(0);
  }

  return (
    <>
      <form className="filtros" onSubmit={(e) => { e.preventDefault(); setAplicada(busca); }}>
        <label className="campo compacto">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="campo compacto">Até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        {setores.length > 1 && (
          <label className="campo compacto">Setor
            <select value={setor} onChange={(e) => setSetor(e.target.value)}>
              <option value="">Todos</option>
              {setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </label>
        )}
        <label className="campo compacto">Ocorrência
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todas</option>
            {TIPOS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <label className="campo compacto">Ordenar por
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
            <option value="mov">Últimas movimentações</option>
            <option value="data">Data da ocorrência</option>
            <option value="enviadas">Enviadas mais recentes</option>
          </select>
        </label>
        <label className="campo compacto cresce">Nome ou crachá
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar" />
        </label>
        <button className="btn pequeno" type="submit">Buscar</button>
      </form>
      <div className="chips-filtro" role="group" aria-label="Filtrar por situação">
        {CHIPS.map((c) => (
          <button type="button" key={c.id} className="chip-filtro" aria-pressed={chip === c.id} onClick={() => setChip(c.id)}>
            {c.rotulo}{contagem[c.id] !== undefined && <span className="n">{contagem[c.id]}</span>}
          </button>
        ))}
      </div>
      {msg && <div className="aviso info" role="status">{msg}</div>}
      {!carregando && itens.length === 0 && <div className="vazio">Nenhuma justificativa encontrada.</div>}
      <div className="grade-cartoes">
        {itens.map((j) => (
          <CartaoJust
            key={j.id}
            j={j}
            possoAgir={possoAgir(j)}
            destaque={destacar === j.id}
            mostrarSetor={setores.length > 1}
            acoes={
              <>
                {gestaoPodeConfirmar(j) && <ConfirmarDia j={j} aoMudar={(m) => { marcarTocado(j.id); setMsg(m); buscar(0); }} />}
                {j.status === 'aprovado' && !j.email_enviado && !(j.modalidade === 'antecipada' && !j.confirmacao) && (!j.email_agendado || !!j.email_erro) && (!j.email_liberar_em || new Date(j.email_liberar_em).getTime() <= Date.now()) && (
                  <button className="btn mini contorno" disabled={envio[j.id]?.estado === 'enviando'} onClick={() => reenviar(j.id)}>
                    {envio[j.id]?.estado === 'enviando' ? 'Enviando…' : envio[j.id]?.estado === 'erro' ? 'Tentar de novo' : 'Reenviar e-mail'}
                  </button>
                )}
                {envio[j.id] && envio[j.id].estado !== 'enviando' && (
                  <div className={`aviso ${envio[j.id].estado === 'ok' ? 'ok' : 'erro'}`} role="status" style={{ fontSize: 13, marginTop: 8 }}>{envio[j.id].texto}</div>
                )}
              </>
            }
          />
        ))}
      </div>
      {!fim && itens.length > 0 && (
        <button className="btn contorno pequeno" disabled={carregando} onClick={() => buscar(itens.length)}>
          {carregando ? 'Carregando…' : 'Carregar mais'}
        </button>
      )}
    </>
  );
}
