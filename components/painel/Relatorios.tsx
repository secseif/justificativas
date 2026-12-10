'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { TIPOS, CARGOS_EXTRATO, fmtData, fmtMinutos } from '@/lib/tipos';
import { hojeISO, inicioDoMesISO } from '../cliente';
import { Barras, Colunas, corCalor } from '../Graficos';
import type { Contexto, Opcao } from './tipos';

type Agregado = {
  total: number;
  colaboradores: number;
  minutos: number;
  por_tipo: Record<string, number>;
  por_turno: { id: string; nome: string; total: number; c: Record<string, number> }[];
  por_setor: { id: string; nome: string; total: number; minutos: number }[];
  por_area?: { id: string; nome: string; total: number }[];
  por_motivo: { nome: string; n: number }[];
  por_hora: Record<string, number>;
  por_dia: Record<string, number>;
  ranking: { id: string; nome: string; cracha: string; turno: string; total: number; minutos: number; ultima: string; c: Record<string, number> }[];
};

const DIAS_ISO = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export default function Relatorios({
  ctx,
  setores,
  turnos,
  colabInicial,
}: {
  ctx: Contexto;
  setores: Opcao[];
  turnos: Opcao[];
  colabInicial?: { id: string; nome: string } | null;
}) {
  const sb = supabaseBrowser();
  const [de, setDe] = useState(inicioDoMesISO());
  const [ate, setAte] = useState(hojeISO());
  const [status, setStatus] = useState('validas');
  const [setor, setSetor] = useState('');
  const [turno, setTurno] = useState('');
  const [area, setArea] = useState('');
  const [areas, setAreas] = useState<Opcao[]>([]);
  const [tipo, setTipo] = useState('');
  const [colab, setColab] = useState<{ id: string; nome: string } | null>(colabInicial ?? null);
  const [d, setD] = useState<Agregado | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [verTodos, setVerTodos] = useState(false);

  const podeExtrato = CARGOS_EXTRATO.includes(ctx.gestor.cargo);
  const amplo = ctx.atuacao.some((a) => a.amplo);

  useEffect(() => setColab(colabInicial ?? null), [colabInicial]);
  // Com um setor só, ele já vem escolhido (libera o extrato do setor/turno)
  useEffect(() => {
    if (setores.length === 1) setSetor(setores[0].id);
  }, [setores]);

  // Áreas do setor escolhido (ex.: Biodiesel › Produção, Laboratório, Carregamento)
  useEffect(() => {
    setArea('');
    if (!setor) return setAreas([]);
    sb.from('areas').select('id, nome').eq('setor_id', setor).eq('ativo', true).order('nome').then(({ data }) => setAreas((data ?? []) as Opcao[]));
  }, [sb, setor]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    const { data, error } = await sb.rpc('rel_agregado', {
      p_de: de,
      p_ate: ate,
      p_setor: setor || null,
      p_turno: turno || null,
      p_tipo: tipo || null,
      p_colab: colab?.id ?? null,
      p_status: status,
      p_area: area || null,
    });
    setCarregando(false);
    if (error) return setErro('Não foi possível carregar o relatório.');
    setD(data as Agregado);
  }, [sb, de, ate, setor, area, turno, tipo, colab, status]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const horas = useMemo(() => Array.from({ length: 24 }, (_, h) => d?.por_hora?.[h] ?? 0), [d]);
  const dias = useMemo(() => DIAS_ISO.map((nome, i) => ({ nome, n: d?.por_dia?.[i + 1] ?? 0 })), [d]);
  const pico = horas.reduce((b, n, h) => (n > horas[b] ? h : b), 0);
  const maxCruz = Math.max(1, ...(d?.por_turno ?? []).flatMap((r) => TIPOS.map((t) => r.c[t.id] ?? 0)));
  const custo = ctx.empresa.custo_hora > 0 && d ? (d.minutos / 60) * ctx.empresa.custo_hora : null;

  function extrato(escopo: 'empresa' | 'setor' | 'turno' | 'colaborador', extra: Record<string, string> = {}) {
    const p = new URLSearchParams({ escopo, de, ate, status, ...extra });
    window.open(`/extrato?${p.toString()}`, '_blank');
  }

  const ranking = d?.ranking ?? [];
  const setorNome = setores.find((s) => s.id === setor)?.nome;
  const turnoNome = turnos.find((t) => t.id === turno)?.nome;

  return (
    <>
      <div className="filtros">
        <label className="campo compacto">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="campo compacto">Até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <label className="campo compacto">Considerar
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="validas">Aprovadas + aguardando</option>
            <option value="aprovado">Só aprovadas</option>
            <option value="todas">Todas (inclui recusadas)</option>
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
        {areas.length > 0 && (
          <label className="campo compacto">Área
            <select value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">Todas</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </select>
          </label>
        )}
        <label className="campo compacto">Turno
          <select value={turno} onChange={(e) => setTurno(e.target.value)}>
            <option value="">Todos</option>
            {turnos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select>
        </label>
        <label className="campo compacto">Ocorrência
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todas</option>
            {TIPOS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
      </div>

      {colab && (
        <div className="chip-filtro">
          Colaborador: <strong>{colab.nome}</strong>
          <button className="botao-link" onClick={() => setColab(null)}>Remover filtro</button>
        </div>
      )}
      {erro && <div className="aviso erro">{erro}</div>}
      {carregando && <div className="meta" aria-live="polite">Carregando…</div>}

      {d && (
        <>
          <div className="kpis">
            <div className="kpi destaque"><div className="kpi-n">{d.total}</div><div className="kpi-l">Ocorrências</div></div>
            <div className="kpi"><div className="kpi-n">{d.colaboradores}</div><div className="kpi-l">Colaboradores</div></div>
            <div className="kpi"><div className="kpi-n">{fmtMinutos(d.minutos)}</div><div className="kpi-l">Fora da jornada</div></div>
            {custo !== null && (
              <div className="kpi"><div className="kpi-n">{custo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })}</div><div className="kpi-l">Custo estimado</div></div>
            )}
            {TIPOS.map((t) => (
              <div className="kpi" key={t.id}><div className="kpi-n">{d.por_tipo[t.id] ?? 0}</div><div className="kpi-l">{t.curto}</div></div>
            ))}
          </div>

          {podeExtrato && (
            <section className="painel-sec">
              <h2>Baixar extrato</h2>
              <div className="acoes">
                {amplo && <button className="btn pequeno contorno" onClick={() => extrato('empresa')}>Empresa inteira</button>}
                <button className="btn pequeno" disabled={!setor} onClick={() => extrato('setor', { setor })}>
                  {setorNome ? `Setor ${setorNome}` : 'Setor (escolha acima)'}
                </button>
                <button className="btn pequeno contorno" disabled={!setor || !turno} onClick={() => extrato('turno', { setor, turno })}>
                  {setorNome && turnoNome ? `${setorNome} · ${turnoNome}` : 'Turno (escolha setor e turno)'}
                </button>
                {colab && <button className="btn pequeno contorno" onClick={() => extrato('colaborador', { colaborador: colab.id })}>Extrato de {colab.nome}</button>}
              </div>
              <p className="meta">Usa o período e o filtro “Considerar”. Abre em outra aba para baixar em Excel ou salvar em PDF. Cada extrato fica registrado na auditoria.</p>
            </section>
          )}

          <div className="grade-rel">
            <section className="painel-sec">
              <h2>Ocorrências por turno</h2>
              {d.por_turno.length > 0 && (
                <p className="leitura">
                  <strong>{d.por_turno[0].nome}</strong> concentra {Math.round((d.por_turno[0].total / Math.max(1, d.total)) * 100)}% das ocorrências ({d.por_turno[0].total} de {d.total}).
                </p>
              )}
              <div className="rolagem">
                <table className="tabela calor">
                  <thead><tr><th>Turno</th>{TIPOS.map((t) => <th key={t.id}>{t.curto}</th>)}<th>Total</th></tr></thead>
                  <tbody>
                    {d.por_turno.map((r) => (
                      <tr key={r.id}>
                        <th scope="row">{r.nome}</th>
                        {TIPOS.map((t) => {
                          const v = r.c[t.id] ?? 0;
                          return <td key={t.id} title={`${r.nome} · ${t.label}: ${v}`} style={corCalor(v, maxCruz)}>{v || '·'}</td>;
                        })}
                        <td className="total">{r.total}</td>
                      </tr>
                    ))}
                    {d.por_turno.length === 0 && <tr><td colSpan={TIPOS.length + 2} className="vazio">Sem dados no período.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="painel-sec">
              <h2>Motivos mais apresentados</h2>
              <Barras itens={d.por_motivo} total={d.total} />
            </section>

            {d.por_setor.length > 1 && (
              <section className="painel-sec largo">
                <h2>Por setor</h2>
                <div className="rolagem">
                  <table className="tabela">
                    <thead><tr><th>Setor</th><th className="num">Ocorrências</th><th className="num">% do total</th><th className="num">Fora da jornada</th></tr></thead>
                    <tbody>
                      {d.por_setor.map((s) => (
                        <tr key={s.id} className="clicavel" onClick={() => setSetor(s.id)}>
                          <td>{s.nome}</td>
                          <td className="num">{s.total}</td>
                          <td className="num">{Math.round((s.total / Math.max(1, d.total)) * 100)}%</td>
                          <td className="num">{fmtMinutos(s.minutos)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {(d.por_area?.length ?? 0) > 1 && !area && (
              <section className="painel-sec">
                <h2>Por área</h2>
                <div className="rolagem">
                  <table className="tabela">
                    <thead><tr><th>Área</th><th className="num">Ocorrências</th><th className="num">% do total</th></tr></thead>
                    <tbody>
                      {d.por_area!.map((a) => (
                        <tr key={a.id} className={areas.some((x) => x.id === a.id) ? 'clicavel' : undefined} onClick={() => areas.some((x) => x.id === a.id) && setArea(a.id)}>
                          <td>{a.nome}</td>
                          <td className="num">{a.total}</td>
                          <td className="num">{Math.round((a.total / Math.max(1, d.total)) * 100)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section className="painel-sec largo">
              <h2>Horários em que mais ocorrem</h2>
              <p className="leitura">
                {horas[pico] > 0
                  ? <>Pico às <strong>{String(pico).padStart(2, '0')}h</strong> ({horas[pico]} ocorrências). Usa a hora de saída (saídas e intervalos) e de chegada (atrasos e adiantadas); faltas não entram.</>
                  : 'Sem horários registrados no período.'}
              </p>
              <Colunas valores={horas} rotulos={horas.map((_, i) => `${String(i).padStart(2, '0')}h`)} marcarCada={2} />
            </section>

            <section className="painel-sec">
              <h2>Por dia da semana</h2>
              <Barras itens={dias} total={d.total} manterZeros />
            </section>

            <section className="painel-sec">
              <h2>Resumo</h2>
              <p className="leitura">
                {d.total === 0
                  ? 'Nenhuma ocorrência no período com os filtros escolhidos.'
                  : <>Em {fmtData(de)} a {fmtData(ate)}, {d.colaboradores} colaborador(es) somaram {d.total} ocorrência(s) e {fmtMinutos(d.minutos)} fora da jornada. O motivo mais comum foi <strong>{d.por_motivo[0]?.nome}</strong>.</>}
              </p>
            </section>

            <section className="painel-sec largo">
              <h2>Quem mais teve ocorrências</h2>
              <p className="meta">Clique no nome para ver só aquela pessoa em todos os gráficos.</p>
              <div className="rolagem">
                <table className="tabela">
                  <thead>
                    <tr>
                      <th>#</th><th>Colaborador</th><th>Crachá</th><th>Turno</th>
                      {TIPOS.map((t) => <th key={t.id} className="num">{t.curto}</th>)}
                      <th className="num">Total</th><th className="num">Fora</th><th>Última</th>
                      {podeExtrato && <th></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {(verTodos ? ranking : ranking.slice(0, 15)).map((r, i) => (
                      <tr key={r.id}>
                        <td className="meta">{i + 1}</td>
                        <td className="nw"><button className="botao-link forte" onClick={() => setColab({ id: r.id, nome: r.nome })}>{r.nome}</button></td>
                        <td>{r.cracha}</td>
                        <td className="nw">{r.turno}</td>
                        {TIPOS.map((t) => <td key={t.id} className="num">{r.c[t.id] || ''}</td>)}
                        <td className="num total">{r.total}</td>
                        <td className="num nw">{fmtMinutos(r.minutos)}</td>
                        <td className="nw">{fmtData(r.ultima)}</td>
                        {podeExtrato && <td><button className="botao-link" onClick={() => extrato('colaborador', { colaborador: r.id })}>Extrato</button></td>}
                      </tr>
                    ))}
                    {ranking.length === 0 && <tr><td colSpan={TIPOS.length + 8} className="vazio">Sem dados no período.</td></tr>}
                  </tbody>
                </table>
              </div>
              {ranking.length > 15 && (
                <button className="btn contorno pequeno" onClick={() => setVerTodos(!verTodos)}>
                  {verTodos ? 'Mostrar só os 15 primeiros' : `Ver todos (${ranking.length})`}
                </button>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
