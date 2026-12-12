'use client';

import { useEffect, useRef, useState } from 'react';
import {
  GRUPOS, opcaoInfo, camposDe, type GrupoId, type Campo, type TipoId, rotuloCampo, linhasJustificativa,
} from '@/lib/tipos';
import { hojeISO } from '../cliente';
import { coerenciaTurno, horariosDoTurno, type Incoerencia, type Sugestao, type TurnoRef } from '@/lib/coerencia';
import { baixarComprovante } from './comprovante';
import { protocolo } from '@/lib/protocolo';

/** Só o que o formulário precisa da pessoa (vale para colaborador e para gestor com crachá) */
export type DadosFormulario = {
  colaborador: {
    nome: string; cracha: string; setor: string; turno: string;
    turno_inicio?: string | null; turno_fim?: string | null; intervalo_inicio?: string | null; intervalo_min?: number | null;
  };
  motivos: { nome: string; exige_anexo: boolean }[];
  prazoRetroativoHoras: number;
};

export type RespostaEnvio = { ok: boolean; status?: number; j: Record<string, unknown> & { erro?: string } };
export type EnviarJustificativa = (body: Record<string, unknown>) => Promise<RespostaEnvio>;
export type SubirAnexo = (justificativaId: string, arquivo: File) => Promise<void>;

function Check() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * Formulário de nova justificativa, compartilhado pelo app do colaborador e pelo painel da gestão.
 * `enviar` e `subirAnexo` abstraem a autenticação (token de colaborador x sessão do gestor).
 */
export function Formulario({ eu, quiosque, aoEnviar, aoFinalizar, enviar, subirAnexo, empresaNome }: {
  eu: DadosFormulario;
  quiosque: boolean;
  aoEnviar: () => void;
  aoFinalizar?: () => void;
  enviar: EnviarJustificativa;
  subirAnexo: SubirAnexo;
  empresaNome?: string;
}) {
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
  const [feito, setFeito] = useState<{ id: string; modalidade: string; niveis: number; anexoErro?: string; exige: boolean; enviados: number } | null>(null);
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
  const semHoraAgora = (tipo === 'chegada_atrasada' && aInformar) || (esquecimento && naoLembra);
  const incoerencia: Incoerencia | null =
    !tipo || semHoraAgora || campos.some((c) => !horas[c]) ? null : coerenciaTurno(tipo, horas, turno, situacao) ?? avisoServidor;
  const achaMotivo = (re: RegExp) => eu.motivos.find((m) => re.test(m.nome))?.nome ?? '';
  const motivoHoraExtra = achaMotivo(/hora extra|convoca/i);
  const motivoEsqueci = achaMotivo(/esqueci/i);

  useEffect(() => {
    setConfirmaFora(false);
    setAvisoServidor(null);
  }, [situacao, horas.hora_chegada, horas.hora_saida, horas.hora_retorno, horas.hora_fim, aInformar, naoLembra]);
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
  function sugestaoCampo(c: Campo) {
    if (!tipo) return null;
    const pode = esquecimento || (tipo === 'intervalo' && c === 'hora_saida' && situacao !== 'saiu_antes');
    return pode ? doTurno[c] ?? null : null;
  }

  const mot = eu.motivos.find((m) => m.nome === categoria);
  const ehOutro = /^outro/i.test(categoria);

  async function enviarForm(e: React.FormEvent) {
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
    const r = await enviar({
      tipo, situacao, data, categoria, motivo,
      ...(tipo === 'chegada_atrasada' && aInformar ? { hora_a_informar: true } : esquecimento && naoLembra ? { horario_nao_lembra: true } : soCampos),
      ...(confirmaFora ? { confirmar_fora_turno: true } : {}),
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
    const feitoJ = r.j as { id: string; modalidade: string; exige_anexo: boolean; niveis: number };
    let anexoErro: string | undefined;
    let enviados = 0;
    for (const f of arquivos) {
      try {
        await subirAnexo(feitoJ.id, f);
        enviados++;
      } catch (x) {
        anexoErro = (x as Error).message;
      }
    }
    setEnviando(false);
    setFeito({ id: feitoJ.id, modalidade: feitoJ.modalidade, niveis: feitoJ.niveis, anexoErro, exige: feitoJ.exige_anexo, enviados });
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

  function baixarEstaJust() {
    if (!feito || !tipo || !empresaNome) return;
    const horasC = esquecimento && naoLembra ? { ...horas, ...Object.fromEntries(campos.map((c) => [c, doTurno[c] ?? ''])) } : horas;
    const linhas = linhasJustificativa({ ...horasC, tipo, situacao, horario_estimado: esquecimento && naoLembra, data, categoria, motivo, nome: eu.colaborador.nome, cracha: eu.colaborador.cracha, turno: eu.colaborador.turno, setor: eu.colaborador.setor }) as [string, string][];
    baixarComprovante({ empresaNome, protocolo: protocolo(feito.id), statusLabel: 'Aguardando aprovação', registradoEm: new Date().toISOString(), linhas });
  }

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
        <div className="aviso info">A liderança foi avisada. O resultado aparece aqui{quiosque ? '' : ' e por e-mail, se cadastrado'}.</div>
        {empresaNome && <button type="button" className="btn contorno" onClick={baixarEstaJust}>Baixar comprovante (PDF)</button>}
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
    <form onSubmit={enviarForm} className="coluna-gap">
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
          <span>Não lembro o horário <span className="dica" style={{ display: 'block' }}>Vai o horário do seu turno e a liderança confere (e corrige, se precisar) antes de ir para o RH.</span></span>
        </label>
      )}
      {tipo === 'chegada_atrasada' && (
        <label className="check" style={{ minHeight: 0 }}>
          <input type="checkbox" checked={aInformar} onChange={(e) => setAInformar(e.target.checked)} />
          <span>Ainda não sei que horas vou chegar <span className="dica" style={{ display: 'block' }}>A liderança já aprova o motivo. Quando chegar, você informa o horário (vale sozinho se for pelo quiosque ou dentro da unidade) e só então vai para o RH.</span></span>
        </label>
      )}

      {incoerencia && (
        <div ref={avisoRef} className={`aviso ${confirmaFora ? 'info' : 'alerta'} coerencia`} role="status">
          <strong>{tituloAviso}</strong> {incoerencia.mensagem}
          {confirmaFora ? (
            <div className="meta" style={{ marginTop: 6 }}>
              Ok, vai assim.{incoerencia.foraDoTurno ? ' A liderança vai ver que o horário está fora do turno.' : ''}{' '}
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
