'use client';

import { useEffect, useState } from 'react';
import { api } from '../../cliente';

type Config = {
  modo: 'resend' | 'smtp' | 'graph';
  graph_tenant: string;
  graph_client_id: string;
  graph_remetente: string;
  tem_segredo: boolean;
  remetente: string;
  nome_remetente: string;
  smtp_host: string;
  smtp_porta: number;
  smtp_seguro: boolean;
  smtp_usuario: string;
  tem_senha: boolean;
  testado_em: string | null;
  teste_ok: boolean | null;
  ultimo_erro: string | null;
};
type Resp = { config: Config; padrao: string | null; chaveCripto: boolean; problemaChave?: string | null; podeEditar: boolean; meuEmail: string };

/** Como a empresa envia os e-mails: pela plataforma (Resend) ou pela própria caixa (Outlook / Microsoft 365) */
export default function EnvioEmail() {
  const [d, setD] = useState<Resp | null>(null);
  const [f, setF] = useState<Config | null>(null);
  const [senha, setSenha] = useState('');
  const [segredo, setSegredo] = useState('');
  const [para, setPara] = useState('');
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; m: string } | null>(null);
  const [ocupado, setOcupado] = useState<'' | 'salvar' | 'testar'>('');
  const [erroCarga, setErroCarga] = useState('');

  const carregar = () =>
    api<Resp>('/api/admin/email').then((r) => {
      if (!r.ok) return setErroCarga(r.j.erro || 'Não foi possível carregar.');
      setD(r.j);
      setF(r.j.config);
      setPara((p) => p || r.j.meuEmail);
    });
  useEffect(() => {
    carregar();
  }, []);

  if (erroCarga) return <section className="painel-sec"><h2>Envio de e-mails</h2><div className="aviso erro">{erroCarga}</div></section>;
  if (!d || !f) return null;
  const ed = d.podeEditar;
  const set = (x: Partial<Config>) => setF({ ...f, ...x });

  async function salvar() {
    setOcupado('salvar');
    setMsg(null);
    const r = await api<{ mensagem: string }>('/api/admin/email', { method: 'POST', body: { acao: 'salvar', ...f, smtp_senha: senha, graph_segredo: segredo } });
    setOcupado('');
    if (!r.ok) return setMsg({ t: 'erro', m: r.j.erro || 'Erro ao salvar.' });
    setSenha('');
    setSegredo('');
    setMsg({ t: 'ok', m: r.j.mensagem });
    carregar();
  }
  const naoSalvo = d.config.modo !== f.modo;
  async function testar() {
    if (naoSalvo) return setMsg({ t: 'erro', m: 'Salve a forma de envio antes de testar (o teste usa o que está salvo).' });
    setOcupado('testar');
    setMsg(null);
    const r = await api<{ mensagem: string }>('/api/admin/email', { method: 'POST', body: { acao: 'testar', para } });
    setOcupado('');
    setMsg(r.ok ? { t: 'ok', m: r.j.mensagem } : { t: 'erro', m: r.j.erro || 'O teste falhou.' });
    carregar();
  }

  return (
    <section className="painel-sec">
      <h2>Envio de e-mails</h2>
      <p className="meta" style={{ marginTop: -4 }}>Por onde saem os e-mails da empresa (para o RH/DP, gestores e colaboradores). Em uso agora: <strong>{d.config.modo === 'graph' ? `Microsoft 365 pelo Graph (${d.config.graph_remetente})` : d.config.modo === 'smtp' ? `caixa da empresa por SMTP (${d.config.smtp_usuario})` : 'serviço de envio da plataforma'}</strong>.</p>
      <div className="opcoes-batida" role="radiogroup" aria-label="Forma de envio">
        <button type="button" role="radio" className="opcao-batida" aria-checked={f.modo === 'graph'} disabled={!ed} onClick={() => set({ modo: 'graph' })}>
          <span className="bolinha" aria-hidden />
          <span>Pela caixa do Microsoft 365, via Microsoft Graph (recomendado para Outlook)<span className="tipo-dica">Forma oficial e moderna da Microsoft: sem senha da caixa, não para quando a senha muda. Aparece em &quot;Itens enviados&quot;. A TI registra um aplicativo no Azure uma única vez.</span></span>
        </button>
        <button type="button" role="radio" className="opcao-batida" aria-checked={f.modo === 'smtp'} disabled={!ed} onClick={() => set({ modo: 'smtp' })}>
          <span className="bolinha" aria-hidden />
          <span>Pela caixa de e-mail da empresa, com usuário e senha (SMTP)<span className="tipo-dica">Rápido de ligar, mas a TI precisa liberar o &quot;SMTP autenticado&quot;, e a Microsoft vai desligar esse tipo de acesso por padrão no fim de 2026. Se a senha mudar, os envios param.</span></span>
        </button>
        <button type="button" role="radio" className="opcao-batida" aria-checked={f.modo === 'resend'} disabled={!ed} onClick={() => set({ modo: 'resend' })}>
          <span className="bolinha" aria-hidden />
          <span>Pelo serviço de envio da plataforma, com domínio verificado<span className="tipo-dica">A TI cadastra 2 ou 3 registros no DNS (SPF e DKIM). É o jeito mais confiável de não ir para o spam.</span></span>
        </button>
      </div>

      {f.modo === 'graph' ? (
        <div className="coluna-gap" style={{ gap: 12 }}>
          <div className="grade2">
            <label className="campo">ID do diretório (locatário)
              <input value={f.graph_tenant} onChange={(e) => set({ graph_tenant: e.target.value })} disabled={!ed} placeholder="00000000-0000-0000-0000-000000000000" autoComplete="off" />
            </label>
            <label className="campo">ID do aplicativo (cliente)
              <input value={f.graph_client_id} onChange={(e) => set({ graph_client_id: e.target.value })} disabled={!ed} placeholder="00000000-0000-0000-0000-000000000000" autoComplete="off" />
            </label>
          </div>
          <label className="campo">Segredo do cliente (o &quot;Valor&quot;)
            <input type="password" value={segredo} onChange={(e) => setSegredo(e.target.value)} disabled={!ed} placeholder={f.tem_segredo ? '•••••••• (guardado; deixe em branco para manter)' : 'Cole o Valor do segredo gerado no Azure'} autoComplete="new-password" />
            <span className="dica">Fica guardado cifrado e nunca é mostrado de novo. Segredos do Azure vencem (6, 12 ou 24 meses): anote a data e troque aqui antes.</span>
          </label>
          <label className="campo">E-mail da caixa que vai enviar
            <input type="email" value={f.graph_remetente} onChange={(e) => set({ graph_remetente: e.target.value })} disabled={!ed} placeholder="rh@suaempresa.com.br" autoComplete="off" />
            <span className="dica">Os e-mails saem com o nome e o endereço desta caixa, e ficam em &quot;Itens enviados&quot; dela.</span>
          </label>
          {d.problemaChave && <div className="aviso alerta" style={{ fontSize: 13 }}><strong>Para guardar o segredo:</strong> {d.problemaChave} Depois de ajustar, faça Redeploy na Vercel e volte aqui.</div>}
          <details className="guia-ti">
            <summary>Passo a passo para a TI (10 minutos, uma vez só)</summary>
            <ol>
              <li>Entre em <strong>portal.azure.com</strong> › <strong>Microsoft Entra ID</strong> › <strong>Registros de aplicativo</strong> › <strong>Novo registro</strong>. Nome: &quot;Justificativas de Ponto&quot;. Tipo: <em>somente este diretório</em>. Registrar.</li>
              <li>Na <strong>Visão geral</strong>, copie o <strong>ID do aplicativo (cliente)</strong> e o <strong>ID do diretório (locatário)</strong>.</li>
              <li><strong>Certificados e segredos</strong> › <strong>Novo segredo do cliente</strong> (validade de 24 meses) › copie o <strong>Valor</strong> (aparece uma vez só).</li>
              <li><strong>Permissões de API</strong> › <strong>Adicionar</strong> › <strong>Microsoft Graph</strong> › <strong>Permissões de aplicativo</strong> › marque <strong>Mail.Send</strong> › Adicionar › <strong>Conceder consentimento do administrador</strong>.</li>
              <li><strong>Recomendado (segurança):</strong> limitar o aplicativo só à caixa que envia, no Exchange Online PowerShell: <code>New-ApplicationAccessPolicy -AppId &lt;ID do aplicativo&gt; -PolicyScopeGroupId &lt;caixa ou grupo&gt; -AccessRight RestrictAccess -Description &quot;Justificativas&quot;</code>.</li>
              <li>Passe os dois IDs, o Valor do segredo e o e-mail da caixa para quem administra o sistema preencher aqui e tocar em &quot;Enviar e-mail de teste&quot;.</li>
            </ol>
          </details>
        </div>
      ) : f.modo === 'smtp' ? (
        <div className="coluna-gap" style={{ gap: 12 }}>
          <div className="grade2">
            <label className="campo">Servidor SMTP
              <input value={f.smtp_host} onChange={(e) => set({ smtp_host: e.target.value })} disabled={!ed} placeholder="smtp.office365.com" />
            </label>
            <label className="campo">Porta
              <input type="number" value={f.smtp_porta} onChange={(e) => set({ smtp_porta: Number(e.target.value) })} disabled={!ed} />
              <span className="dica">Microsoft 365: 587 (STARTTLS). Outros provedores podem usar 465.</span>
            </label>
          </div>
          <label className="campo">E-mail da caixa que vai enviar (usuário)
            <input type="email" value={f.smtp_usuario} onChange={(e) => set({ smtp_usuario: e.target.value })} disabled={!ed} placeholder="seu.nome@suaempresa.com.br" autoComplete="off" />
            <span className="dica">É também o remetente: o Microsoft 365 só deixa enviar em nome da própria caixa.</span>
          </label>
          <label className="campo">Senha da caixa
            <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} disabled={!ed} placeholder={f.tem_senha ? '•••••••• (guardada; deixe em branco para manter)' : 'Senha ou senha de aplicativo'} autoComplete="new-password" />
            <span className="dica">Fica guardada cifrada e nunca é mostrada de novo. Se a conta tem verificação em duas etapas, use uma &quot;senha de aplicativo&quot;. Se a senha mudar, atualize aqui, senão os envios param.</span>
          </label>
          {d.problemaChave && <div className="aviso alerta" style={{ fontSize: 13 }}><strong>Para guardar a senha:</strong> {d.problemaChave} Depois de ajustar, faça Redeploy na Vercel e volte aqui.</div>}
          <div className="aviso info" style={{ fontSize: 13 }}>Limite do Microsoft 365: cerca de 30 e-mails por minuto e 10 mil por dia por caixa. O sistema espaça os envios sozinho.</div>
        </div>
      ) : (
        <label className="campo">Remetente (opcional)
          <input type="email" value={f.remetente} onChange={(e) => set({ remetente: e.target.value })} disabled={!ed} placeholder={d.padrao ?? 'nao-responda@seudominio.com.br'} />
          <span className="dica">Um e-mail do domínio verificado no serviço de envio (ex.: justificativas@suaempresa.com.br). Vazio = remetente padrão da plataforma{d.padrao ? ` (${d.padrao})` : ''}.</span>
        </label>
      )}
      {f.modo !== 'graph' && (
        <label className="campo">Nome que aparece (opcional)
          <input value={f.nome_remetente} onChange={(e) => set({ nome_remetente: e.target.value })} disabled={!ed} placeholder="Ex.: Justificativas Barralcool" />
        </label>
      )}

      {f.testado_em && (
        <div className={`aviso ${f.teste_ok ? 'ok' : 'erro'}`} style={{ fontSize: 13 }}>
          Último teste em {new Date(f.testado_em).toLocaleString('pt-BR')}: {f.teste_ok ? 'funcionou.' : f.ultimo_erro}
        </div>
      )}
      {msg && <div className={`aviso ${msg.t === 'ok' ? 'ok' : 'erro'}`} role="status">{msg.m}</div>}
      {ed && (
        <div className="acoes" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <button type="button" className="btn pequeno" onClick={salvar} disabled={!!ocupado}>{ocupado === 'salvar' ? 'Salvando…' : 'Salvar forma de envio'}</button>
          <label className="campo compacto" style={{ minWidth: 220 }}>Enviar teste para
            <input type="email" value={para} onChange={(e) => setPara(e.target.value)} />
          </label>
          <button type="button" className="btn pequeno contorno" onClick={testar} disabled={!!ocupado}>{ocupado === 'testar' ? 'Enviando…' : 'Enviar e-mail de teste'}</button>
        </div>
      )}
    </section>
  );
}
