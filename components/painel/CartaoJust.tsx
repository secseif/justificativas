'use client';

import { useEffect, useState } from 'react';
import { tipoInfo, rotuloCampo, fmtData, fmtHora, fmtMinutos, fmtDataHora, CARGOS, STATUS_LABEL, camposDe, nomeOcorrencia, duracaoMin, TIPOS_HORA_EXTRA, type Campo } from '@/lib/tipos';
import { api } from '../cliente';
import Modal from '../Modal';
import type { Just } from './tipos';
import { useFotoColaborador } from './fotos';
import { proximoPasso } from './passo';
import { ehNovo } from './visto';

const PREV = { hora_chegada: 'previsto_chegada', hora_saida: 'previsto_saida', hora_retorno: 'previsto_retorno' } as const;
const temPrev = (c: Campo): c is keyof typeof PREV => c in PREV;

type Detalhe = {
  etapas: { nivel: number; decisao: string; comentario: string | null; criado_em: string; gestor_desc: string | null; gestor: { nome: string; cargo: string } | null; titular: { nome: string } | null }[];
  anexos: { id: string; nome_original: string; tipo_mime: string; tamanho: number; conferido: boolean; conferido_em: string | null; enviado_em: string }[];
};

export default function CartaoJust({ j, mostrarSetor, acoes, selecao, possoAgir = false, destaque = false }: { j: Just; mostrarSetor?: boolean; acoes?: React.ReactNode; selecao?: { marcado: boolean; alternar: () => void }; possoAgir?: boolean; destaque?: boolean }) {
  const passo = proximoPasso(j, possoAgir);
  const novo = ehNovo(j.id, j.atualizado_em);
  const info = tipoInfo(j.tipo);
  const [aberto, setAberto] = useState(false);
  const [fotoFalhou, setFotoFalhou] = useState(false);
  const foto = useFotoColaborador(j.colaborador_id);
  const iniciais = j.colaborador_nome.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const campos = camposDe(j.tipo, j.situacao);
  const estimadoAberto = !!j.horario_estimado && !j.horario_confirmado_por;
  const durIntervalo = (j.tipo === 'intervalo' && j.situacao) || j.tipo === 'saida_expediente' ? duracaoMin(j.hora_saida, j.hora_retorno) : null;
  const mudancas = campos
    .filter(temPrev)
    .filter((c) => j[PREV[c]] && fmtHora(j[PREV[c]]) !== fmtHora(j[c]))
    .map((c) => `${rotuloCampo(j.tipo, c)}: previsto ${fmtHora(j[PREV[c]])} → real ${fmtHora(j[c])}`);

  return (
    <div id={`just-${j.id}`} className={`cartao${j.recorrente ? ' destaque-recorrente' : ''}${destaque ? ' acabou-de-mexer' : ''}`} style={selecao?.marcado ? { outline: '2px solid var(--marca, #0F5F55)' } : undefined}>
      <div className={`faixa-passo ${passo.cor}`}>
        <div className="faixa-texto"><strong>{passo.titulo}</strong>{passo.texto ? <> · {passo.texto}</> : null}</div>
        {novo && <span className="selo-novo">Novo</span>}
      </div>
      {selecao && (
        <label className="check" style={{ minHeight: 28, fontSize: 13, marginBottom: 4 }}>
          <input type="checkbox" checked={selecao.marcado} onChange={selecao.alternar} aria-label={`Selecionar ${j.colaborador_nome}`} /> Selecionar
        </label>
      )}
      <div className="cab-cartao">
        <div className="linha-foto" style={{ gap: 10, minWidth: 0 }}>
        {foto && !fotoFalhou ? <img className="avatar pequeno" src={foto} alt={`Foto de ${j.colaborador_nome}`} onError={() => setFotoFalhou(true)} /> : <div className="avatar pequeno" aria-hidden>{iniciais}</div>}
        <div style={{ minWidth: 0 }}>
          <div className="nome">{j.colaborador_nome}{j.solicitante_cargo && <span className="tag neutra" style={{ marginLeft: 8, verticalAlign: 'middle' }}>{CARGOS[j.solicitante_cargo] ?? j.solicitante_cargo}</span>}</div>
          <div className="sub">Crachá {j.colaborador_cracha} · {j.turno_nome}{mostrarSetor && j.setores ? ` · ${j.setores.nome}` : ''}{j.area_nome ? ` › ${j.area_nome}` : ''}</div>
        </div>
        </div>
        <span className={`tag ${j.status}`}>{j.status === 'pendente' ? info?.label : STATUS_LABEL[j.status]}</span>
      </div>
      <div className="meta" style={{ marginTop: -4 }}>Enviada em <strong>{fmtDataHora(j.criado_em)}</strong> {j.canal === 'quiosque' ? 'pelo quiosque' : 'pelo celular/computador'}</div>
      <div className="fatos">
        <div><span className="meta">Data </span><strong>{fmtData(j.data)}</strong></div>
        {(j.status !== 'pendente' || j.situacao) && <div><span className="meta">{j.status !== 'pendente' ? 'Ocorrência ' : j.tipo === 'esquecimento' ? 'Batida esquecida: ' : 'O que houve: '}</span><strong>{j.status === 'pendente' ? nomeOcorrencia(j.tipo, j.situacao).split(' · ')[1] ?? nomeOcorrencia(j.tipo, j.situacao) : nomeOcorrencia(j.tipo, j.situacao)}</strong></div>}
        {campos.map((c) => (
          <div key={c}><span className="meta">{rotuloCampo(j.tipo, c)} </span><strong>{fmtHora(j[c]) || (j.horario_estimado ? 'a confirmar' : 'a informar')}</strong></div>
        ))}
        {durIntervalo !== null && <div><span className="meta">{j.tipo === 'intervalo' ? 'Duração do intervalo ' : 'Tempo fora '}</span><strong>{fmtMinutos(durIntervalo)}</strong></div>}
        {TIPOS_HORA_EXTRA.includes(j.tipo) && !!j.minutos && <div><span className="meta">Hora extra </span><strong>{fmtMinutos(j.minutos)}</strong></div>}
        {j.tipo === 'falta' && <div><span className="meta">Período </span><strong>Dia inteiro</strong></div>}
        {j.minutos !== null && !TIPOS_HORA_EXTRA.includes(j.tipo) && j.tipo !== 'saida_expediente' && !(j.fora_do_turno && !j.minutos) && !(j.tipo === 'intervalo' && j.situacao && !j.minutos) && <div><span className="meta">Fora da jornada </span><strong>{fmtMinutos(j.minutos)}</strong></div>}
      </div>
      <div className="motivo"><strong>{j.categoria}</strong>{j.motivo ? ` — ${j.motivo}` : ''}</div>
      <div className="selos">
        {j.horario_a_informar && !j.hora_chegada ? <span className="tag pendente">Horário a informar</span> : j.horario_a_informar ? <span className="tag marca">Horário informado na chegada</span> : j.modalidade === 'antecipada' && <span className="tag marca">Pedido antecipado</span>}
        {j.fora_do_turno && <span className="tag recusado">Fora do horário do turno</span>}
        {estimadoAberto && <span className="tag pendente">Horário a confirmar</span>}
        {j.horario_estimado && j.horario_confirmado_por && <span className="tag marca">Horário confirmado por {j.horario_confirmado_por}</span>}
        {j.situacao === 'voltou_antes' && <span className="tag pendente">Intervalo reduzido</span>}
        {j.escalado_em && j.status === 'pendente' && <span className="tag pendente">Escalada (atrasada)</span>}
        {j.recorrente && <span className="tag pendente">Recorrente</span>}
        {j.anexos?.length > 0 && <span className="tag neutra">{j.anexos.length} comprovante(s)</span>}
        {j.exige_anexo && !j.anexos?.length && j.status !== 'recusado' && <span className="tag pendente">Sem comprovante</span>}
        {j.canal === 'quiosque' && <span className="tag neutra">Quiosque</span>}
        {j.ajuste_horario && j.status === 'pendente' && <span className="tag pendente">Ajuste de horário</span>}
        {j.confirmado_fora && <span className="tag recusado">Confirmado fora da unidade</span>}
        {j.confirmacao === 'nao_confirmada' && <span className="tag neutra">Horário não confirmado</span>}
      </div>
      {estimadoAberto && j.status === 'pendente' && (
        <div className="aviso alerta" style={{ fontSize: 13 }}>
          <strong>O colaborador não lembrava o horário.</strong> {campos.some((c) => j[c]) ? 'Veio o horário do turno.' : 'O turno não tem esse horário cadastrado.'} Confira e, se preciso, corrija ao aprovar. O RH recebe o horário que você confirmar.
        </div>
      )}
      {j.fora_do_turno && j.status === 'pendente' && (
        <div className="aviso alerta" style={{ fontSize: 13 }}>
          <strong>Horário fora do turno {j.turno_nome}.</strong> O sistema avisou o colaborador que esse horário não combina com o turno dele e ele confirmou assim mesmo. Confira o tipo e o horário antes de aprovar (se preciso, recuse explicando o que corrigir).
        </div>
      )}
      {mudancas.length > 0 && <div className="meta"><strong>{mudancas.join(' · ')}</strong></div>}
      {j.declaracao && !j.confirmacao && (
        <div className="aviso alerta" style={{ fontSize: 13 }}>
          <strong>O colaborador declarou:</strong>{' '}
          {j.declaracao === 'compareceu'
            ? 'veio trabalhar'
            : `horário real ${Object.entries(j.declaracao_horas ?? {}).map(([c, v]) => `${rotuloCampo(j.tipo, c as 'hora_chegada').toLowerCase()} ${v}`).join(', ')}`}
          {j.declaracao_origem?.texto ? `, ${j.declaracao_origem.texto}` : ''}{j.declaracao_em ? ` · ${fmtDataHora(j.declaracao_em)}` : ''}. Confira antes de confirmar.
        </div>
      )}
      {j.confirmacao && j.confirmacao !== 'nao_confirmada' && j.confirmado_por_desc && (
        <div className={j.confirmado_fora ? 'aviso erro' : 'meta'}>
          {j.confirmacao === 'compareceu' ? 'Comparecimento confirmado' : j.tipo === 'falta' ? 'Falta confirmada' : j.confirmacao === 'confirmada' ? 'Confirmado como avisado' : 'Horário real confirmado'} por <strong>{j.confirmado_por_desc}</strong>
          {j.confirmacao_origem?.texto ? `, ${j.confirmacao_origem.texto}` : ''}{j.confirmado_em ? ` · ${fmtDataHora(j.confirmado_em)}` : ''}
          {j.confirmado_fora && j.confirmacao_origem?.motivo_fora ? <> · <strong>Motivo:</strong> {j.confirmacao_origem.motivo_fora}</> : null}
        </div>
      )}
      {j.status === 'recusado' && j.motivo_recusa && (
        <div className="aviso erro">
          <strong>Motivo da recusa:</strong> {j.motivo_recusa}
          {j.recusa_obs_interna && <div style={{ marginTop: 4, fontSize: 13 }}><strong>Observação interna</strong> (o colaborador não vê): {j.recusa_obs_interna}</div>}
        </div>
      )}
      {j.status === 'aprovado' && !j.email_enviado && j.email_erro && <div className="aviso erro" style={{ fontSize: 13 }}><strong>E-mail para o RH não enviado:</strong> {j.email_erro}</div>}
      {j.status !== 'pendente' && (j.decidido_por_desc || j.decisor) && (
        <div className="meta">
          <strong>{j.status === 'cancelado' ? 'Aviso aprovado' : STATUS_LABEL[j.status]} por {j.decidido_por_desc ?? `${j.decisor!.nome} · ${CARGOS[j.decisor!.cargo] ?? ''}`}</strong> em {fmtDataHora(j.decidido_em)}
        </div>
      )}
      <div className="acoes">
        <button className="btn mini neutro" onClick={() => setAberto(true)}>Detalhes e comprovantes</button>
      </div>
      {acoes}
      {aberto && <DetalheModal j={j} aoFechar={() => setAberto(false)} />}
    </div>
  );
}

function DetalheModal({ j, aoFechar }: { j: Just; aoFechar: () => void }) {
  const [d, setD] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    api<Detalhe>(`/api/justificativas/${j.id}/detalhe`).then((r) => (r.ok ? setD(r.j) : setErro(r.j.erro || 'Erro ao carregar.')));
  }, [j.id]);

  async function abrir(id: string) {
    setErro('');
    const r = await api<{ url: string }>(`/api/anexos/${id}`);
    if (!r.ok) return setErro(r.j.erro || 'Não foi possível abrir.');
    window.open(r.j.url, '_blank', 'noopener');
  }

  async function conferir(id: string, v: boolean) {
    const r = await api(`/api/anexos/${id}`, { method: 'PATCH', body: { conferido: v } });
    if (!r.ok) return setErro(r.j.erro || 'Erro.');
    setD((x) => x && { ...x, anexos: x.anexos.map((a) => (a.id === id ? { ...a, conferido: v } : a)) });
  }

  return (
    <Modal titulo={`${j.colaborador_nome} · ${fmtData(j.data)}`} aoFechar={aoFechar}>
      {erro && <div className="aviso erro">{erro}</div>}
      <div className="coluna-gap" style={{ gap: 8 }}>
        <h3 style={{ margin: 0, fontSize: 15 }}>Linha do tempo</h3>
        <div className="meta">Enviada em {fmtDataHora(j.criado_em)} pelo {j.canal === 'quiosque' ? 'quiosque' : 'celular/computador'} · {j.modalidade === 'antecipada' ? 'pedido antecipado' : 'justificativa posterior'}</div>
        {j.escalado_em && <div className="meta">Escalada em {fmtDataHora(j.escalado_em)} por falta de decisão no prazo</div>}
        {d?.etapas.map((e, i) => (
          <div key={i} className="meta">
            Etapa {e.nivel}: <strong>{e.decisao === 'aprovado' ? 'aprovada' : 'recusada'}</strong> por {e.gestor_desc ?? `${e.gestor?.nome} (${CARGOS[e.gestor?.cargo ?? ''] ?? ''})${e.titular ? ` substituindo ${e.titular.nome}` : ''}`} em {fmtDataHora(e.criado_em)}
            {e.comentario ? ` — “${e.comentario}”` : ''}
          </div>
        ))}
        {d && d.etapas.length === 0 && <div className="meta">Ainda sem decisão.</div>}
      </div>
      <div className="coluna-gap" style={{ gap: 8 }}>
        <h3 style={{ margin: 0, fontSize: 15 }}>Comprovantes</h3>
        {!d && <div className="meta">Carregando…</div>}
        {d?.anexos.length === 0 && <div className="meta">Nenhum comprovante enviado.</div>}
        {d?.anexos.map((a) => (
          <div key={a.id} className="acoes" style={{ justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{a.nome_original}</div>
              <div className="meta">{Math.round(a.tamanho / 1024)} KB · enviado em {fmtDataHora(a.enviado_em)}</div>
            </div>
            <div className="acoes">
              <button className="btn mini contorno" onClick={() => abrir(a.id)}>Abrir</button>
              <label className="check" style={{ minHeight: 36, fontSize: 13 }}>
                <input type="checkbox" checked={a.conferido} onChange={(e) => conferir(a.id, e.target.checked)} /> Conferido
              </label>
            </div>
          </div>
        ))}
        {j.motivo_sensivel && <div className="dica">Dado de saúde: o acesso fica registrado na auditoria.</div>}
      </div>
    </Modal>
  );
}
