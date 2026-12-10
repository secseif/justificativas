'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { TIPOS, fmtData, fmtMinutos } from '@/lib/tipos';
import type { Contexto } from './tipos';

type Alerta = { colaborador_id: string; nome: string; cracha: string; setor: string; area: string | null; turno: string; qtd: number; minutos: number; ultima: string; tipos: Record<string, number> };

/** Quem passou do limite de recorrência da empresa */
export default function Alertas({ ctx, verNoRelatorio }: { ctx: Contexto; verNoRelatorio: (c: { id: string; nome: string }) => void }) {
  const sb = supabaseBrowser();
  const [lista, setLista] = useState<Alerta[] | null>(null);

  useEffect(() => {
    sb.rpc('alertas_recorrencia').then(({ data }) => setLista((data ?? []) as Alerta[]));
  }, [sb]);

  return (
    <>
      <div className="aviso info">
        Aparecem aqui colaboradores com <strong>{ctx.empresa.recorrencia_qtd} ou mais ocorrências nos últimos {ctx.empresa.recorrencia_dias} dias</strong>.
        A ideia é uma conversa de acompanhamento cedo, não uma punição. O limite é ajustável em Administração → Configurações.
      </div>
      {lista === null && <div className="meta">Carregando…</div>}
      {lista?.length === 0 && <div className="vazio">Ninguém acima do limite agora.</div>}
      {lista && lista.length > 0 && (
        <section className="painel-sec">
          <div className="rolagem">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Colaborador</th><th>Setor</th><th>Turno</th><th className="num">Ocorrências</th>
                  {TIPOS.map((t) => <th key={t.id} className="num">{t.curto}</th>)}
                  <th className="num">Fora</th><th>Última</th><th></th>
                </tr>
              </thead>
              <tbody>
                {lista.map((a) => (
                  <tr key={a.colaborador_id}>
                    <td className="nw"><strong>{a.nome}</strong> <span className="meta">{a.cracha}</span></td>
                    <td className="nw">{a.setor}{a.area ? ` › ${a.area}` : ''}</td>
                    <td className="nw">{a.turno}</td>
                    <td className="num total">{a.qtd}</td>
                    {TIPOS.map((t) => <td key={t.id} className="num">{a.tipos[t.id] || ''}</td>)}
                    <td className="num nw">{fmtMinutos(a.minutos)}</td>
                    <td className="nw">{fmtData(a.ultima)}</td>
                    <td><button className="botao-link" onClick={() => verNoRelatorio({ id: a.colaborador_id, nome: a.nome })}>Ver detalhes</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
