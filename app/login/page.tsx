import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { empresaPorDominio, empresaPublica } from '@/lib/empresa';
import { temCercaConfigurada } from '@/lib/presenca';
import AppColaborador from '@/components/colaborador/AppColaborador';
import { EntrarColaborador } from '@/components/EntrarColaborador';
import { EntradaPreferida } from '@/components/EntradaPreferida';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Entrar · Justificativas Digitais', robots: { index: false, follow: false } };

/**
 * Entrada do sistema.
 *  - domínio próprio de uma empresa (ex.: grupobarralcool.thepoit.com) → app do colaborador dela;
 *  - senão (thepoit.com/login) → tela genérica: apelido da empresa ou painel da gestão.
 */
export default async function Login() {
  const db = supabaseAdmin();
  const host = (await headers()).get('host') ?? '';
  let empresa = null;
  try {
    empresa = await empresaPorDominio(db, host);
  } catch {}

  if (empresa) {
    const pedirLocal = await temCercaConfigurada(db, empresa);
    return <AppColaborador empresa={empresaPublica(empresa, pedirLocal)} modo="pessoal" />;
  }

  const padrao = (process.env.NEXT_PUBLIC_EMPRESA_PADRAO || '').trim() || null;
  return (
    <>
      <EntradaPreferida />
      <header className="topo">
        <div className="topo-in" style={{ alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/marca/simbolo.svg" alt="" width={40} height={40} />
            <div><h1>Justificativas Digitais</h1><p>Saídas, atrasos, intervalos e faltas</p></div>
          </div>
        </div>
      </header>
      <main className="conteudo">
        <div className="cartao">
          <div className="rotulo">Sou colaborador</div>
          <EntrarColaborador padrao={padrao} />
        </div>
        <div className="cartao">
          <div className="rotulo">Sou da gestão ou do RH</div>
          <a className="btn" href="/painel">Entrar no painel de gestão</a>
        </div>
        <p className="meta" style={{ margin: 0, textAlign: 'center' }}>
          <a href="/ajuda">Ajuda</a> · <a href="/privacidade">Privacidade</a> · <a href="/termos">Termos de uso</a> · <a href="/">Conheça o sistema</a>
        </p>
      </main>
    </>
  );
}
