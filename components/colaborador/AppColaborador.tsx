'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { EmpresaPublica } from '@/lib/empresa';
import { RelatarProblema } from '@/components/RelatarProblema';
import { AbaSuporte } from '@/components/suporte/AbaSuporte';
import {
  CARGOS, GRUPOS, opcaoInfo, camposDe, nomeOcorrencia, type GrupoId, type Campo, type TipoId, rotuloCampo, linhasJustificativa, tipoInfo, fmtData, horarioTexto, STATUS_LABEL,
} from '@/lib/tipos';
import { apiColab, hojeISO, enviarAnexo, baixarArquivo, fotoParaDataUrl, obterLocal, chaveQuiosque, guardarChaveQuiosque, cacheSessao, mesAtualCliente } from '../cliente';
import Acesso from './Acesso';
import { coerenciaTurno, horariosDoTurno, type Incoerencia, type Sugestao, type TurnoRef } from '@/lib/coerencia';

type Eu = {
  ehGestor?: boolean;
  gestaoComo?: { nome: string; cargo: string } | null;
  somenteLeitura?: boolean;
  colaborador: { nome: string; cracha: string; setor: string; area?: string; foto?: boolean; turno: string; turno_inicio?: string | null; turno_fim?: string | null; intervalo_inicio?: string | null; intervalo_min?: number | null };
  termoPendente: boolean;
  termo: { versao: string; texto: string };
  /** mês atual (AAAA-MM) no fuso da empresa e meses com justificativas, para o filtro do histórico */
  mesAtual?: string;
  meses?: { mes: string; total: number }[];
  prazoRetroativoHoras: number;
  motivos: { nome: string; exige_anexo: boolean }[];
  historico: {
    id: string; data: string; tipo: string; situacao?: string | null; hora_chegada: string | null; hora_saida: string | null; hora_retorno: string | null; hora_fim?: string | null; horario_a_informar?: boolean; horario_estimado?: boolean; horario_confirmado_por?: string | null;
    categoria: string; motivo: string; status: string; motivo_recusa: string | null; decidido_por_desc: string | null; decidido_em: string | null; modalidade: string; exige_anexo: boolean;
    criado_em: string; nivel_atual: number; niveis_exigidos: number; anexos: { id: string; nome_original: string; conferido: boolean }[];
    previsto_chegada: string | null; previsto_saida: string | null; previsto_retorno: string | null;
    confirmacao: string | null; confirmado_por_desc: string | null; confirmado_em: string | null; ajuste_horario: boolean;
    declaracao: string | null; declaracao_horas: Record<string, string> | null;
    previsto_enviado_em: string | null; email_oficial_em: string | null;
  }[];
};

type Aba = 'nova' | 'historico' | 'dados' | 'suporte';
type Item = Eu['historico'][number];

const hm = (h?: string | null) => (h ? h.slice(0, 5) : '');
const PREV = { hora_chegada: 'previsto_chegada', hora_saida: 'previsto_saida', hora_retorno: 'previsto_retorno' } as const;
/** Campos com previsão (aviso antecipado). O esquecimento nunca é antecipado. */
const camposPrev = (tipo: string) => (tipoInfo(tipo)?.campos ?? []).filter((c): c is keyof typeof PREV => c in PREV);

/** Texto do botão "não aconteceu" conforme o tipo */
function rotuloCompareceu(tipo: string) {
  if (tipo === 'falta') return 'Vim trabalhar';
  if (tipo === 'chegada_atrasada') return 'Cheguei no horário normal';
  if (tipo === 'saida_antecipada') return 'Não precisei sair mais cedo';
  if (tipo === 'saida_tardia') return 'Saí no horário normal';
  if (tipo === 'intervalo' || tipo === 'saida_expediente') return 'Não precisei sair';
  return 'Não precisei chegar antes';
}

function diasEntre(a: string, b: string) {
  const t = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  return Math.round((t(b) - t(a)) / 86400000);
}

/** Dá para confirmar como foi o dia? (aviso antecipado, do dia da ocorrência até o dia seguinte) */
function podeConfirmar(h: Item) {
  if (h.modalidade !== 'antecipada' || !['pendente', 'aprovado'].includes(h.status)) return false;
  if (h.confirmacao && h.confirmacao !== 'nao_confirmada') return false;
  if (h.declaracao) return false;
  const d = diasEntre(h.data, hojeISO());
  return d >= 0 && d <= 1;
}
const TEMPO_QUIOSQUE_S = 90;

/** Monta o conteúdo na primeira vez que fica visível e depois o mantém (sem recarregar) */
function Montar({ quando, children }: { quando: boolean; children: React.ReactNode }) {
  const [jaMontou, setJaMontou] = useState(quando);
  useEffect(() => {
    if (quando) setJaMontou(true);
  }, [quando]);
  return jaMontou ? <>{children}</> : null;
}

function Check() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

export default function AppColaborador({ empresa, modo }: { empresa: EmpresaPublica; modo: 'pessoal' | 'quiosque' }) {
  const quiosque = modo === 'quiosque';
  const [estado, setEstado] = useState<'carregando' | 'fora' | 'dentro'>('carregando');
  const [token, setToken] = useState<string | null>(null);
  const [eu, setEu] = useState<Eu | null>(null);
  const [aba, setAba] = useState<Aba>('nova');
  const [nomeQuiosque, setNomeQuiosque] = useState<string | null | undefined>(undefined);
  // link do e-mail do suporte: /e/empresa?aba=suporte
  useEffect(() => {
    if (!quiosque && new URL(window.location.href).searchParams.get('aba') === 'suporte') setAba('suporte');
  }, [quiosque]);

  // Quiosque: ativação pelo link gerado na Administração (?ativar=...) e conferência do cadastro
  useEffect(() => {
    if (!quiosque) return;
    const url = new URL(window.location.href);
    const ativar = url.searchParams.get('ativar');
    if (ativar) {
      guardarChaveQuiosque(ativar);
      url.searchParams.delete('ativar');
      window.history.replaceState(null, '', url.pathname + url.search);
    }
    if (!chaveQuiosque()) return setNomeQuiosque(null);
    apiColab<{ quiosque: string | null }>(`/api/quiosque?empresa=${encodeURIComponent(empresa.slug)}`).then((r) => setNomeQuiosque(r.ok ? r.j.quiosque : null));
  }, [quiosque, empresa.slug]);

  const carregar = useCallback(
    async (tk: string | null = token) => {
      const r = await apiColab<Eu>('/api/colaborador/eu', { token: tk }).catch(() => null);
      if (!r || r.status >= 500) {
        // sem internet/instável: mantém o que está na tela (ou volta para a entrada)
        setEstado((e) => (e === 'carregando' ? 'fora' : e));
        return;
      }
      if (!r.ok) {
        cacheSessao.limpar();
        setEstado('fora');
        setEu(null);
        return;
      }
      if (!quiosque) {
        cacheSessao.gravar(`eu:${empresa.slug}`, r.j);
        cacheSessao.limpar(`hist:${empresa.slug}:`); // meses filtrados recarregam com os dados novos
      }
      setEu(r.j);
      setEstado('dentro');
    },
    [token, quiosque, empresa.slug]
  );

  useEffect(() => {
    if (quiosque) setEstado('fora');
    else {
      // abre na hora com o que já estava carregado nesta sessão e confere em segundo plano
      const c = cacheSessao.ler<Eu>(`eu:${empresa.slug}`);
      if (c) {
        setEu(c);
        setEstado('dentro');
      }
      carregar(null);
    }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sair = useCallback(async () => {
    cacheSessao.limpar();
    if (!quiosque) await apiColab('/api/colaborador/sair', { method: 'POST' });
    setToken(null);
    setEu(null);
    setAba('nova');
    setEstado('fora');
  }, [quiosque]);

  // Virou o mês com o app aberto (ou voltou para ele no dia seguinte): recarrega e mostra o mês novo
  useEffect(() => {
    if (estado !== 'dentro' || !eu?.mesAtual) return;
    const conferir = () => {
      if (document.visibilityState === 'visible' && mesAtualCliente(empresa.fuso) !== eu.mesAtual) carregar();
    };
    document.addEventListener('visibilitychange', conferir);
    const t = setInterval(conferir, 60000);
    return () => {
      document.removeEventListener('visibilitychange', conferir);
      clearInterval(t);
    };
  }, [estado, eu?.mesAtual, empresa.fuso, carregar]);

  // Quiosque: volta ao início sozinho após inatividade
  const ultimaAcao = useRef(Date.now());
  useEffect(() => {
    if (!quiosque || estado !== 'dentro') return;
    const marcar = () => (ultimaAcao.current = Date.now());
    ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, marcar));
    const t = setInterval(() => {
      if (Date.now() - ultimaAcao.current > TEMPO_QUIOSQUE_S * 1000) sair();
    }, 5000);
    return () => {
      clearInterval(t);
      ['pointerdown', 'keydown'].forEach((ev) => window.removeEventListener(ev, marcar));
    };
  }, [quiosque, estado, sair]);

  const estilo = { ['--marca' as string]: empresa.cor_primaria } as React.CSSProperties;

  return (
    <div style={estilo} className={quiosque ? 'quiosque' : undefined}>
      <header className="topo">
        <div className="topo-in" style={quiosque ? { maxWidth: 640 } : undefined}>
          <div className="topo-marca">
            {empresa.logo_url && <img src={empresa.logo_url} alt="" />}
            <div style={{ minWidth: 0 }}>
              <h1>Justificativas</h1>
              <p>{eu ? `${eu.colaborador.nome} · ${eu.colaborador.setor}${eu.colaborador.area ? ` › ${eu.colaborador.area}` : ''} · ${eu.colaborador.turno}` : empresa.nome}</p>
            </div>
          </div>
          {estado === 'dentro' ? (
            <button className="botao-link" onClick={sair}>{quiosque ? 'Finalizar' : 'Sair'}</button>
          ) : (
            !quiosque && <a className="link-topo" href="/painel">Sou gestor</a>
          )}
        </div>
      </header>

      <main className="conteudo">
        {quiosque && nomeQuiosque !== undefined && (
          <div className={`aviso ${nomeQuiosque ? 'ok' : 'alerta'}`} style={{ fontSize: 13 }}>
            {nomeQuiosque
              ? <>Quiosque cadastrado: <strong>{nomeQuiosque}</strong></>
              : 'Este aparelho não está cadastrado como quiosque da empresa. Confirmações de comparecimento feitas aqui não valem como presença na unidade.'}
          </div>
        )}
        {estado === 'carregando' && <div className="meta">Carregando…</div>}
        {estado === 'fora' && (
          <Acesso
            empresa={empresa}
            quiosque={quiosque}
            aoEntrar={(tk) => {
              setToken(tk);
              ultimaAcao.current = Date.now();
              carregar(tk);
            }}
          />
        )}
        {estado === 'dentro' && eu?.somenteLeitura && (
          <div className="aviso alerta">O período de piloto terminou. Você ainda pode consultar seu histórico, mas não é possível enviar justificativas novas por aqui. Procure sua liderança.</div>
        )}
        {estado === 'dentro' && eu && (
          eu.termoPendente ? (
            <TermoNovo eu={eu} token={token} aoAceitar={() => carregar()} />
          ) : (
            <>
              {eu.ehGestor && (
                <a className="aviso info" href={`/painel?como=${encodeURIComponent(eu.colaborador.cracha)}`} style={{ display: 'block', textDecoration: 'none' }}>
                  Você também é da gestão{eu.gestaoComo ? <> como <strong>{eu.gestaoComo.nome} · {CARGOS[eu.gestaoComo.cargo] ?? eu.gestaoComo.cargo}</strong></> : ''}. <strong>Para validar pendências e cadastros, abra o painel de gestão →</strong>
                  <span className="dica" style={{ display: 'block', marginTop: 4 }}>Não é você? Avise o RH: o crachá {eu.colaborador.cracha} está ligado a esse cadastro da gestão.</span>
                </a>
              )}
              <div className="abas" role="tablist">
                <button className="aba" role="tab" aria-selected={aba === 'nova'} onClick={() => setAba('nova')}>Nova</button>
                <button className="aba" role="tab" aria-selected={aba === 'historico'} onClick={() => setAba('historico')}>Histórico</button>
                {!quiosque && <button className="aba" role="tab" aria-selected={aba === 'dados'} onClick={() => setAba('dados')}>Meus dados</button>}
                {!quiosque && <button className="aba" role="tab" aria-selected={aba === 'suporte'} onClick={() => setAba('suporte')}>Suporte</button>}
              </div>
              {/* as abas ficam montadas: trocar de aba não recarrega nada nem perde o que foi digitado */}
              {!eu.somenteLeitura && <div hidden={aba !== 'nova'}><Formulario eu={eu} token={token} quiosque={quiosque} aoEnviar={() => carregar()} aoFinalizar={quiosque ? sair : undefined} /></div>}
              <div hidden={aba !== 'historico'}><Historico eu={eu} token={token} empresa={empresa} quiosque={quiosque} aoMudar={() => carregar()} /></div>
              {!quiosque && (
                <>
                  <div hidden={aba !== 'dados'}><Montar quando={aba === 'dados'}><MeusDados eu={eu} /></Montar></div>
                  {/* Suporte só carrega na primeira vez que a aba é aberta */}
                  <div hidden={aba !== 'suporte'}><Montar quando={aba === 'suporte'}><AbaSuporte como="colaborador" token={token} /></Montar></div>
                </>
              )}
            </>
          )
        )}
        {estado !== 'carregando' && !(estado === 'dentro' && !quiosque) && <RelatarProblema como={estado === 'dentro' ? 'colaborador' : 'publico'} token={token} slug={empresa.slug} rodape />}
      </main>
    </div>
  );
}

// ------------------------------------------------------------------
function TermoNovo({ eu, token, aoAceitar }: { eu: Eu; token: string | null; aoAceitar: () => void }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="coluna-gap">
      <div className="aviso info">O termo de uso dos seus dados foi atualizado. Leia e aceite para continuar.</div>
      <div className="cartao"><div className="rotulo">Versão {eu.termo.versao}</div><div className="motivo">{eu.termo.texto}</div></div>
      <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> Li e concordo</label>
      <button className="btn" disabled={!ok} onClick={async () => { await apiColab('/api/colaborador/termo', { method: 'POST', token }); aoAceitar(); }}>Continuar</button>
    </div>
  );
}

// ------------------------------------------------------------------
function Formulario({ eu, token, quiosque, aoEnviar, aoFinalizar }: { eu: Eu; token: string | null; quiosque: boolean; aoEnviar: () => void; aoFinalizar?: () => void }) {
  const [grupo, setGrupo] = useState<GrupoId | null>(null);
  const [situacao, setSituacao] = useState<string | null>(null);
  const [data, setData] = useState(hojeISO());
  const [horas, setHoras] = useState<Record<Campo, string>>({ hora_chegada: '', hora_saida: '', hora_retorno: '', hora_fim: '' });
  const [aInformar, setAInformar] = useState(false);
  const [naoLembra, setNaoLembra] = useState(false);
  const [categoria, setCategoria] = useState('');
  const [motivoAuto, setMotivoAuto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState<{ modalidade: string; niveis: number; anexoErro?: string; exige: boolean; enviados: number } | null>(null);
  const [confirmaFora, setConfirmaFora] = useState(false);
  const [avisoServidor, setAvisoServidor] = useState<Incoerencia | null>(null);
  const avisoRef = useRef<HTMLDivElement>(null);

  const futuro = data > hojeISO();
  const g = GRUPOS.find((x) => x.id === grupo) ?? null;
  const opcoes = (g?.opcoes ?? []).filter((o) => !(futuro && o.soPassado));
  const op = opcaoInfo(situacao);
  const tipo: TipoId | null = op?.tipo ?? null;
  const campos: Campo[] = tipo ? camposDe(tipo, situacao) : [];
  const esquecimento = tipo === 'esquecimento';
  const turno: TurnoRef = {
    nome: eu.colaborador.turno,
    inicio: eu.colaborador.turno_inicio,
    fim: eu.colaborador.turno_fim,
    intervalo_min: eu.colaborador.intervalo_min,
    intervalo_inicio: eu.colaborador.intervalo_inicio,
  };
  const doTurno = horariosDoTurno(turno);
  // Horário que não combina com o turno ou com a opção escolhida
  const semHoraAgora = (tipo === 'chegada_atrasada' && aInformar) || (esquecimento && naoLembra);
  const incoerencia: Incoerencia | null =
    !tipo || semHoraAgora || campos.some((c) => !horas[c]) ? null : coerenciaTurno(tipo, horas, turno, situacao) ?? avisoServidor;
  const achaMotivo = (re: RegExp) => eu.motivos.find((m) => re.test(m.nome))?.nome ?? '';
  const motivoHoraExtra = achaMotivo(/hora extra|convoca/i);
  const motivoEsqueci = achaMotivo(/esqueci/i);

  // Mudou a opção ou o horário: a confirmação anterior não vale mais
  useEffect(() => {
    setConfirmaFora(false);
    setAvisoServidor(null);
  }, [situacao, horas.hora_chegada, horas.hora_saida, horas.hora_retorno, horas.hora_fim, aInformar, naoLembra]);
  // Data futura: some com as opções de esquecimento
  useEffect(() => {
    if (futuro && op?.soPassado) setSituacao(null);
  }, [futuro, op?.soPassado]);

  function escolherGrupo(id: GrupoId) {
    setGrupo(id);
    const gg = GRUPOS.find((x) => x.id === id)!;
    escolherOpcao(gg.opcoes.length === 1 ? gg.opcoes[0].id : null);
  }
  function escolherOpcao(id: string | null) {
    setSituacao(id);
    setErro('');
    const o = opcaoInfo(id);
    if (o?.tipo !== 'chegada_atrasada') setAInformar(false);
    if (o?.tipo !== 'esquecimento') setNaoLembra(false);
    // Motivo sugerido pela opção (sem atropelar o que a pessoa escolheu)
    const sugerido = o?.horaExtra ? motivoHoraExtra : o?.tipo === 'esquecimento' ? motivoEsqueci : '';
    if (!categoria || categoria === motivoAuto) {
      setCategoria(sugerido);
      setMotivoAuto(sugerido);
    }
  }
  function aplicarSugestao(s: Sugestao) {
    const o = opcaoInfo(s.situacao);
    if (!o) return;
    setGrupo(o.grupo);
    escolherOpcao(o.id);
  }
  /** Sugestão de horário embaixo do campo ("07:00 · horário do seu turno") */
  function sugestaoCampo(c: Campo) {
    if (!tipo) return null;
    const pode = esquecimento || (tipo === 'intervalo' && c === 'hora_saida' && situacao !== 'saiu_antes');
    return pode ? doTurno[c] ?? null : null;
  }

  const mot = eu.motivos.find((m) => m.nome === categoria);
  const ehOutro = /^outro/i.test(categoria);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (!grupo) return setErro('Escolha o que aconteceu.');
    if (!tipo || !situacao) return setErro(g?.pergunta ? `${g.pergunta} Escolha uma opção.` : 'Escolha o que aconteceu.');
    for (const c of campos) if (!semHoraAgora && !horas[c]) return setErro(`Preencha: ${rotuloCampo(tipo, c)}.`);
    if (!categoria) return setErro('Escolha o motivo.');
    if (ehOutro && motivo.trim().length < 3) return setErro('Descreva o motivo.');
    if (incoerencia && !confirmaFora) {
      avisoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return setErro('Confira o horário (veja o aviso acima).');
    }
    setEnviando(true);
    const soCampos = Object.fromEntries(campos.map((c) => [c, horas[c]]));
    const r = await apiColab<{ id: string; modalidade: string; exige_anexo: boolean; niveis: number }>('/api/justificativas', {
      method: 'POST',
      token,
      body: {
        tipo, situacao, data, categoria, motivo,
        ...(tipo === 'chegada_atrasada' && aInformar ? { hora_a_informar: true } : esquecimento && naoLembra ? { horario_nao_lembra: true } : soCampos),
        ...(confirmaFora ? { confirmar_fora_turno: true } : {}),
      },
    });
    if (!r.ok) {
      setEnviando(false);
      const j = r.j as { erro?: string; fora_turno?: boolean; marca_fora_do_turno?: boolean; sugestoes?: Sugestao[] };
      if (j.fora_turno) {
        setAvisoServidor({ mensagem: j.erro || 'Confira o horário.', sugestoes: j.sugestoes ?? [], foraDoTurno: !!j.marca_fora_do_turno });
        setTimeout(() => avisoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
        return setErro('Confira o horário (veja o aviso acima).');
      }
      return setErro(j.erro || 'Erro ao enviar.');
    }
    let anexoErro: string | undefined;
    let enviados = 0;
    for (const f of arquivos) {
      try {
        await enviarAnexo(r.j.id, f, token);
        enviados++;
      } catch (x) {
        anexoErro = (x as Error).message;
      }
    }
    setEnviando(false);
    setFeito({ modalidade: r.j.modalidade, niveis: r.j.niveis, anexoErro, exige: r.j.exige_anexo, enviados });
    window.scrollTo(0, 0);
    aoEnviar();
  }

  function nova() {
    setFeito(null);
    setMotivo('');
    setCategoria('');
    setMotivoAuto('');
    setArquivos([]);
    setHoras({ hora_chegada: '', hora_saida: '', hora_retorno: '', hora_fim: '' });
    setAInformar(false);
    setNaoLembra(false);
    setGrupo(null);
    setSituacao(null);
    setData(hojeISO());
  }

  useEffect(() => {
    if (feito && aoFinalizar) {
      const t = setTimeout(aoFinalizar, 15000);
      return () => clearTimeout(t);
    }
  }, [feito, aoFinalizar]);

  if (feito && tipo) {
    const horasFeito = esquecimento && naoLembra ? { ...horas, ...Object.fromEntries(campos.map((c) => [c, doTurno[c] ?? ''])) } : horas;
    return (
      <div className="coluna-gap">
        <div className="ok-titulo">
          <div className="bola"><Check /></div>
          <div>
            <h2>{feito.modalidade === 'antecipada' ? 'Pedido enviado' : 'Justificativa enviada'}</h2>
            <p>Aguardando aprovação{feito.niveis > 1 ? ' (duas etapas)' : ''}</p>
          </div>
        </div>
        <div className="cartao">
          {linhasJustificativa({ ...horasFeito, tipo, situacao, horario_estimado: esquecimento && naoLembra, data, categoria, motivo, nome: eu.colaborador.nome, cracha: eu.colaborador.cracha, turno: eu.colaborador.turno, setor: eu.colaborador.setor }).map(([k, v]) => (
            <div className="linha" key={k}><div className="k">{k}</div><div className="v">{v}</div></div>
          ))}
          {feito.enviados > 0 && <div className="linha"><div className="k">Comprovante</div><div className="v">{feito.enviados} arquivo(s) enviado(s)</div></div>}
        </div>
        {feito.anexoErro && <div className="aviso erro">{feito.anexoErro} Você pode anexar depois pelo Histórico.</div>}
        {feito.exige && feito.enviados === 0 && !feito.anexoErro && (
          <div className="aviso alerta">Este motivo pede comprovante. Anexe a foto do documento pelo Histórico assim que tiver.</div>
        )}
        <div className="aviso info">Sua liderança foi avisada. Você recebe o resultado aqui{quiosque ? '' : ' e por e-mail, se cadastrado'}.</div>
        {aoFinalizar ? (
          <button className="btn" onClick={aoFinalizar}>Finalizar</button>
        ) : (
          <button className="btn contorno" onClick={nova}>Nova justificativa</button>
        )}
      </div>
    );
  }

  const tituloAviso = incoerencia?.foraDoTurno ? 'Esse horário não combina com o seu turno.' : 'Confira antes de enviar.';

  return (
    <form onSubmit={enviar} className="coluna-gap">
      <div className="coluna-gap" style={{ gap: 8 }}>
        <div className="rotulo">O que aconteceu (ou vai acontecer)?</div>
        <div className="tipos">
          {GRUPOS.map((t) => (
            <button type="button" key={t.id} className={`tipo${t.id === 'falta' ? ' largo' : ''}`} aria-pressed={grupo === t.id} onClick={() => escolherGrupo(t.id)}>
              {t.label}
              {t.dica && <span className="tipo-dica">{t.dica}</span>}
            </button>
          ))}
        </div>
      </div>

      {g && opcoes.length > 1 && (
        <div className="coluna-gap" style={{ gap: 8 }} role="radiogroup" aria-label={g.pergunta}>
          <div className="rotulo">{g.pergunta}</div>
          <div className="opcoes-batida">
            {opcoes.map((o) => (
              <button type="button" role="radio" key={o.id} className="opcao-batida" aria-checked={situacao === o.id} onClick={() => escolherOpcao(o.id)}>
                <span className="bolinha" aria-hidden />
                {futuro && o.futuro ? o.futuro : o.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {g && (
        <div className="grade2">
          <label className="campo" style={campos.length !== 1 ? { gridColumn: '1 / -1' } : undefined}>
            Data
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} required />
          </label>
          {tipo && campos.length > 0 && esquecimento && <div className="rotulo" style={{ gridColumn: '1 / -1', marginBottom: -4 }}>Que horas você bateu (ou deveria ter batido)?</div>}
          {tipo && campos.map((c) => {
            const sug = sugestaoCampo(c);
            return (
              <div className="campo" key={c}>
                <label htmlFor={`h-${c}`}>{rotuloCampo(tipo, c)}</label>
                {tipo === 'chegada_atrasada' && aInformar ? (
                  <div className="fixo">Informo ao chegar</div>
                ) : esquecimento && naoLembra ? (
                  <div className="fixo">{doTurno[c] ? `${doTurno[c]} · do turno` : 'A liderança informa'}</div>
                ) : (
                  <>
                    <input id={`h-${c}`} type="time" value={horas[c]} onChange={(e) => setHoras({ ...horas, [c]: e.target.value })} required />
                    {sug && horas[c] !== sug && (
                      <button type="button" className="chip-hora" onClick={() => setHoras({ ...horas, [c]: sug })}>{sug} · horário do turno</button>
                    )}
                  </>
                )}
              </div>
            );
          })}
          {tipo === 'falta' && <div className="campo">Período<div className="fixo">Dia inteiro</div></div>}
        </div>
      )}

      {esquecimento && (
        <label className="check" style={{ minHeight: 0 }}>
          <input type="checkbox" checked={naoLembra} onChange={(e) => setNaoLembra(e.target.checked)} />
          <span>Não lembro o horário <span className="dica" style={{ display: 'block' }}>Vai o horário do seu turno e sua liderança confere (e corrige, se precisar) antes de ir para o RH.</span></span>
        </label>
      )}
      {tipo === 'chegada_atrasada' && (
        <label className="check" style={{ minHeight: 0 }}>
          <input type="checkbox" checked={aInformar} onChange={(e) => setAInformar(e.target.checked)} />
          <span>Ainda não sei que horas vou chegar <span className="dica" style={{ display: 'block' }}>Sua liderança já aprova o motivo. Quando chegar, você informa o horário (vale sozinho se for pelo quiosque ou dentro da unidade) e só então vai para o RH.</span></span>
        </label>
      )}

      {incoerencia && (
        <div ref={avisoRef} className={`aviso ${confirmaFora ? 'info' : 'alerta'} coerencia`} role="status">
          <strong>{tituloAviso}</strong> {incoerencia.mensagem}
          {confirmaFora ? (
            <div className="meta" style={{ marginTop: 6 }}>
              Ok, vai assim.{incoerencia.foraDoTurno ? ' Sua liderança vai ver que o horário está fora do turno.' : ''}{' '}
              <button type="button" className="botao-link" onClick={() => setConfirmaFora(false)}>Desfazer</button>
            </div>
          ) : (
            <div className="acoes-coerencia">
              {incoerencia.sugestoes.map((s) => (
                <button type="button" key={s.situacao} className="btn pequeno" onClick={() => aplicarSugestao(s)}>{s.rotulo}</button>
              ))}
              <button type="button" className="btn pequeno contorno" onClick={() => setConfirmaFora(true)}>Está certo, manter assim</button>
            </div>
          )}
          {incoerencia.sugestoes.some((s) => s.horaExtra) && motivoHoraExtra && !confirmaFora && (
            <div className="dica" style={{ marginTop: 6 }}>Ao mudar, o motivo já fica como “{motivoHoraExtra}”. Você pode trocar se for outro.</div>
          )}
        </div>
      )}

      {g && (
        <>
          <p className="dica" style={{ margin: 0 }}>
            {esquecimento ? `Esquecimento de marcação: até ${eu.prazoRetroativoHoras} horas depois.` : `Pode pedir com antecedência (data futura) ou justificar até ${eu.prazoRetroativoHoras} horas depois.`}
          </p>

          <label className="campo">
            Motivo
            <select value={categoria} onChange={(e) => setCategoria(e.target.value)} required>
              <option value="" disabled>Escolha o motivo</option>
              {eu.motivos.map((m) => <option key={m.nome}>{m.nome}</option>)}
            </select>
          </label>
          <label className="campo">
            {ehOutro ? 'Descreva o motivo' : 'Detalhes (opcional)'}
            <textarea rows={3} maxLength={1000} value={motivo} onChange={(e) => setMotivo(e.target.value)} required={ehOutro} />
          </label>

          <label className="campo">
            Comprovante {mot?.exige_anexo ? '(pedido para este motivo)' : '(opcional)'}
            <input type="file" accept="image/*,application/pdf" capture={quiosque ? undefined : 'environment'} multiple onChange={(e) => setArquivos(Array.from(e.target.files ?? []).slice(0, 5))} style={{ height: 'auto', padding: 10 }} />
            <span className="dica">Foto do atestado, declaração ou comprovante. JPG, PNG ou PDF até 8 MB. Só a liderança autorizada e o RH conseguem ver.</span>
          </label>

          {erro && <div className="aviso erro" role="alert">{erro}</div>}
          <button className="btn" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar para aprovação'}</button>
        </>
      )}
    </form>
  );
}

// ------------------------------------------------------------------
function Historico({ eu, token, empresa, quiosque, aoMudar: recarregarEu }: { eu: Eu; token: string | null; empresa: EmpresaPublica; quiosque: boolean; aoMudar: () => void }) {
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [horarioDe, setHorarioDe] = useState<string | null>(null);
  const [horas, setHoras] = useState<Record<string, string>>({});
  const [etapa, setEtapa] = useState('');

  function abrirHorario(h: Item) {
    setHorarioDe(h.id);
    const agoraHm = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false });
    setHoras(Object.fromEntries(camposPrev(h.tipo).map((c) => [c, hm(h[PREV[c]] ?? h[c]) || (h.horario_a_informar ? agoraHm : '')])));
  }

  async function enviarConfirmacao(h: Item, acao: 'compareceu' | 'horario' | 'ocorreu') {
    if (acao !== 'horario' && confirmar !== `${acao}:${h.id}`) return setConfirmar(`${acao}:${h.id}`);
    setConfirmar(null);
    setOcupado(h.id);
    setMsg(null);
    let local = null;
    if (acao !== 'ocorreu' && empresa.pedirLocal && !chaveQuiosque()) {
      setEtapa('Obtendo sua localização…');
      local = await obterLocal();
    }
    setEtapa('Enviando…');
    const r = await apiColab<{ mensagem: string }>(`/api/justificativas/${h.id}/confirmar`, {
      method: 'POST',
      token,
      body: { acao, ...(acao === 'horario' ? horas : {}), local },
    });
    setEtapa('');
    setOcupado(null);
    if (r.ok) {
      setHorarioDe(null);
      setMsg({ t: 'ok', m: r.j.mensagem });
      aoMudar();
    } else setMsg({ t: 'erro', m: r.j.erro || 'Não foi possível confirmar.' });
  }

  async function cancelar(id: string) {
    if (confirmar !== id) return setConfirmar(id);
    setConfirmar(null);
    setOcupado(id);
    const r = await apiColab(`/api/justificativas/${id}/cancelar`, { method: 'POST', token });
    setOcupado(null);
    setMsg(r.ok ? { t: 'ok', m: 'Justificativa cancelada.' } : { t: 'erro', m: r.j.erro || 'Não foi possível cancelar.' });
    aoMudar();
  }

  async function anexar(id: string, files: FileList | null) {
    if (!files?.length) return;
    setOcupado(id);
    setMsg(null);
    try {
      for (const f of Array.from(files).slice(0, 5)) await enviarAnexo(id, f, token);
      setMsg({ t: 'ok', m: 'Comprovante enviado.' });
    } catch (e) {
      setMsg({ t: 'erro', m: (e as Error).message });
    }
    setOcupado(null);
    aoMudar();
  }

  const atual = eu.mesAtual ?? mesAtualCliente(empresa.fuso);
  // null = acompanha o mês atual (vira sozinho quando muda o mês)
  const [mesEscolhido, setMesEscolhido] = useState<string | null>(null);
  const [dia, setDia] = useState('');
  const mes = mesEscolhido ?? atual;
  const chaveMes = (m: string) => `hist:${empresa.slug}:${eu.colaborador.cracha}:${m}`;
  const [doMes, setDoMes] = useState<Record<string, Item[]>>({});
  const [carregandoMes, setCarregandoMes] = useState(false);

  // o mês virou: volta para o atual se a pessoa não tinha escolhido outro de propósito
  const atualAnterior = useRef(atual);
  useEffect(() => {
    if (atualAnterior.current !== atual) {
      atualAnterior.current = atual;
      setMesEscolhido((m) => (m && m !== atual ? m : null));
      setDia('');
    }
  }, [atual]);

  const buscarMes = useCallback(
    async (m: string) => {
      const c = cacheSessao.ler<Item[]>(chaveMes(m));
      if (c) setDoMes((d) => ({ ...d, [m]: c }));
      else setCarregandoMes(true);
      const r = await apiColab<{ historico: Item[] }>(`/api/colaborador/historico?mes=${m}`, { token }).catch(() => null);
      setCarregandoMes(false);
      if (r?.ok) {
        cacheSessao.gravar(chaveMes(m), r.j.historico);
        setDoMes((d) => ({ ...d, [m]: r.j.historico }));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, empresa.slug, eu.colaborador.cracha]
  );
  useEffect(() => {
    if (!quiosque && mes !== atual && !doMes[mes]) buscarMes(mes);
  }, [mes, atual, quiosque, doMes, buscarMes]);

  /** depois de uma ação (cancelar, anexar, confirmar): recarrega o mês atual e o mês aberto */
  function aoMudar() {
    recarregarEu();
    if (mes !== atual) {
      cacheSessao.limpar(`hist:${empresa.slug}:`);
      buscarMes(mes);
    }
  }

  const cartao = (h: Item) => (
        <div className="cartao" key={h.id}>
          <div className="cab-cartao">
            <div>
              <div className="nome">{nomeOcorrencia(h.tipo, h.situacao)}</div>
              <div className="sub">{fmtData(h.data)} · {horarioTexto(h)}</div>
              <div className="sub" style={{ fontSize: 12 }}>Enviada em {new Date(h.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Cuiaba', dateStyle: 'short', timeStyle: 'short' })}</div>
            </div>
            <span className={`tag ${h.status}`}>{STATUS_LABEL[h.status]}</span>
          </div>
          <div className="motivo"><strong>{h.categoria}</strong>{h.motivo ? ` — ${h.motivo}` : ''}</div>
          <div className="selos">
            {h.horario_a_informar ? <span className="tag marca">{h.hora_chegada ? 'Horário informado na chegada' : 'Horário a informar'}</span> : h.modalidade === 'antecipada' && <span className="tag marca">Pedido antecipado</span>}
            {h.horario_estimado && <span className="tag neutra">{h.horario_confirmado_por ? `Horário confirmado por ${h.horario_confirmado_por}` : 'Horário a confirmar pela liderança'}</span>}
            {h.status === 'pendente' && h.niveis_exigidos > 1 && <span className="tag neutra">Etapa {h.nivel_atual} de {h.niveis_exigidos}</span>}
            {h.anexos.length > 0 && <span className="tag neutra">{h.anexos.length} comprovante(s){h.anexos.some((a) => a.conferido) ? ' · conferido' : ''}</span>}
            {h.exige_anexo && h.anexos.length === 0 && ['pendente', 'aprovado'].includes(h.status) && <span className="tag pendente">Falta comprovante</span>}
          </div>
          {h.status !== 'pendente' && h.decidido_por_desc && (
            <div className="sub">{h.status === 'cancelado' ? 'Aviso aprovado' : STATUS_LABEL[h.status]} por <strong>{h.decidido_por_desc}</strong>{h.decidido_em ? ` em ${new Date(h.decidido_em).toLocaleString('pt-BR', { timeZone: 'America/Cuiaba', dateStyle: 'short', timeStyle: 'short' })}` : ''}</div>
          )}
          {h.ajuste_horario && h.status === 'pendente' && <div className="aviso alerta">Ajuste de horário aguardando a liderança revalidar.</div>}
          {h.horario_a_informar && !h.hora_chegada && !h.declaracao && ['pendente', 'aprovado'].includes(h.status) && (
            <div className="aviso info" style={{ fontSize: 14 }}>Horário a informar. Quando chegar, toque em <strong>“Cheguei · informar horário”</strong>. Pelo quiosque ou dentro da unidade, vale na hora e segue para o RH.</div>
          )}
          {!h.horario_a_informar && h.modalidade === 'antecipada' && h.status === 'aprovado' && !h.confirmacao && !h.declaracao && !h.email_oficial_em && (
            <div className="sub">Aguardando o dia. Depois, você informa como foi e sua liderança confirma; só então vai para o RH.</div>
          )}
          {h.declaracao && !h.confirmacao && (
            <div className="aviso alerta" style={{ fontSize: 14 }}>
              Você informou {h.declaracao === 'compareceu' ? 'que veio trabalhar' : `o horário real (${Object.values(h.declaracao_horas ?? {}).join(', ')})`}. Aguardando sua liderança confirmar.
            </div>
          )}
          {h.confirmacao && h.confirmacao !== 'nao_confirmada' && h.confirmado_por_desc && (
            <div className="sub">
              {h.confirmacao === 'compareceu' ? 'Comparecimento confirmado' : h.tipo === 'falta' ? 'Falta confirmada' : h.confirmacao === 'confirmada' ? 'Confirmado como avisado' : 'Horário real confirmado'} por <strong>{h.confirmado_por_desc}</strong>
              {camposPrev(h.tipo).filter((c) => h[PREV[c]] && hm(h[PREV[c]]) !== hm(h[c])).map((c) => ` · ${rotuloCampo(h.tipo, c)}: previsto ${hm(h[PREV[c]])} → real ${hm(h[c])}`).join('')}
            </div>
          )}
          {podeConfirmar(h) && (
            <div className="coluna-gap" style={{ gap: 8 }}>
              {horarioDe === h.id ? (
                <div className="cartao" style={{ background: 'var(--fundo, #f6f4ef)' }}>
                  <div className="rotulo">Horário real</div>
                  {camposPrev(h.tipo).map((c) => (
                    <label key={c} className="campo">{rotuloCampo(h.tipo, c)}
                      <input type="time" value={horas[c] ?? ''} onChange={(e) => setHoras({ ...horas, [c]: e.target.value })} required />
                    </label>
                  ))}
                  <span className="dica">{h.horario_a_informar && !h.hora_chegada ? 'Pelo quiosque ou dentro da unidade, o horário vale na hora. De fora, sua liderança confere antes de ir para o RH.' : 'Sua liderança confirma o horário antes de ir para o RH.'}</span>
                  <div className="acoes">
                    <button className="btn mini neutro" onClick={() => setHorarioDe(null)} disabled={ocupado === h.id}>Voltar</button>
                    <button className="btn mini" onClick={() => enviarConfirmacao(h, 'horario')} disabled={ocupado === h.id}>{ocupado === h.id ? etapa || 'Enviando…' : 'Confirmar horário'}</button>
                  </div>
                </div>
              ) : (
                <div className="acoes">
                  {h.tipo !== 'falta' && <button className="btn mini" disabled={ocupado === h.id} onClick={() => abrirHorario(h)}>{h.horario_a_informar && !h.hora_chegada ? 'Cheguei · informar horário' : 'Confirmar horário real'}</button>}
                  <button className="btn mini contorno" disabled={ocupado === h.id} onClick={() => enviarConfirmacao(h, 'compareceu')}>
                    {ocupado === h.id ? etapa || 'Enviando…' : confirmar === `compareceu:${h.id}` ? 'Toque de novo para confirmar' : rotuloCompareceu(h.tipo)}
                  </button>
                  {h.tipo === 'falta' && h.status === 'aprovado' && (
                    <button className="btn mini perigo" disabled={ocupado === h.id} onClick={() => enviarConfirmacao(h, 'ocorreu')}>
                      {confirmar === `ocorreu:${h.id}` ? 'Toque de novo para confirmar' : 'Não fui trabalhar · confirmar falta'}
                    </button>
                  )}
                </div>
              )}
              {empresa.pedirLocal && <span className="dica">A confirmação vale pelo quiosque da empresa ou com o celular na unidade. Sua localização é usada só neste momento, para comprovar a presença.</span>}
            </div>
          )}
          {h.status === 'recusado' && h.motivo_recusa && <div className="aviso erro"><strong>Motivo da recusa:</strong> {h.motivo_recusa}</div>}
          {(h.status === 'pendente' || (h.status === 'aprovado' && h.exige_anexo && h.anexos.length === 0)) && (
            <div className="acoes">
              <label className="btn mini contorno" style={{ cursor: 'pointer' }}>
                {ocupado === h.id ? 'Enviando…' : 'Anexar comprovante'}
                <input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => anexar(h.id, e.target.files)} disabled={ocupado === h.id} />
              </label>
              {h.status === 'pendente' && !h.ajuste_horario && (
                <button className="btn mini perigo" disabled={ocupado === h.id} onClick={() => cancelar(h.id)}>{confirmar === h.id ? 'Toque de novo para confirmar' : 'Cancelar pedido'}</button>
              )}
            </div>
          )}
        </div>
  );

  // Quiosque: só as últimas, sem filtro
  if (quiosque) {
    if (!eu.historico.length) return <div className="vazio">Você ainda não enviou justificativas.</div>;
    return (
      <div className="coluna-gap">
        {msg && <div className={`aviso ${msg.t === 'ok' ? 'ok' : 'erro'}`} role="status">{msg.m}</div>}
        {eu.historico.map(cartao)}
      </div>
    );
  }

  const doMesAtual = eu.historico.filter((h) => h.data.slice(0, 7) === atual);
  const foraDoMes = eu.historico.filter((h) => h.data.slice(0, 7) !== atual);
  const lista = mes === atual ? doMesAtual : doMes[mes] ?? [];
  const dias = [...new Set(lista.map((h) => h.data))].sort().reverse();
  const visiveis = dia ? lista.filter((h) => h.data === dia) : lista;
  const mesesOpcoes = [...new Set([atual, ...(eu.meses ?? []).map((x) => x.mes), mes])].sort().reverse();
  const totalMes = (m: string) => (m === atual ? doMesAtual.length : eu.meses?.find((x) => x.mes === m)?.total ?? 0);
  const nomeDoMes = (m: string) => {
    const t = new Date(`${m}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  const nomeDoDia = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '');
  const emAndamento = mes === atual && !dia ? foraDoMes : [];

  return (
    <div className="coluna-gap">
      <div className="filtro-historico">
        <label className="campo">Mês
          <select value={mes} onChange={(e) => { setMesEscolhido(e.target.value === atual ? null : e.target.value); setDia(''); }}>
            {mesesOpcoes.map((m) => (
              <option key={m} value={m}>{nomeDoMes(m).replace(' de ', ' ')} ({totalMes(m)})</option>
            ))}
          </select>
        </label>
        <label className="campo">Dia
          <select value={dia} onChange={(e) => setDia(e.target.value)} disabled={!dias.length}>
            <option value="">Todos os dias</option>
            {dias.map((d) => (
              <option key={d} value={d}>{nomeDoDia(d)} ({lista.filter((h) => h.data === d).length})</option>
            ))}
          </select>
        </label>
      </div>
      {(mes !== atual || dia) && (
        <button className="botao-link" style={{ alignSelf: 'flex-start' }} onClick={() => { setMesEscolhido(null); setDia(''); }}>
          Voltar para {nomeDoMes(atual).toLowerCase()}
        </button>
      )}
      {msg && <div className={`aviso ${msg.t === 'ok' ? 'ok' : 'erro'}`} role="status">{msg.m}</div>}
      {emAndamento.length > 0 && (
        <>
          <div className="rotulo-secao">Ainda em andamento de outros meses</div>
          {emAndamento.map(cartao)}
          <div className="rotulo-secao">{nomeDoMes(atual)}</div>
        </>
      )}
      {carregandoMes && !doMes[mes] ? (
        <div className="meta">Carregando…</div>
      ) : visiveis.length ? (
        visiveis.map(cartao)
      ) : (
        <div className="vazio">
          {mes === atual && !(eu.meses ?? []).length ? 'Você ainda não enviou justificativas.' : `Nenhuma justificativa em ${dia ? nomeDoDia(dia) : nomeDoMes(mes).toLowerCase()}.`}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
function MeusDados({ eu }: { eu: Eu }) {
  const [tipo, setTipo] = useState('acesso');
  const [desc, setDesc] = useState('');
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null);
  const [foto, setFoto] = useState<string | null>(null);
  const [enviandoFoto, setEnviandoFoto] = useState(false);

  useEffect(() => {
    if (!eu.colaborador.foto) return;
    apiColab<{ url: string | null }>('/api/colaborador/foto').then((r) => r.ok && setFoto(r.j.url));
  }, [eu.colaborador.foto]);

  async function trocarFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0];
    e.target.value = '';
    if (!arq) return;
    setMsg(null);
    setEnviandoFoto(true);
    try {
      const dataUrl = await fotoParaDataUrl(arq);
      const r = await apiColab<{ url: string | null }>('/api/colaborador/foto', { method: 'POST', body: { foto: dataUrl } });
      if (!r.ok) setMsg({ t: 'erro', m: r.j.erro || 'Não foi possível salvar a foto.' });
      else { setFoto(r.j.url ?? dataUrl); setMsg({ t: 'ok', m: 'Foto atualizada.' }); }
    } catch (x) {
      setMsg({ t: 'erro', m: (x as Error).message });
    }
    setEnviandoFoto(false);
  }

  async function baixar() {
    const r = await fetch('/api/colaborador/lgpd', { credentials: 'same-origin' });
    if (!r.ok) return setMsg({ t: 'erro', m: 'Não foi possível gerar o arquivo.' });
    baixarArquivo(`meus-dados-${eu.colaborador.cracha}.json`, await r.blob());
  }

  async function solicitar(e: React.FormEvent) {
    e.preventDefault();
    const r = await apiColab('/api/colaborador/lgpd', { method: 'POST', body: { tipo, descricao: desc } });
    setMsg(r.ok ? { t: 'ok', m: 'Solicitação registrada. O RH responde em até 15 dias.' } : { t: 'erro', m: r.j.erro || 'Erro.' });
    if (r.ok) setDesc('');
  }

  return (
    <div className="coluna-gap">
      <div className="cartao">
        <div className="linha-foto">
          {foto ? <img className="avatar grande" src={foto} alt="Sua foto de perfil" /> : <div className="avatar grande" aria-hidden>{eu.colaborador.nome.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()}</div>}
          <label className="btn pequeno contorno" style={{ cursor: 'pointer' }}>
            {enviandoFoto ? 'Enviando…' : foto ? 'Trocar foto' : 'Adicionar foto'}
            <input type="file" accept="image/*" onChange={trocarFoto} disabled={enviandoFoto} style={{ display: 'none' }} />
          </label>
        </div>
        <div className="linha"><div className="k">Nome</div><div className="v">{eu.colaborador.nome}</div></div>
        <div className="linha"><div className="k">Crachá</div><div className="v">{eu.colaborador.cracha}</div></div>
        <div className="linha"><div className="k">Setor / turno</div><div className="v">{eu.colaborador.setor}{eu.colaborador.area ? ` › ${eu.colaborador.area}` : ''} · {eu.colaborador.turno}</div></div>
      </div>
      <button className="btn contorno" onClick={baixar}>Baixar todos os meus dados</button>
      <form className="cartao" onSubmit={solicitar}>
        <div className="rotulo">Solicitação sobre meus dados (LGPD)</div>
        <label className="campo">Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="acesso">Acesso / cópia</option>
            <option value="correcao">Correção de dado errado</option>
            <option value="exclusao">Exclusão</option>
            <option value="outro">Outro</option>
          </select>
        </label>
        <label className="campo">Descreva
          <textarea rows={3} maxLength={2000} value={desc} onChange={(e) => setDesc(e.target.value)} required />
        </label>
        <button className="btn pequeno">Enviar solicitação</button>
      </form>
      {msg && <div className={`aviso ${msg.t === 'ok' ? 'ok' : 'erro'}`} role="status">{msg.m}</div>}
      <p className="meta" style={{ margin: 0 }}>
        Veja a <a href="/privacidade">política de privacidade</a>. Algumas informações precisam ser guardadas por obrigação legal trabalhista mesmo após um pedido de exclusão.
      </p>
    </div>
  );
}
