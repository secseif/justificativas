'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { api } from '../cliente';
import Modal from '../Modal';
import CartaoJust from './CartaoJust';
import RecusarModal from './RecusarModal';
import CadastrosPendentes from './CadastrosPendentes';
import ConfirmarDia from './ConfirmarDia';
import { SELECT_JUST, cargosDaEtapa, type Contexto, type Just, type Opcao } from './tipos';
import { camposDe, rotuloCampo, fmtHora, fmtData, nomeOcorrencia } from '@/lib/tipos';
import { marcarTocado } from './visto';
import { memoria } from './memoria';

type CachePend = { itens: Just[]; aConfirmar: Just[]; proximos: Just[] };

const precisaConfirmarHorario = (j: Just) => !!j.horario_estimado && !j.horario_confirmado_por;

export default function Pendentes({ ctx, setores, versao, aoVerHistorico }: { ctx: Contexto; setores: Opcao[]; versao: number; aoVerHistorico?: (id: string) => void }) {
  const sb = supabaseBrowser();
  const emCache = memoria.ler<CachePend>('pendentes');
  const [itens, setItens] = useState<Just[]>(emCache?.itens ?? []);
  const [setor, setSetor] = useState('');
  const [so, setSo] = useState<'meus' | 'todos'>('meus');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [recusando, setRecusando] = useState<Just | null>(null);
  const [msg, setMsg] = useState<{ tipo: 'info' | 'erro' | 'alerta' | 'ok'; texto: string; id?: string } | null>(null);
  const [proximos, setProximos] = useState<Just[]>(emCache?.proximos ?? []);
  const [carregando, setCarregando] = useState(!emCache);
  const [aConfirmar, setAConfirmar] = useState<Just[]>(emCache?.aConfirmar ?? []);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [recusandoLote, setRecusandoLote] = useState(false);
  const [ocupadoLote, setOcupadoLote] = useState(false);
  const [conferindo, setConferindo] = useState<Just | null>(null);
  const [horasConf, setHorasConf] = useState<Record<string, string>>({});

  const meusCargos = ctx.atuacao.map((a) => a.cargo);
  const possoAgir = (j: Just) => cargosDaEtapa(j).some((c) => meusCargos.includes(c));

  const carregar = useCallback(async () => {
    const agoraIso = new Date().toISOString();
    let q = sb.from('justificativas').select(SELECT_JUST).eq('status', 'pendente').order('criado_em', { ascending: false }).limit(500);
    if (setor) q = q.eq('setor_id', setor);
    const { data, error } = await q;
    if (error) {
      console.error('pendentes', error);
      setMsg({ tipo: 'erro', texto: `Não foi possível carregar as pendências (${error.message}). Avise o administrador.` });
    }
    // Paradas (escaladas) primeiro; depois as mais recentes em cima
    const lista = ((data ?? []) as unknown as Just[]).sort((a, b) => Number(!!b.escalado_em) - Number(!!a.escalado_em));
    setItens(lista);
    // Avisos antecipados cujo dia chegou (ou em que o colaborador já informou como foi): a gestão confirma antes de ir para o RH
    let q2 = sb.from('justificativas').select(SELECT_JUST).eq('status', 'aprovado').eq('modalidade', 'antecipada').is('confirmacao', null)
      .or(`pergunta_em.lte."${agoraIso}",declaracao.not.is.null`).order('pergunta_em', { ascending: true }).limit(200);
    if (setor) q2 = q2.eq('setor_id', setor);
    // Próximos dias: aprovados que ainda vão acontecer
    let q3 = sb.from('justificativas').select(SELECT_JUST).eq('status', 'aprovado').eq('modalidade', 'antecipada').is('confirmacao', null).is('declaracao', null)
      .gt('pergunta_em', agoraIso).order('pergunta_em', { ascending: true }).limit(100);
    if (setor) q3 = q3.eq('setor_id', setor);
    const [{ data: d2 }, { data: d3 }] = await Promise.all([q2, q3]);
    const conf = (d2 ?? []) as unknown as Just[];
    const prox = (d3 ?? []) as unknown as Just[];
    setAConfirmar(conf);
    setProximos(prox);
    if (!setor) memoria.gravar('pendentes', { itens: lista, aConfirmar: conf, proximos: prox } satisfies CachePend);
    setCarregando(false);
  }, [sb, setor]);

  useEffect(() => {
    carregar();
  }, [carregar, versao]);

  function abrirConferencia(j: Just) {
    setConferindo(j);
    setHorasConf(Object.fromEntries(camposDe(j.tipo, j.situacao).map((c) => [c, fmtHora(j[c])])));
  }

  const aoDp = ctx.empresa.recusa_ao_dp !== false;

  async function decidir(j: Just, acao: 'aprovar' | 'recusar', coment = '', horas?: Record<string, string>, obsInterna = '') {
    setOcupado(j.id);
    setMsg(null);
    const r = await api<{ final: boolean; aviso: string | null; status: string }>('/api/decidir', { method: 'POST', body: { id: j.id, acao, comentario: coment, ...(horas ? { horas } : {}), ...(obsInterna ? { obs_interna: obsInterna } : {}) } });
    setOcupado(null);
    if (r.ok) marcarTocado(j.id);
    const id = r.ok ? j.id : undefined;
    if (!r.ok) setMsg({ tipo: 'erro', texto: r.j.erro || 'Não foi possível concluir.' });
    else if (r.j.aviso) setMsg({ tipo: 'alerta', texto: r.j.aviso, id });
    else if (acao === 'recusar') setMsg({ tipo: 'info', texto: `Recusada. ${j.colaborador_nome} será avisado(a) com o motivo${aoDp ? ' e o DP recebe o e-mail formal da recusa' : ''}.`, id });
    else if (!r.j.final) setMsg({ tipo: 'ok', texto: 'Etapa aprovada. Seguiu para a próxima etapa de aprovação.', id });
    else if (j.modalidade === 'antecipada') setMsg({ tipo: 'ok', texto: 'Aprovada. Nada vai para o RH até o dia: aparece em "Próximos dias" e, no dia, em "Confirmar para enviar ao RH".', id });
    else setMsg({ tipo: 'ok', texto: 'Aprovada. E-mail enviado ao RH.', id });
    carregar();
  }

  const visiveis = so === 'meus' ? itens.filter(possoAgir) : itens;
  // Horário estimado ("não lembro") precisa ser conferido um a um: não entra no lote
  const selecionaveis = visiveis.filter((j) => possoAgir(j) && !precisaConfirmarHorario(j));
  const marcados = selecionaveis.filter((j) => sel.has(j.id));
  const alternar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function decidirLote(acao: 'aprovar' | 'recusar', coment = '', obsInterna = '') {
    if (!marcados.length) return;
    setOcupadoLote(true);
    setMsg(null);
    const r = await api<{ sucesso: number; falhas: number; resultados: { id: string; ok: boolean; erro?: string; aviso?: string | null }[] }>('/api/decidir/lote', {
      method: 'POST',
      body: { ids: marcados.map((j) => j.id), acao, comentario: coment, ...(obsInterna ? { obs_interna: obsInterna } : {}) },
    });
    setOcupadoLote(false);
    if (!r.ok) return setMsg({ tipo: 'erro', texto: r.j.erro || 'Não foi possível concluir.' });
    const nomes = new Map(marcados.map((j) => [j.id, j.colaborador_nome]));
    const falhas = r.j.resultados.filter((x) => !x.ok);
    const avisos = [...new Set(r.j.resultados.filter((x) => x.ok && x.aviso).map((x) => x.aviso as string))];
    const verbo = acao === 'aprovar' ? 'aprovada(s)' : 'recusada(s)';
    setMsg({
      tipo: falhas.length ? 'alerta' : 'ok',
      texto: `${r.j.sucesso} ${verbo}.${falhas.length ? ` ${falhas.length} não: ${falhas.map((f) => `${nomes.get(f.id)} (${f.erro})`).join('; ')}.` : ''}${avisos.length ? ` ${avisos.join(' ')}` : ''}`,
    });
    r.j.resultados.filter((x) => x.ok).forEach((x) => marcarTocado(x.id));
    setSel(new Set());
    carregar();
  }

  return (
    <>
      <CadastrosPendentes versao={versao} />
      <div className="filtros">
        <label className="campo compacto">Mostrar
          <select value={so} onChange={(e) => setSo(e.target.value as 'meus' | 'todos')}>
            <option value="meus">Só as que eu posso aprovar</option>
            <option value="todos">Todas da minha área</option>
          </select>
        </label>
        {setores.length > 1 && (
          <label className="campo compacto">Setor
            <select value={setor} onChange={(e) => setSetor(e.target.value)}>
              <option value="">Todos</option>
              {setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </label>
        )}
      </div>
      {msg && (
        <div className={`aviso ${msg.tipo}`} role="status">
          {msg.texto}
          {msg.id && aoVerHistorico && <> <button className="botao-link forte" onClick={() => aoVerHistorico(msg.id!)}>Ver no histórico</button></>}
        </div>
      )}
      {aConfirmar.length > 0 && (
        <section className="bloco-caixa">
          <h2>Confirmar para enviar ao RH <span className="qtd urgente">{aConfirmar.length}</span></h2>
          <p className="meta" style={{ margin: 0 }}>Avisos antecipados cujo dia chegou. O e-mail oficial só vai para o RH depois que alguém da gestão confirmar o que aconteceu. Os que esperam há mais tempo aparecem primeiro.</p>
          <div className="grade-cartoes">
            {aConfirmar.map((j) => (
              <CartaoJust key={j.id} j={j} possoAgir mostrarSetor={setores.length > 1}
                acoes={<ConfirmarDia j={j} aoMudar={(m) => { marcarTocado(j.id); setMsg({ tipo: 'ok', texto: m, id: j.id }); carregar(); }} />} />
            ))}
          </div>
        </section>
      )}
      <section className="bloco-caixa">
        <h2>Aprovar {visiveis.some(possoAgir) && <span className={`qtd${visiveis.some((j) => j.escalado_em) ? ' urgente' : ''}`}>{visiveis.filter(possoAgir).length}</span>}</h2>
        {visiveis.some((j) => j.escalado_em) && <p className="meta" style={{ margin: 0 }}>As paradas há mais de um dia aparecem primeiro; depois, as mais recentes.</p>}
      {!carregando && visiveis.length === 0 && <div className="vazio">Nenhuma justificativa aguardando você.</div>}
      {selecionaveis.length > 1 && (
        <div className="acoes" style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--fundo, #F3F1EC)', padding: '8px 0', flexWrap: 'wrap' }}>
          <label className="check" style={{ minHeight: 36 }}>
            <input type="checkbox" checked={marcados.length === selecionaveis.length} onChange={(e) => setSel(e.target.checked ? new Set(selecionaveis.map((j) => j.id)) : new Set())} />
            Selecionar todas ({selecionaveis.length})
          </label>
          <button className="btn pequeno" disabled={!marcados.length || ocupadoLote} onClick={() => decidirLote('aprovar')}>
            {ocupadoLote ? 'Enviando…' : `Aprovar selecionadas (${marcados.length})`}
          </button>
          <button className="btn pequeno perigo" disabled={!marcados.length || ocupadoLote} onClick={() => setRecusandoLote(true)}>
            Recusar selecionadas
          </button>
        </div>
      )}
      <div className="grade-cartoes">
        {visiveis.map((j) => (
          <CartaoJust
            key={j.id}
            j={j}
            possoAgir={possoAgir(j)}
            mostrarSetor={setores.length > 1}
            selecao={possoAgir(j) && !precisaConfirmarHorario(j) && selecionaveis.length > 1 ? { marcado: sel.has(j.id), alternar: () => alternar(j.id) } : undefined}
            acoes={
              possoAgir(j) ? (
                <div className="grade2">
                  <button className="btn pequeno perigo" disabled={ocupado === j.id} onClick={() => setRecusando(j)}>Recusar</button>
                  {precisaConfirmarHorario(j) ? (
                    <button className="btn pequeno" disabled={ocupado === j.id} onClick={() => abrirConferencia(j)}>
                      {ocupado === j.id ? 'Enviando…' : 'Conferir horário e aprovar'}
                    </button>
                  ) : (
                    <button className="btn pequeno" disabled={ocupado === j.id} onClick={() => decidir(j, 'aprovar')}>
                      {ocupado === j.id ? 'Enviando…' : j.nivel_atual < j.niveis_exigidos ? `Aprovar etapa ${j.nivel_atual}` : 'Aprovar'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="meta">Aguardando outro cargo nesta etapa.</div>
              )
            }
          />
        ))}
      </div>
      </section>
      {proximos.length > 0 && (
        <details className="proximos">
          <summary>Próximos dias ({proximos.length}) · aprovados que ainda vão acontecer</summary>
          <ul>
            {proximos.map((j) => (
              <li key={j.id}>
                <strong>{j.colaborador_nome}</strong>
                <span>{nomeOcorrencia(j.tipo, j.situacao)} · {fmtData(j.data)}{camposDe(j.tipo, j.situacao).map((c) => fmtHora(j[c])).filter(Boolean).length ? ` · ${camposDe(j.tipo, j.situacao).map((c) => fmtHora(j[c])).filter(Boolean).join('–')}` : ''}</span>
                <span className="quando">{j.horario_a_informar && !j.hora_chegada ? 'informa o horário ao chegar' : `você confirma em ${new Date(j.pergunta_em!).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às')}`}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {conferindo && (
        <Modal titulo={`Conferir horário · ${conferindo.colaborador_nome}`} aoFechar={() => setConferindo(null)}>
          <p className="meta" style={{ margin: 0 }}>
            O colaborador não lembrava o horário{camposDe(conferindo.tipo, conferindo.situacao).some((c) => conferindo[c]) ? ', então veio o horário do turno' : ''}. Confirme ou corrija. É este horário que vai para o RH, com o seu nome.
          </p>
          <div className="grade2">
            {camposDe(conferindo.tipo, conferindo.situacao).map((c) => (
              <label className="campo" key={c}>
                {rotuloCampo(conferindo.tipo, c)}
                <input type="time" value={horasConf[c] ?? ''} onChange={(e) => setHorasConf((h) => ({ ...h, [c]: e.target.value }))} />
              </label>
            ))}
          </div>
          <div className="acoes" style={{ justifyContent: 'flex-end' }}>
            <button className="btn pequeno neutro" onClick={() => setConferindo(null)}>Voltar</button>
            <button
              className="btn pequeno"
              disabled={camposDe(conferindo.tipo, conferindo.situacao).some((c) => !horasConf[c])}
              onClick={() => {
                const j = conferindo;
                setConferindo(null);
                decidir(j, 'aprovar', '', horasConf);
              }}
            >
              {conferindo.nivel_atual < conferindo.niveis_exigidos ? `Confirmar horário e aprovar etapa ${conferindo.nivel_atual}` : 'Confirmar horário e aprovar'}
            </button>
          </div>
        </Modal>
      )}
      {recusandoLote && (
        <RecusarModal
          itens={marcados}
          aoDp={aoDp}
          aoFechar={() => setRecusandoLote(false)}
          aoConfirmar={(motivo, obs) => { setRecusandoLote(false); decidirLote('recusar', motivo, obs); }}
        />
      )}
      {recusando && (
        <RecusarModal
          itens={[recusando]}
          aoDp={aoDp}
          aoFechar={() => setRecusando(null)}
          aoConfirmar={(motivo, obs) => { const j = recusando; setRecusando(null); decidir(j, 'recusar', motivo, undefined, obs); }}
        />
      )}
    </>
  );
}
