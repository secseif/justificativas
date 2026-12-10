'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { api } from '@/components/cliente';
import { Login } from '@/components/painel/Entrada';
import { CadastrarMfa, DesafioMfa } from '@/components/painel/Mfa';
import { SaudeSistema, type DadosSaude } from '@/components/SaudeSistema';
import { Inicio, type AbaPlat } from '@/components/plataforma/Inicio';
import { Chamados } from '@/components/plataforma/Chamados';
import { Contatos, type Lead } from '@/components/plataforma/Contatos';
import { Empresas, type Emp, type Exc, type Prefill } from '@/components/plataforma/Empresas';

/** Painel do dono da plataforma: resumo, chamados, contatos do site, empresas e saúde do sistema */
export default function Plataforma() {
  const sb = supabaseBrowser();
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  const [mfa, setMfa] = useState<'ok' | 'desafio' | 'cadastrar' | null>(null);
  const [lista, setLista] = useState<Emp[] | null>(null);
  const [exclusoes, setExclusoes] = useState<Exc[]>([]);
  const [saude, setSaude] = useState<DadosSaude | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState<AbaPlat>('inicio');
  const [prefill, setPrefill] = useState<Prefill>(null);
  const [chamadoInicial, setChamadoInicial] = useState<string | null>(null);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data: s } = sb.auth.onAuthStateChange((_e, x) => setSessao(x));
    return () => s.subscription.unsubscribe();
  }, [sb]);

  const carregarEmpresas = useCallback(async () => {
    const r = await api<{ empresas: Emp[]; exclusoes: Exc[] }>('/api/plataforma');
    if (!r.ok) return setErro(r.j.erro || 'Acesso restrito.');
    setLista(r.j.empresas);
    setExclusoes(r.j.exclusoes ?? []);
  }, []);
  const carregarSaude = useCallback(async () => {
    const r = await api<DadosSaude>('/api/plataforma/saude');
    if (r.ok) setSaude(r.j);
  }, []);
  const carregarLeads = useCallback(async () => {
    const r = await api<{ leads: Lead[] }>('/api/plataforma/leads');
    if (r.ok) setLeads(r.j.leads);
  }, []);

  const carregar = useCallback(async () => {
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== 'aal2') return setMfa(aal?.nextLevel === 'aal2' ? 'desafio' : 'cadastrar');
    setMfa('ok');
    await Promise.all([carregarEmpresas(), carregarSaude(), carregarLeads()]);
  }, [sb, carregarEmpresas, carregarSaude, carregarLeads]);

  useEffect(() => {
    if (sessao) carregar();
  }, [sessao, carregar]);
  // chamados e saúde se atualizam sozinhos a cada minuto
  useEffect(() => {
    if (mfa !== 'ok') return;
    const t = setInterval(() => { carregarSaude(); carregarLeads(); }, 60000);
    return () => clearInterval(t);
  }, [mfa, carregarSaude, carregarLeads]);

  const nResponder = (saude?.chamados ?? []).filter((c) => c.novidade_suporte).length;
  const nNovos = leads.filter((l) => l.status === 'novo').length;
  const nErros = (saude?.erros ?? []).filter((e) => !e.resolvido).length;
  const abas: { id: AbaPlat; rotulo: string; n?: number; alerta?: boolean }[] = [
    { id: 'inicio', rotulo: 'Início' },
    { id: 'chamados', rotulo: 'Chamados', n: nResponder },
    { id: 'contatos', rotulo: 'Contatos do site', n: nNovos },
    { id: 'empresas', rotulo: 'Empresas', n: lista?.length, alerta: false },
    { id: 'saude', rotulo: 'Saúde do sistema', n: saude && saude.saude.status !== 'ok' ? nErros || undefined : undefined },
  ];

  return (
    <>
      <header className="topo"><div className="topo-in largo"><div><h1>Plataforma</h1><p>Chamados, contatos do site, empresas-clientes e saúde do sistema</p></div>{sessao && <button className="botao-link" onClick={() => sb.auth.signOut()}>Sair</button>}</div></header>
      <main className="conteudo largo">
        {sessao === null && <div style={{ maxWidth: 480 }}><Login /></div>}
        {sessao && mfa === 'desafio' && <div style={{ maxWidth: 480 }}><DesafioMfa aoConcluir={carregar} /></div>}
        {sessao && mfa === 'cadastrar' && <div style={{ maxWidth: 480 }}><CadastrarMfa aoConcluir={carregar} /></div>}
        {erro && <div className="aviso erro">{erro}</div>}
        {lista && (
          <>
            <div className="abas" role="tablist">
              {abas.map((a) => (
                <button key={a.id} className="aba" role="tab" aria-selected={aba === a.id} onClick={() => { setChamadoInicial(null); setAba(a.id); }}>
                  {a.rotulo}
                  {!!a.n && a.id !== 'empresas' && <span className="contador">{a.n}</span>}
                  {a.id === 'empresas' && <span className="n-discreto">{a.n}</span>}
                </button>
              ))}
            </div>
            {aba === 'inicio' && <Inicio saude={saude} leads={leads} empresas={lista} ir={setAba} abrirChamado={(id) => { setChamadoInicial(id); setAba('chamados'); }} />}
            {aba === 'chamados' && <Chamados key={chamadoInicial ?? 'lista'} chamados={saude?.chamados ?? []} recarregar={carregarSaude} abrirId={chamadoInicial} />}
            {aba === 'contatos' && (
              <Contatos
                leads={leads}
                recarregar={carregarLeads}
                criarEmpresa={(l) => { setPrefill({ nome: l.empresa, admin_nome: l.nome, admin_email: l.email }); setAba('empresas'); }}
              />
            )}
            {aba === 'empresas' && <Empresas lista={lista} exclusoes={exclusoes} recarregar={carregarEmpresas} prefill={prefill} limparPrefill={() => setPrefill(null)} />}
            {aba === 'saude' && <SaudeSistema d={saude} recarregar={carregarSaude} />}
          </>
        )}
      </main>
    </>
  );
}
