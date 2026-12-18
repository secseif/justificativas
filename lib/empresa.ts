import 'server-only';
import type { Db } from './supabase-admin';

export type Empresa = {
  id: string;
  nome: string;
  slug: string;
  dominio: string | null;
  logo_url: string | null;
  cor_primaria: string;
  plano: string;
  limite_colaboradores: number | null;
  fuso: string;
  email_destino_padrao: string | null;
  email_copia: string | null;
  email_agrupar: 'individual' | 'turno' | 'dia' | 'ao_aprovar';
  prazo_retroativo_horas: number;
  escalonamento_horas: number;
  recorrencia_qtd: number;
  recorrencia_dias: number;
  retencao_anos: number;
  custo_hora: number;
  exigir_mfa_gestao: boolean;
  lider_ve_anexos: boolean;
  recusa_ao_dp?: boolean;
  exportacao_mensal: boolean;
  termo_colaborador_versao: string;
  termo_colaborador_texto: string;
  termo_gestor_versao: string;
  termo_gestor_texto: string;
  autocadastro_ativo: boolean;
  email_horario_inicio: string;
  email_horario_fim: string;
  email_dias: number[];
  teams_webhook_url: string | null;
  codigo_cadastro: string | null;
  email_previsto: boolean;
  tolerancia_ajuste_min: number;
  janela_confirmacao_min: number;
  exigir_presenca: boolean;
  cerca_lat: number | null;
  cerca_lng: number | null;
  cerca_raio_m: number;
  redes_empresa: string | null;
  situacao: 'piloto' | 'ativa' | 'somente_leitura';
  piloto_fim: string | null;
  somente_leitura_desde: string | null;
  rotina_diaria_em?: string | null;
  exclusao_em: string | null;
  aviso_fim_piloto_em: string | null;
  aviso_exclusao_em: string | null;
  ativo: boolean;
};

export async function empresaPorId(db: Db, id: string) {
  const { data } = await db.from('empresas').select('*').eq('id', id).eq('ativo', true).maybeSingle();
  return (data as Empresa) ?? null;
}

export async function empresaPorSlug(db: Db, slug: string) {
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) return null;
  const { data } = await db.from('empresas').select('*').eq('slug', slug).eq('ativo', true).maybeSingle();
  if (data) return data as Empresa;
  // apelido antigo (a empresa trocou o link): continua funcionando
  const { data: antigo } = await db.from('empresa_apelidos_antigos').select('empresa_id').eq('apelido', slug).maybeSingle();
  if (!antigo) return null;
  const { data: e } = await db.from('empresas').select('*').eq('id', antigo.empresa_id).eq('ativo', true).maybeSingle();
  return (e as Empresa) ?? null;
}

export async function empresaPorDominio(db: Db, host: string) {
  const h = host.toLowerCase().split(':')[0];
  const { data } = await db.from('empresas').select('*').eq('dominio', h).eq('ativo', true).maybeSingle();
  return (data as Empresa) ?? null;
}

/** Só o que pode aparecer para quem não está logado */
export function empresaPublica(e: Empresa, pedirLocalCalc?: boolean) {
  return {
    id: e.id,
    nome: e.nome,
    slug: e.slug,
    logo_url: e.logo_url,
    cor_primaria: e.cor_primaria,
    termo_colaborador_versao: e.termo_colaborador_versao,
    termo_colaborador_texto: e.termo_colaborador_texto,
    autocadastro: e.autocadastro_ativo !== false,
    /** o app pede a localização ao confirmar comparecimento/horário */
    pedirLocal: pedirLocalCalc ?? (e.cerca_lat !== null && e.cerca_lat !== undefined && e.cerca_lng !== null && e.cerca_lng !== undefined),
    toleranciaMin: e.tolerancia_ajuste_min ?? 10,
    fuso: e.fuso || 'America/Cuiaba',
  };
}
export type EmpresaPublica = ReturnType<typeof empresaPublica>;

export function urlApp() {
  // Endereço absoluto do sistema para os links de e-mail. Tenta várias variáveis
  // (nomes diferentes já usados) e, por fim, assume o domínio público, para o link
  // nunca sair vazio/relativo (o que levava a 404 ao clicar no e-mail).
  const base =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SISTEMA_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    'https://thepoit.com';
  return base.trim().replace(/\/$/, '');
}
