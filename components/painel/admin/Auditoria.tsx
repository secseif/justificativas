'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { fmtDataHora } from '@/lib/tipos';
import { baixarArquivo, hojeISO } from '../../cliente';

type Reg = { id: number; ator_tipo: string; ator_nome: string | null; acao: string; entidade: string | null; entidade_id: string | null; detalhes: Record<string, unknown> | null; ip: string | null; criado_em: string };

const NOMES: Record<string, string> = {
  'justificativa.comparecimento_confirmado': 'Confirmou comparecimento', 'justificativa.horario_confirmado': 'Confirmou horário real',
  'email.previsto_enviado': 'E-mail PREVISTO ao RH', 'email.cancelamento_enviado': 'E-mail de cancelamento ao RH', 'email.retificacao_enviada': 'E-mail de retificação ao RH',
  'justificativa.ocorrencia_confirmada': 'Confirmou que ocorreu', 'justificativa.confirmacao_pedida': 'Pediu confirmação à gestão', 'justificativa.confirmacao_escalada': 'Confirmação escalada',
  'quiosque.cadastrado': 'Cadastrou quiosque', 'quiosque.desativado': 'Desativou quiosque',
  'justificativa.criada': 'Enviou justificativa', 'justificativa.aprovada': 'Aprovou', 'justificativa.recusada': 'Recusou',
  'justificativa.etapa_aprovada': 'Aprovou etapa', 'justificativa.cancelada': 'Cancelou', 'justificativa.escalada': 'Escalou (prazo)',
  'anexo.visualizado': 'Abriu comprovante', 'anexo.enviado': 'Enviou comprovante', 'anexo.conferido': 'Conferiu comprovante',
  'extrato.gerado': 'Gerou extrato', 'gestor.entrou': 'Entrou no painel', 'colaborador.entrou': 'Entrou (celular)',
  'colaborador.entrou_quiosque': 'Entrou (quiosque)', 'colaborador.pin_incorreto': 'PIN incorreto', 'colaborador.pin_bloqueado': 'PIN bloqueado',
  'colaborador.pin_redefinido': 'Redefiniu PIN', 'lgpd.termo_aceito': 'Aceitou termo LGPD', 'lgpd.dados_exportados': 'Baixou os próprios dados',
  'lgpd.solicitacao_aberta': 'Abriu solicitação LGPD', 'lgpd.retencao_aplicada': 'Apagou dados antigos (retenção)',
};
const PERIGO = ['colaborador.pin_bloqueado', 'anexo.visualizado', 'extrato.gerado', 'lgpd.dados_exportados'];

export default function Auditoria() {
  const sb = supabaseBrowser();
  const [de, setDe] = useState(hojeISO(-7));
  const [ate, setAte] = useState(hojeISO());
  const [acao, setAcao] = useState('');
  const [quem, setQuem] = useState('');
  const [itens, setItens] = useState<Reg[]>([]);
  const [fim, setFim] = useState(false);

  const buscar = useCallback(async (off: number) => {
    let q = sb.from('auditoria').select('id, ator_tipo, ator_nome, acao, entidade, entidade_id, detalhes, ip, criado_em')
      .gte('criado_em', `${de}T00:00:00`).lte('criado_em', `${ate}T23:59:59`).order('criado_em', { ascending: false }).range(off, off + 99);
    if (acao) q = q.ilike('acao', `%${acao}%`);
    if (quem.trim()) q = q.ilike('ator_nome', `%${quem.replace(/[%,]/g, '')}%`);
    const { data } = await q;
    const l = (data ?? []) as Reg[];
    setItens((p) => (off ? [...p, ...l] : l));
    setFim(l.length < 100);
  }, [sb, de, ate, acao, quem]);

  useEffect(() => { buscar(0); }, [buscar]);

  function exportar() {
    const cab = 'Data;Quem;Tipo;Ação;Entidade;Id;IP;Detalhes';
    const esc = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const linhas = itens.map((i) => [fmtDataHora(i.criado_em), i.ator_nome, i.ator_tipo, NOMES[i.acao] ?? i.acao, i.entidade, i.entidade_id, i.ip, JSON.stringify(i.detalhes ?? {})].map(esc).join(';'));
    baixarArquivo(`auditoria-${de}-a-${ate}.csv`, '﻿' + [cab, ...linhas].join('\r\n'));
  }

  return (
    <section className="painel-sec">
      <h2>Auditoria</h2>
      <p className="meta">Registro permanente de quem fez o quê: envios, decisões, acessos a comprovantes, extratos, logins e alterações de cadastro. Não pode ser editado nem apagado.</p>
      <div className="filtros" style={{ border: 'none', padding: 0 }}>
        <label className="campo compacto">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="campo compacto">Até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <label className="campo compacto">Ação
          <select value={acao} onChange={(e) => setAcao(e.target.value)}>
            <option value="">Todas</option>
            <option value="justificativa.">Justificativas</option>
            <option value="anexo.">Comprovantes</option>
            <option value="extrato">Extratos</option>
            <option value="entrou">Acessos</option>
            <option value="pin">PIN</option>
            <option value="lgpd">LGPD</option>
            <option value=".alterado">Alterações de cadastro</option>
          </select>
        </label>
        <label className="campo compacto cresce">Quem<input value={quem} onChange={(e) => setQuem(e.target.value)} placeholder="Nome" /></label>
        <button className="btn pequeno contorno" onClick={exportar}>Exportar CSV</button>
      </div>
      <div className="rolagem">
        <table className="tabela compacta">
          <thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Detalhes</th><th>IP</th></tr></thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.id}>
                <td className="nw">{fmtDataHora(i.criado_em)}</td>
                <td className="nw">{i.ator_nome} <span className="meta">{i.ator_tipo}</span></td>
                <td className="nw">{PERIGO.includes(i.acao) ? <strong>{NOMES[i.acao] ?? i.acao}</strong> : NOMES[i.acao] ?? i.acao}</td>
                <td className="meta" style={{ maxWidth: 420, overflowWrap: 'anywhere' }}>{descreverDetalhes(i.detalhes)}</td>
                <td className="nw meta">{i.ip}</td>
              </tr>
            ))}
            {itens.length === 0 && <tr><td colSpan={5} className="vazio">Nada no período.</td></tr>}
          </tbody>
        </table>
      </div>
      {!fim && <button className="btn mini contorno" style={{ alignSelf: 'flex-start' }} onClick={() => buscar(itens.length)}>Carregar mais</button>}
    </section>
  );
}

const ROTULOS: Record<string, string> = {
  decidido_por: 'Decidido por', colaborador: 'Colaborador', cracha: 'Crachá', data: 'Data', tipo: 'Tipo',
  nivel: 'Etapa', em_nome_de: 'Em nome de', motivo_recusa: 'Motivo da recusa',
};
function descreverDetalhes(d: Record<string, unknown> | null) {
  if (!d) return '';
  if (typeof d.resumo === 'string') return d.resumo;
  const partes = Object.entries(d)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${ROTULOS[k] ?? k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
  const txt = partes.join(' · ');
  return txt.length > 300 ? txt.slice(0, 300) + '…' : txt;
}
