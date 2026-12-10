// Compartilhado entre navegador e servidor
export const ASSUNTOS_SUPORTE = ['Erro ou tela travada', 'E-mail não chegou', 'Não consigo entrar', 'Dúvida de uso', 'Cadastro / acesso de pessoas', 'Sugestão', 'Outro'];
export const MAX_IMAGENS_SUPORTE = 3;
export const SITUACAO_CHAMADO: Record<string, string> = { aberto: 'Aberto', em_andamento: 'Em andamento', resolvido: 'Resolvido' };

export type AnexoChamado = { id: string; nome: string | null; url: string | null; tipo: string; tamanho: number };
export type MensagemChamado = { id: string; autor_tipo: 'cliente' | 'suporte'; autor_nome: string | null; texto: string; criado_em: string; anexos: AnexoChamado[] };
export type ChamadoResumo = { id: string; protocolo: string; assunto: string; status: string; criado_em: string; ultima_atividade_em: string; novidade_cliente: boolean; novidade_suporte?: boolean; nome?: string | null; empresa_nome?: string | null; origem?: string; contato?: string | null; pagina?: string | null; navegador?: string | null };
export type ChamadoDetalhe = ChamadoResumo & { mensagens: MensagemChamado[] };
