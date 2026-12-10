'use client';

import { useEffect, useState } from 'react';
import { fmtDataHora } from '@/lib/tipos';
import { api } from '../../cliente';
import Crud, { type Opcoes } from './Crud';

const ESCOPOS: Record<string, string> = {
  leitura: 'Ler justificativas, setores e colaboradores',
  cadastro: 'Sincronizar colaboradores (ERP/folha)',
  ponto: 'Confirmar lançamento no ponto',
};

type Chave = { id: string; nome: string; prefixo: string; escopos: string[]; ultimo_uso: string | null; revogada_em: string | null; criado_em: string };

function Chaves() {
  const [lista, setLista] = useState<Chave[]>([]);
  const [nome, setNome] = useState('');
  const [esc, setEsc] = useState<string[]>(['leitura']);
  const [nova, setNova] = useState<string | null>(null);
  const [erro, setErro] = useState('');

  async function carregar() {
    const r = await api<{ linhas: Chave[] }>('/api/admin/api_chaves?por=100');
    if (r.ok) setLista(r.j.linhas);
  }
  useEffect(() => {
    carregar();
  }, []);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    const r = await api<{ chave: string }>('/api/admin/acoes', { method: 'POST', body: { acao: 'criar_chave', nome, escopos: esc } });
    if (!r.ok) return setErro(r.j.erro || 'Erro.');
    setNova(r.j.chave);
    setNome('');
    carregar();
  }

  return (
    <section className="painel-sec">
      <h2>Chaves de API</h2>
      <p className="meta">Para o sistema de ponto, ERP ou folha acessarem os dados. Cada chave pertence só a esta empresa e tudo que ela faz fica na auditoria.</p>
      {nova && (
        <div className="aviso alerta">
          <strong>Copie agora — não será mostrada de novo:</strong>
          <div className="codigo" style={{ marginTop: 6 }}>{nova}</div>
        </div>
      )}
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th>Nome</th><th>Prefixo</th><th>Permissões</th><th>Último uso</th><th>Situação</th><th></th></tr></thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id}>
                <td>{c.nome}</td>
                <td className="nw"><code>jst_{c.prefixo}_…</code></td>
                <td>{c.escopos.join(', ')}</td>
                <td className="nw">{c.ultimo_uso ? fmtDataHora(c.ultimo_uso) : 'Nunca'}</td>
                <td>{c.revogada_em ? <span className="tag recusado">Revogada</span> : <span className="tag aprovado">Ativa</span>}</td>
                <td>{!c.revogada_em && <button className="btn mini perigo" onClick={async () => { await api('/api/admin/acoes', { method: 'POST', body: { acao: 'revogar_chave', id: c.id } }); carregar(); }}>Revogar</button>}</td>
              </tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={6} className="vazio">Nenhuma chave.</td></tr>}
          </tbody>
        </table>
      </div>
      <form onSubmit={criar} className="coluna-gap" style={{ gap: 10 }}>
        <label className="campo compacto">Nome da integração
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Ponto eletrônico, TOTVS RM" required />
        </label>
        <div className="acoes">
          {Object.entries(ESCOPOS).map(([k, v]) => (
            <label key={k} className="check" style={{ minHeight: 36 }}>
              <input type="checkbox" checked={esc.includes(k)} onChange={(e) => setEsc(e.target.checked ? [...esc, k] : esc.filter((x) => x !== k))} /> {v}
            </label>
          ))}
        </div>
        {erro && <div className="aviso erro">{erro}</div>}
        <button className="btn pequeno" style={{ alignSelf: 'flex-start' }}>Criar chave</button>
      </form>
    </section>
  );
}

export default function Integracoes({ opcoes }: { opcoes: Opcoes }) {
  const [msg, setMsg] = useState('');
  const origem = typeof window !== 'undefined' ? window.location.origin : '';
  return (
    <div className="coluna-gap">
      <section className="painel-sec">
        <h2>Como integrar</h2>
        <div className="leitura">
          <p style={{ marginTop: 0 }}><strong>Sistema de ponto:</strong> busque as aprovadas ainda não lançadas e confirme cada uma.</p>
          <div className="codigo">GET {origem}/api/v1/justificativas?status=aprovado&amp;nao_sincronizadas=true<br />POST {origem}/api/v1/justificativas/&#123;id&#125;/sincronizado<br />Authorization: Bearer jst_…</div>
          <p><strong>ERP / folha:</strong> envie a lista de colaboradores (cria, atualiza e pode desligar quem saiu).</p>
          <div className="codigo">PUT {origem}/api/v1/colaboradores<br />{'{ "colaboradores": [{ "nome": "…", "cracha": "…", "matricula": "…", "setor": "…", "turno": "…", "ativo": true }], "criar_setores_turnos": true }'}</div>
          <p><strong>Em tempo real:</strong> cadastre um webhook abaixo (Power Automate, n8n, Zapier, sistema próprio). <strong>Teams:</strong> informe o webhook do canal em cada setor. Guia completo em <code>docs/INTEGRACOES.md</code>.</p>
        </div>
      </section>
      <Crud recurso="webhooks" opcoes={opcoes} />
      <div className="acoes">
        <button className="btn pequeno contorno" onClick={async () => { const r = await api<{ mensagem: string }>('/api/admin/acoes', { method: 'POST', body: { acao: 'testar_webhook' } }); setMsg(r.ok ? r.j.mensagem : r.j.erro || 'Erro.'); }}>Enviar evento de teste</button>
        {msg && <span className="meta">{msg}</span>}
      </div>
      <Crud recurso="entregas" opcoes={opcoes} />
      <Chaves />
    </div>
  );
}
