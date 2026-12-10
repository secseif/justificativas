'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { TIPOS, TIPOS_HORA_EXTRA, nomeOcorrencia, fmtData, fmtMinutos, horarioTexto, CARGOS, STATUS_LABEL, DIAS, diaSemana } from '@/lib/tipos';
import { contarPorTipo, porMotivo, porColaborador, gerarCsv, minutosPerdidos, nomeArquivo, type LinhaRel } from '@/lib/relatorio';
import { api, baixarArquivo } from '@/components/cliente';

type Extrato = {
  titulo: string;
  empresa: { nome: string; logo_url: string | null; cor_primaria: string; custo_hora: number };
  colaborador: { nome: string; cracha: string; turno: string; setor: string } | null;
  periodo: { de: string; ate: string };
  status: string;
  geradoPor: string;
  linhas: LinhaRel[];
};

const CONSIDERA: Record<string, string> = { validas: 'Aprovadas e aguardando aprovação', aprovado: 'Somente aprovadas', todas: 'Todas, inclusive recusadas' };

export default function Pagina() {
  return (
    <Suspense fallback={null}>
      <Conteudo />
    </Suspense>
  );
}

function Conteudo() {
  const params = useSearchParams();
  const [d, setD] = useState<Extrato | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    api<Extrato>(`/api/extrato?${params.toString()}`).then((r) => {
      if (!r.ok) setErro(r.j.erro || 'Não foi possível gerar o extrato.');
      else {
        setD(r.j);
        document.documentElement.style.setProperty('--marca', r.j.empresa.cor_primaria);
      }
    });
  }, [params]);

  const tipos = useMemo(() => (d ? contarPorTipo(d.linhas) : {}), [d]);
  const motivos = useMemo(() => (d ? porMotivo(d.linhas) : []), [d]);
  const pessoas = useMemo(() => (d ? porColaborador(d.linhas) : []), [d]);

  if (erro) return <main className="conteudo"><div className="aviso erro">{erro}</div><a href="/painel">Voltar ao painel</a></main>;
  if (!d) return <main className="conteudo"><div className="meta">Gerando extrato…</div></main>;

  const individual = !!d.colaborador;
  const minutos = minutosPerdidos(d.linhas);
  const custo = d.empresa.custo_hora > 0 ? (minutos / 60) * d.empresa.custo_hora : null;
  const base = nomeArquivo(`extrato ${d.titulo} ${d.periodo.de} a ${d.periodo.ate}`);
  const agora = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const multiSetor = new Set(d.linhas.map((l) => l.setor_id)).size > 1;

  return (
    <main className="extrato">
      <div className="acoes nao-imprimir">
        <button className="btn pequeno" onClick={() => baixarArquivo(`${base}.csv`, gerarCsv(d.linhas))}>Baixar Excel (CSV)</button>
        <button className="btn pequeno contorno" onClick={() => window.print()}>Imprimir / Salvar PDF</button>
      </div>

      <header className="extrato-cab">
        <div>
          <div className="meta">Extrato de justificativas · {d.empresa.nome}</div>
          <h1>{d.titulo}</h1>
          <div className="extrato-info">
            {d.colaborador && <span><strong>Setor:</strong> {d.colaborador.setor}</span>}
            {d.colaborador && <span><strong>Turno:</strong> {d.colaborador.turno}</span>}
            <span><strong>Período:</strong> {fmtData(d.periodo.de)} a {fmtData(d.periodo.ate)}</span>
            <span><strong>Considera:</strong> {CONSIDERA[d.status] ?? d.status}</span>
            <span><strong>Gerado por:</strong> {d.geradoPor} em {agora}</span>
          </div>
        </div>
        {d.empresa.logo_url && <img src={d.empresa.logo_url} alt={d.empresa.nome} />}
      </header>

      <section>
        <h2>Resumo</h2>
        <table className="tabela compacta">
          <thead>
            <tr>
              <th className="num">Total</th>
              {!individual && <th className="num">Colaboradores</th>}
              {TIPOS.map((t) => <th key={t.id} className="num">{t.curto}</th>)}
              <th className="num">Fora da jornada</th>
              {custo !== null && <th className="num">Custo estimado</th>}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="num total">{d.linhas.length}</td>
              {!individual && <td className="num">{pessoas.length}</td>}
              {TIPOS.map((t) => <td key={t.id} className="num">{tipos[t.id]}</td>)}
              <td className="num">{fmtMinutos(minutos)}</td>
              {custo !== null && <td className="num">{custo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>}
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h2>Motivos</h2>
        <table className="tabela compacta">
          <thead><tr><th>Motivo</th><th className="num">Qtd.</th><th className="num">%</th></tr></thead>
          <tbody>
            {motivos.map((m) => (
              <tr key={m.nome}><td>{m.nome}</td><td className="num">{m.n}</td><td className="num">{Math.round((m.n / Math.max(1, d.linhas.length)) * 100)}%</td></tr>
            ))}
            {motivos.length === 0 && <tr><td colSpan={3}>Nenhuma ocorrência no período.</td></tr>}
          </tbody>
        </table>
      </section>

      {!individual && (
        <section>
          <h2>Por colaborador</h2>
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Colaborador</th><th>Crachá</th><th>Turno</th>
                {TIPOS.map((t) => <th key={t.id} className="num">{t.curto}</th>)}
                <th className="num">Total</th><th className="num">Fora</th>
              </tr>
            </thead>
            <tbody>
              {pessoas.map((p) => (
                <tr key={p.id}>
                  <td>{p.nome}</td><td>{p.cracha}</td><td>{p.turno}</td>
                  {TIPOS.map((t) => <td key={t.id} className="num">{p.c[t.id] || ''}</td>)}
                  <td className="num total">{p.total}</td><td className="num">{fmtMinutos(p.minutos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <h2>Detalhamento</h2>
        <table className="tabela compacta">
          <thead>
            <tr>
              <th>Data</th>
              {!individual && <th>Colaborador</th>}
              {multiSetor && <th>Setor</th>}
              {!individual && <th>Turno</th>}
              <th>Ocorrência</th><th>Horário</th><th>Fora</th><th>Motivo</th><th>Comprov.</th><th>Status</th><th>Decidido por</th>
            </tr>
          </thead>
          <tbody>
            {d.linhas.map((l) => (
              <tr key={l.id}>
                <td className="nw">{fmtData(l.data)} <span className="meta">{DIAS[diaSemana(l.data)]}</span></td>
                {!individual && <td>{l.colaborador_nome} <span className="meta">{l.colaborador_cracha}</span></td>}
                {multiSetor && <td>{l.setores?.nome}</td>}
                {!individual && <td>{l.turno_nome}</td>}
                <td>{nomeOcorrencia(l.tipo, l.situacao)}{l.modalidade === 'antecipada' ? ' (antecipada)' : ''}</td>
                <td>{horarioTexto(l)}</td>
                <td className="nw">{TIPOS_HORA_EXTRA.includes(l.tipo) ? (l.minutos ? `+${fmtMinutos(l.minutos)} extra` : '—') : fmtMinutos(l.minutos)}</td>
                <td>{l.categoria}{l.motivo ? ` — ${l.motivo}` : ''}</td>
                <td>{l.anexos?.length ? 'Sim' : ''}</td>
                <td>{STATUS_LABEL[l.status]}{l.motivo_recusa ? `: ${l.motivo_recusa}` : ''}</td>
                <td>{l.decisor ? `${l.decisor.nome} (${CARGOS[l.decisor.cargo] ?? ''})` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="extrato-rodape">
        Documento com dados pessoais protegidos pela LGPD (Lei 13.709/2018). Uso restrito à gestão de jornada. A geração deste extrato foi registrada na auditoria do sistema.
      </div>
    </main>
  );
}
