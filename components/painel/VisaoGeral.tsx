'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { fmtMinutos } from '@/lib/tipos';
import { Colunas } from '../Graficos';
import type { Contexto } from './tipos';

type Mes = { mes: string; setor_id: string; setor: string; total: number; minutos: number; colaboradores: number };
type Head = { setor_id: string; setor: string; ativos: number };

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotMes = (iso: string) => `${MESES[Number(iso.slice(5, 7)) - 1]}/${iso.slice(2, 4)}`;

/** Visão executiva: evolução mensal, comparação entre setores, horas e custo */
export default function VisaoGeral({ ctx }: { ctx: Contexto }) {
  const sb = supabaseBrowser();
  const [meses, setMeses] = useState<Mes[]>([]);
  const [head, setHead] = useState<Head[]>([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    Promise.all([sb.rpc('rel_mensal', { p_meses: 12 }), sb.rpc('headcount')]).then(([m, h]) => {
      setMeses((m.data ?? []) as Mes[]);
      setHead((h.data ?? []) as Head[]);
      setCarregando(false);
    });
  }, [sb]);

  const lista12 = useMemo(() => {
    const out: string[] = [];
    const d = new Date();
    d.setDate(1);
    for (let i = 11; i >= 0; i--) {
      const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
      out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-01`);
    }
    return out;
  }, []);

  const porMes = lista12.map((m) => meses.filter((x) => x.mes === m).reduce((a, x) => a + x.total, 0));
  const horasMes = lista12.map((m) => Math.round(meses.filter((x) => x.mes === m).reduce((a, x) => a + x.minutos, 0) / 60));

  const setores = useMemo(() => {
    const nomes = new Map<string, string>();
    head.forEach((h) => nomes.set(h.setor_id, h.setor));
    meses.forEach((m) => nomes.set(m.setor_id, m.setor));
    const u3 = lista12.slice(-3);
    const a3 = lista12.slice(-6, -3);
    return [...nomes.entries()]
      .map(([id, nome]) => {
        const ms = meses.filter((m) => m.setor_id === id);
        const total = ms.reduce((a, m) => a + m.total, 0);
        const minutos = ms.reduce((a, m) => a + m.minutos, 0);
        const ativos = head.find((h) => h.setor_id === id)?.ativos ?? 0;
        const r = ms.filter((m) => u3.includes(m.mes)).reduce((a, m) => a + m.total, 0);
        const ant = ms.filter((m) => a3.includes(m.mes)).reduce((a, m) => a + m.total, 0);
        const taxa = ativos ? (total / 12 / ativos) * 100 : null;
        const tend = ant ? Math.round(((r - ant) / ant) * 100) : null;
        return { id, nome, total, minutos, ativos, taxa, tend };
      })
      .sort((a, b) => (b.taxa ?? -1) - (a.taxa ?? -1));
  }, [meses, head, lista12]);

  const totalAtivos = head.reduce((a, h) => a + h.ativos, 0);
  const total12 = porMes.reduce((a, b) => a + b, 0);
  const min12 = meses.reduce((a, m) => a + m.minutos, 0);
  const custo = ctx.empresa.custo_hora > 0 ? (min12 / 60) * ctx.empresa.custo_hora : null;
  const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

  if (carregando) return <div className="meta">Carregando…</div>;

  return (
    <>
      <div className="kpis">
        <div className="kpi destaque"><div className="kpi-n">{total12}</div><div className="kpi-l">Ocorrências em 12 meses</div></div>
        <div className="kpi"><div className="kpi-n">{totalAtivos}</div><div className="kpi-l">Colaboradores ativos</div></div>
        <div className="kpi"><div className="kpi-n">{totalAtivos ? ((total12 / 12 / totalAtivos) * 100).toFixed(1) : '—'}</div><div className="kpi-l">Por 100 colaboradores / mês</div></div>
        <div className="kpi"><div className="kpi-n">{fmtMinutos(min12)}</div><div className="kpi-l">Fora da jornada (12 meses)</div></div>
        {custo !== null && <div className="kpi"><div className="kpi-n">{brl(custo)}</div><div className="kpi-l">Custo estimado (12 meses)</div></div>}
      </div>
      {ctx.empresa.custo_hora <= 0 && (
        <div className="aviso info">Para ver o custo estimado das horas perdidas, informe o custo médio da hora em Administração → Configurações.</div>
      )}

      <div className="grade-rel">
        <section className="painel-sec largo">
          <h2>Ocorrências por mês</h2>
          <Colunas valores={porMes} rotulos={lista12.map(rotMes)} larguraMin={40} />
        </section>
        <section className="painel-sec largo">
          <h2>Horas fora da jornada por mês</h2>
          <Colunas valores={horasMes} rotulos={lista12.map(rotMes)} larguraMin={40} unidade="hora(s)" />
        </section>

        <section className="painel-sec largo">
          <h2>Comparação entre setores</h2>
          <p className="meta">Ordenado pela taxa de ocorrências por 100 colaboradores por mês — compara setores de tamanhos diferentes de forma justa. Tendência: últimos 3 meses contra os 3 anteriores.</p>
          <div className="rolagem">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Setor</th><th className="num">Ativos</th><th className="num">Ocorrências (12m)</th>
                  <th className="num">Por 100 / mês</th><th className="num">Fora da jornada</th>
                  {custo !== null && <th className="num">Custo estimado</th>}
                  <th className="num">Tendência</th>
                </tr>
              </thead>
              <tbody>
                {setores.map((s) => (
                  <tr key={s.id}>
                    <td>{s.nome}</td>
                    <td className="num">{s.ativos}</td>
                    <td className="num">{s.total}</td>
                    <td className="num total">{s.taxa !== null ? s.taxa.toFixed(1) : '—'}</td>
                    <td className="num nw">{fmtMinutos(s.minutos)}</td>
                    {custo !== null && <td className="num nw">{brl((s.minutos / 60) * ctx.empresa.custo_hora)}</td>}
                    <td className={`num nw ${s.tend !== null && s.tend > 0 ? 'tendencia-sobe' : s.tend !== null && s.tend < 0 ? 'tendencia-desce' : ''}`}>
                      {s.tend === null ? '—' : `${s.tend > 0 ? '▲ +' : s.tend < 0 ? '▼ ' : ''}${s.tend}%`}
                    </td>
                  </tr>
                ))}
                {setores.length === 0 && <tr><td colSpan={7} className="vazio">Sem dados.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
