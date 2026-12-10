'use client';

import { Fragment, useState } from 'react';
import { api } from '@/components/cliente';

type Verif = { id: string; nome: string; nivel: 'ok' | 'atencao' | 'erro'; detalhe: string };
export type Saude = { status: 'ok' | 'atencao' | 'erro'; verificado_em: string; verificacoes: Verif[] };
export type Erro = { id: number; origem: string; mensagem: string; detalhe: string | null; rota: string | null; contagem: number; primeiro_em: string; ultimo_em: string; resolvido: boolean; empresas: { nome: string } | null };
export type Rotina = { rotina: string; ultima_inicio: string | null; ultima_fim: string | null; ultima_ok: boolean | null; ultima_msg: string | null; duracao_ms: number | null; falhas_seguidas: number };
export type Chamado = { id: string; protocolo: string; empresa_nome: string | null; origem: string; nome: string | null; contato: string | null; assunto: string; mensagem: string; pagina: string | null; status: string; resposta: string | null; criado_em: string; ultima_atividade_em: string; novidade_suporte: boolean };

const quando = (d?: string | null) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const TAG = { ok: 'aprovado', atencao: 'pendente', erro: 'recusado' } as const;
const ROT = { ok: 'Tudo certo', atencao: 'Atenção', erro: 'Problema' } as const;
const NOME_ROTINA: Record<string, string> = { diario: 'Diária (Vercel, 1x/dia)', emails: 'Fila de 15 min (Supabase)', escalonar: 'Escalonamento' };

export type DadosSaude = { saude: Saude; erros: Erro[]; rotinas: Rotina[]; chamados: Chamado[] };

/** Saúde do sistema, rotinas e erros (dono da plataforma) */
export function SaudeSistema({ d, recarregar }: { d: DadosSaude | null; recarregar: () => void }) {
  const [aberto, setAberto] = useState<number | null>(null);
  const [verResolvidos, setVerResolvidos] = useState(false);
  const [msg, setMsg] = useState('');
  const carregar = recarregar;

  async function patch(body: Record<string, unknown>, ok: string) {
    const r = await api('/api/plataforma/saude', { method: 'PATCH', body });
    setMsg(r.ok ? ok : r.j.erro || 'Erro.');
    carregar();
  }

  if (!d) return <section className="painel-sec" id="saude"><h2>Saúde do sistema</h2><p className="meta">Carregando…</p></section>;
  const erros = d.erros.filter((e) => verResolvidos || !e.resolvido);
  const abertos = d.erros.filter((e) => !e.resolvido);

  return (
    <>
      <section className="painel-sec" id="saude">
        <h2 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          Saúde do sistema <span className={`tag ${TAG[d.saude.status]}`}>{ROT[d.saude.status]}</span>
          <button className="botao-link" style={{ marginLeft: 'auto', fontSize: 13 }} onClick={carregar}>Atualizar</button>
        </h2>
        <div className="rolagem"><table className="tabela">
          <tbody>
            {d.saude.verificacoes.map((v) => (
              <tr key={v.id}><td className="nw">{v.nome}</td><td><span className={`tag ${TAG[v.nivel]}`}>{ROT[v.nivel]}</span></td><td>{v.detalhe}</td></tr>
            ))}
          </tbody>
        </table></div>
        <p className="meta">Verificado em {quando(d.saude.verificado_em)}. Problemas geram alerta automático por e-mail/Teams (veja docs/MONITORAMENTO.md).</p>
      </section>

      <section className="painel-sec">
        <h2>Rotinas agendadas</h2>
        <div className="rolagem"><table className="tabela">
          <thead><tr><th>Rotina</th><th>Última execução</th><th>Resultado</th><th className="num">Duração</th><th>Detalhe</th></tr></thead>
          <tbody>
            {d.rotinas.length === 0 && <tr><td colSpan={5} className="meta">Nenhuma execução registrada ainda.</td></tr>}
            {d.rotinas.map((r) => (
              <tr key={r.rotina}>
                <td className="nw">{NOME_ROTINA[r.rotina] ?? r.rotina}</td>
                <td className="nw">{quando(r.ultima_fim ?? r.ultima_inicio)}</td>
                <td>{r.ultima_ok === null ? <span className="tag neutra">Rodando</span> : r.ultima_ok ? <span className="tag aprovado">OK</span> : <span className="tag recusado">Falhou{r.falhas_seguidas > 1 ? ` (${r.falhas_seguidas}x)` : ''}</span>}</td>
                <td className="num">{r.duracao_ms !== null ? `${(r.duracao_ms / 1000).toFixed(1)} s` : '—'}</td>
                <td style={{ fontSize: 12, maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.ultima_msg ?? ''}>{r.ultima_msg}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>

      <section className="painel-sec">
        <h2 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          Erros {abertos.length > 0 && <span className="tag recusado">{abertos.length} em aberto</span>}
          <label className="meta" style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
            <input type="checkbox" checked={verResolvidos} onChange={(e) => setVerResolvidos(e.target.checked)} /> mostrar resolvidos
          </label>
          {abertos.length > 1 && <button className="btn mini contorno" onClick={() => patch({ acao: 'resolver_erro', ids: abertos.map((e) => e.id) }, 'Erros marcados como resolvidos.')}>Resolver todos</button>}
        </h2>
        {erros.length === 0 ? <p className="meta">Nenhum erro {verResolvidos ? 'registrado' : 'em aberto'}. </p> : (
          <div className="rolagem"><table className="tabela">
            <thead><tr><th>Último</th><th>Origem</th><th>Onde</th><th>Mensagem</th><th className="num">Vezes</th><th>Empresa</th><th></th></tr></thead>
            <tbody>
              {erros.map((e) => (
                <Fragment key={e.id}>
                  <tr className="clicavel" onClick={() => setAberto(aberto === e.id ? null : e.id)} style={e.resolvido ? { opacity: 0.55 } : undefined}>
                    <td className="nw">{quando(e.ultimo_em)}</td>
                    <td><span className="tag neutra">{e.origem}</span></td>
                    <td style={{ fontSize: 12 }}>{e.rota}</td>
                    <td style={{ maxWidth: 380 }}>{e.mensagem.slice(0, 160)}</td>
                    <td className="num">{e.contagem}</td>
                    <td>{e.empresas?.nome ?? '—'}</td>
                    <td>{!e.resolvido && <button className="btn mini neutro" onClick={(x) => { x.stopPropagation(); patch({ acao: 'resolver_erro', id: e.id }, 'Erro marcado como resolvido.'); }}>Resolver</button>}</td>
                  </tr>
                  {aberto === e.id && (
                    <tr><td colSpan={7}><pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, margin: 0 }}>{`Primeira vez: ${quando(e.primeiro_em)}\n${e.mensagem}\n\n${e.detalhe ?? ''}`}</pre></td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table></div>
        )}
      </section>

      {msg && <div className="aviso info">{msg}</div>}
    </>
  );
}
