/**
 * Definição dos cadastros da tela Administração.
 * Usada pela tela (formulários/tabelas) e pelo servidor (validação).
 */
import { TIPOS, CARGOS } from './tipos';

export type TipoCampo =
  | 'texto' | 'textoLongo' | 'email' | 'emails' | 'url' | 'telefone'
  | 'bool' | 'hora' | 'data' | 'inteiro' | 'numero' | 'cor'
  | 'ref' | 'enum' | 'lista';

export type Campo = {
  nome: string;
  rotulo: string;
  tipo: TipoCampo;
  obrigatorio?: boolean;
  ref?: 'setores' | 'turnos' | 'gestores' | 'areas' | 'unidades';
  /** Para ref 'areas': filtra as opções pelo setor escolhido neste campo */
  dependeDe?: string;
  opcoes?: { valor: string; rotulo: string }[];
  dica?: string;
  naTabela?: boolean;
  min?: number;
  max?: number;
};

export type Recurso = {
  id: string;
  titulo: string;
  singular: string;
  tabela: string;
  campos: Campo[];
  selecionar: string;
  ordem: string;
  busca?: string[];
  somenteAdmin?: boolean;       // só cargo "admin" (não RH)
  somenteLeitura?: boolean;
  semCriar?: boolean;
  apagar?: 'desativar' | 'excluir' | false;
  ajuda?: string;
};

const cargosOpcoes = Object.entries(CARGOS).map(([valor, rotulo]) => ({ valor, rotulo }));
const cargosAprovam = cargosOpcoes.filter((c) => ['lider', 'analista', 'coordenador', 'supervisor', 'gerente', 'diretoria'].includes(c.valor));
const tiposOpcoes = TIPOS.map((t) => ({ valor: t.id, rotulo: t.label }));

export const RECURSOS: Record<string, Recurso> = {
  unidades: {
    id: 'unidades', titulo: 'Unidades', singular: 'unidade', tabela: 'unidades', ordem: 'nome', busca: ['nome'],
    selecionar: 'id, nome, cerca_lat, cerca_lng, cerca_raio_m, redes, ativo',
    apagar: 'desativar',
    ajuda: 'Plantas, filiais ou escritórios da empresa. Cada unidade tem o seu centro e raio (para confirmar presença pelo celular), a sua rede e os seus quiosques. Depois, ligue cada setor (ou área) à unidade dele. Dica: abra este cadastro no celular, no meio da unidade, e use "Usar minha localização atual".',
    campos: [
      { nome: 'nome', rotulo: 'Nome da unidade', tipo: 'texto', obrigatorio: true, naTabela: true, dica: 'Ex.: Usina Barra do Bugres, Escritório Cuiabá' },
      { nome: 'cerca_lat', rotulo: 'Centro: latitude', tipo: 'numero', min: -90, max: 90, naTabela: true },
      { nome: 'cerca_lng', rotulo: 'Centro: longitude', tipo: 'numero', min: -180, max: 180, naTabela: true },
      { nome: 'cerca_raio_m', rotulo: 'Raio (metros)', tipo: 'inteiro', min: 50, max: 20000, naTabela: true, dica: 'Quem estiver dentro deste raio conta como "na unidade". Padrão: 1.500 m.' },
      { nome: 'redes', rotulo: 'Internet da unidade (IPs, opcional)', tipo: 'texto', dica: 'IPs ou faixas separados por vírgula, ex.: 177.10.20.30, 200.150.0.0/24' },
      { nome: 'ativo', rotulo: 'Ativa', tipo: 'bool', naTabela: true },
    ],
  },
  setores: {
    id: 'setores', titulo: 'Setores', singular: 'setor', tabela: 'setores', ordem: 'nome', busca: ['nome'],
    selecionar: 'id, nome, email_destino, email_copia, teams_webhook_url, unidade_id, ativo, unidades(nome)',
    apagar: 'desativar',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true, naTabela: true },
      { nome: 'email_destino', rotulo: 'E-mail que recebe as aprovadas', tipo: 'emails', naTabela: true, dica: 'Vazio = e-mail padrão da empresa. Vários: separe por vírgula.' },
      { nome: 'email_copia', rotulo: 'Sempre em cópia (CC) deste setor', tipo: 'emails', dica: 'Recebem cópia das justificativas deste setor. Soma com a cópia geral da empresa. Vários: separe por vírgula.' },
      { nome: 'teams_webhook_url', rotulo: 'Webhook do Teams (opcional)', tipo: 'url', dica: 'Canal do Teams que recebe os avisos de pendência deste setor.' },
      { nome: 'unidade_id', rotulo: 'Unidade', tipo: 'ref', ref: 'unidades', naTabela: true, dica: 'Onde o setor fica. A presença é conferida no centro e na rede desta unidade.' },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'bool', naTabela: true },
    ],
  },
  areas: {
    id: 'areas', titulo: 'Áreas', singular: 'área', tabela: 'areas', ordem: 'nome', busca: ['nome'],
    selecionar: 'id, nome, setor_id, unidade_id, ativo, setores(nome), unidades(nome)',
    apagar: 'desativar',
    ajuda: 'Subdivisões de um setor (ex.: Biodiesel › Produção, Laboratório, Carregamento). Se o setor tiver áreas, o colaborador escolhe a dele no cadastro, e o líder pode cuidar só de uma área.',
    campos: [
      { nome: 'setor_id', rotulo: 'Setor', tipo: 'ref', ref: 'setores', obrigatorio: true, naTabela: true },
      { nome: 'nome', rotulo: 'Nome da área', tipo: 'texto', obrigatorio: true, naTabela: true },
      { nome: 'unidade_id', rotulo: 'Unidade (se for diferente da do setor)', tipo: 'ref', ref: 'unidades', dica: 'Deixe vazio para usar a unidade do setor.' },
      { nome: 'ativo', rotulo: 'Ativa', tipo: 'bool', naTabela: true },
    ],
  },
  turnos: {
    id: 'turnos', titulo: 'Turnos', singular: 'turno', tabela: 'turnos', ordem: 'nome', busca: ['nome'],
    selecionar: 'id, nome, inicio, fim, intervalo_inicio, intervalo_min, codigo_senior, ativo',
    apagar: 'desativar',
    ajuda: 'O horário do turno é usado para calcular o tempo fora da jornada e a hora extra, conferir se o horário informado combina com o turno e sugerir o horário quando o colaborador não lembra.',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true, naTabela: true },
      { nome: 'inicio', rotulo: 'Início', tipo: 'hora', naTabela: true },
      { nome: 'fim', rotulo: 'Fim', tipo: 'hora', naTabela: true },
      { nome: 'intervalo_inicio', rotulo: 'Início do intervalo', tipo: 'hora', naTabela: true, dica: 'Opcional. Ex.: 11:00. Com ele, o app já sugere o horário do almoço/janta e confere "saí antes / voltei atrasado".' },
      { nome: 'intervalo_min', rotulo: 'Intervalo (minutos)', tipo: 'inteiro', min: 0, max: 240, naTabela: true },
      { nome: 'codigo_senior', rotulo: 'Código do horário no Senior', tipo: 'texto', naTabela: true, dica: 'Ex.: 124 (turno A), 125 (B), 126 (C). Usado na integração com o ponto.' },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'bool', naTabela: true },
    ],
  },
  colaboradores: {
    id: 'colaboradores', titulo: 'Colaboradores', singular: 'colaborador', tabela: 'colaboradores', ordem: 'nome', busca: ['nome', 'cracha', 'matricula'],
    selecionar: 'id, nome, cracha, matricula, setor_id, area_id, turno_id, email, telefone, data_nascimento, ativo, desligado_em, cadastro_status, cadastro_origem, pin_definido:pin_hash, pin_bloqueado_ate, termo_aceito_em, setores(nome), areas(nome), turnos(nome)',
    apagar: 'desativar',
    ajuda: 'A data de nascimento é usada no primeiro acesso para o colaborador criar o PIN.',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true, naTabela: true },
      { nome: 'cracha', rotulo: 'Crachá', tipo: 'texto', obrigatorio: true, naTabela: true },
      { nome: 'matricula', rotulo: 'Matrícula (folha/ponto)', tipo: 'texto' },
      { nome: 'setor_id', rotulo: 'Setor', tipo: 'ref', ref: 'setores', obrigatorio: true, naTabela: true },
      { nome: 'area_id', rotulo: 'Área (se o setor tiver)', tipo: 'ref', ref: 'areas', dependeDe: 'setor_id', naTabela: true },
      { nome: 'turno_id', rotulo: 'Turno', tipo: 'ref', ref: 'turnos', obrigatorio: true, naTabela: true },
      { nome: 'data_nascimento', rotulo: 'Data de nascimento', tipo: 'data' },
      { nome: 'email', rotulo: 'E-mail (opcional)', tipo: 'email', dica: 'Recebe o resultado das justificativas.' },
      { nome: 'telefone', rotulo: 'WhatsApp (opcional)', tipo: 'telefone', dica: 'Com DDI e DDD: 5565999999999' },
      {
        nome: 'cadastro_status', rotulo: 'Cadastro', tipo: 'enum', naTabela: true,
        opcoes: [{ valor: 'aprovado', rotulo: 'Validado' }, { valor: 'pendente', rotulo: 'Aguardando validação' }, { valor: 'recusado', rotulo: 'Recusado' }],
        dica: 'Cadastros feitos pelo próprio colaborador ficam "Aguardando validação" até a liderança ou o RH conferir.',
      },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'bool', naTabela: true },
      { nome: 'desligado_em', rotulo: 'Desligado em', tipo: 'data' },
    ],
  },
  gestores: {
    id: 'gestores', titulo: 'Gestão', singular: 'gestor', tabela: 'gestores', ordem: 'nome', busca: ['nome', 'email'],
    selecionar: 'id, nome, email, telefone, cargo, cracha, notif_email, notif_push, notif_whatsapp, ativo, termo_aceito_em, gestor_escopos(id, setor_id, area_id, turno_id)',
    apagar: 'desativar',
    ajuda: 'Ao cadastrar, a pessoa recebe um convite por e-mail para criar a senha. Líder: defina setor, área (se houver) e turno. RH, diretoria e administrador sem área = empresa inteira.',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true, naTabela: true },
      { nome: 'email', rotulo: 'E-mail corporativo', tipo: 'email', obrigatorio: true, naTabela: true },
      { nome: 'cargo', rotulo: 'Cargo', tipo: 'enum', opcoes: cargosOpcoes, obrigatorio: true, naTabela: true },
      { nome: 'cracha', rotulo: 'Crachá (se também registra justificativas)', tipo: 'texto', naTabela: true, dica: 'Liga o gestor ao cadastro de colaborador dele. A justificativa de quem é da gestão só é vista e aprovada por cargo acima: Líder < Analista < Coordenador < Supervisor < Gerente < Diretor.' },
      { nome: 'telefone', rotulo: 'WhatsApp (opcional)', tipo: 'telefone' },
      { nome: 'notif_email', rotulo: 'Avisos por e-mail', tipo: 'bool' },
      { nome: 'notif_push', rotulo: 'Avisos no celular (push)', tipo: 'bool' },
      { nome: 'notif_whatsapp', rotulo: 'Avisos por WhatsApp', tipo: 'bool' },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'bool', naTabela: true },
    ],
  },
  motivos: {
    id: 'motivos', titulo: 'Motivos', singular: 'motivo', tabela: 'motivos', ordem: 'ordem', busca: ['nome'],
    selecionar: 'id, nome, sensivel, exige_anexo, ordem, codigo_senior, ativo',
    apagar: 'desativar',
    ajuda: 'Marque "dado de saúde" para motivos médicos: o detalhe não é enviado para integrações e o comprovante fica restrito.',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true, naTabela: true },
      { nome: 'sensivel', rotulo: 'Dado de saúde (LGPD)', tipo: 'bool', naTabela: true },
      { nome: 'exige_anexo', rotulo: 'Pede comprovante', tipo: 'bool', naTabela: true },
      { nome: 'ordem', rotulo: 'Ordem na lista', tipo: 'inteiro', min: 0, max: 999, naTabela: true },
      { nome: 'codigo_senior', rotulo: 'Código da situação no Senior', tipo: 'texto', naTabela: true, dica: 'Código usado no ponto do Senior para abonar este motivo. O DP informa.' },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'bool', naTabela: true },
    ],
  },
  regras: {
    id: 'regras', titulo: 'Regras de aprovação', singular: 'regra', tabela: 'regras_aprovacao', ordem: 'nome',
    selecionar: 'id, nome, setor_id, tipo, acima_minutos, cargos_nivel1, cargos_nivel2, ativo, setores(nome)',
    apagar: 'excluir',
    ajuda: 'A regra mais específica vence (setor > tipo > duração). Com 2ª etapa, a justificativa só é aprovada depois das duas — e quem aprovou a 1ª não pode aprovar a 2ª.',
    campos: [
      { nome: 'nome', rotulo: 'Nome da regra', tipo: 'texto', obrigatorio: true, naTabela: true },
      { nome: 'setor_id', rotulo: 'Setor (vazio = todos)', tipo: 'ref', ref: 'setores', naTabela: true },
      { nome: 'tipo', rotulo: 'Ocorrência (vazio = todas)', tipo: 'enum', opcoes: tiposOpcoes, naTabela: true },
      { nome: 'acima_minutos', rotulo: 'Só acima de (minutos)', tipo: 'inteiro', min: 0, max: 1440, naTabela: true, dica: 'Ex.: 120 = saídas de mais de 2 horas.' },
      { nome: 'cargos_nivel1', rotulo: '1ª etapa: quem aprova', tipo: 'lista', opcoes: cargosAprovam, obrigatorio: true, naTabela: true },
      { nome: 'cargos_nivel2', rotulo: '2ª etapa (opcional)', tipo: 'lista', opcoes: cargosAprovam, naTabela: true },
      { nome: 'ativo', rotulo: 'Ativa', tipo: 'bool', naTabela: true },
    ],
  },
  delegacoes: {
    id: 'delegacoes', titulo: 'Substituições', singular: 'substituição', tabela: 'delegacoes', ordem: 'inicio',
    selecionar: 'id, gestor_id, substituto_id, inicio, fim, motivo, titular:gestores!delegacoes_gestor_id_fkey(nome), substituto:gestores!delegacoes_substituto_id_fkey(nome)',
    apagar: 'excluir',
    ajuda: 'Durante o período, o substituto enxerga e aprova a área do titular, e recebe os avisos dele.',
    campos: [
      { nome: 'gestor_id', rotulo: 'Titular (ausente)', tipo: 'ref', ref: 'gestores', obrigatorio: true, naTabela: true },
      { nome: 'substituto_id', rotulo: 'Substituto', tipo: 'ref', ref: 'gestores', obrigatorio: true, naTabela: true },
      { nome: 'inicio', rotulo: 'Início', tipo: 'data', obrigatorio: true, naTabela: true },
      { nome: 'fim', rotulo: 'Fim', tipo: 'data', obrigatorio: true, naTabela: true },
      { nome: 'motivo', rotulo: 'Motivo', tipo: 'texto', naTabela: true },
    ],
  },
  webhooks: {
    id: 'webhooks', titulo: 'Webhooks', singular: 'webhook', tabela: 'webhooks', ordem: 'nome', somenteAdmin: true,
    selecionar: 'id, nome, url, eventos, segredo, ativo',
    apagar: 'excluir',
    ajuda: 'Envia cada evento (criada, aprovada, recusada, cancelada) para um sistema externo — ponto, ERP, Power Automate, Teams. Assinado com HMAC-SHA256 no cabeçalho X-Justificativas-Assinatura.',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true, naTabela: true },
      { nome: 'url', rotulo: 'URL (https)', tipo: 'url', obrigatorio: true, naTabela: true },
      {
        nome: 'eventos', rotulo: 'Eventos', tipo: 'lista', obrigatorio: true, naTabela: true,
        opcoes: ['justificativa.criada', 'justificativa.aprovada', 'justificativa.recusada', 'justificativa.cancelada', 'colaborador.cadastrado', 'colaborador.validado'].map((v) => ({ valor: v, rotulo: v.replace('justificativa.', '').replace('colaborador.', 'colaborador ') })),
      },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'bool', naTabela: true },
    ],
  },
  entregas: {
    id: 'entregas', titulo: 'Entregas de webhook', singular: 'entrega', tabela: 'webhook_entregas', ordem: 'criado_em', somenteAdmin: true, somenteLeitura: true,
    selecionar: 'id, evento, status_http, tentativas, entregue_em, proxima_tentativa, erro, criado_em, webhooks!inner(nome, empresa_id)',
    campos: [
      { nome: 'evento', rotulo: 'Evento', tipo: 'texto', naTabela: true },
      { nome: 'status_http', rotulo: 'HTTP', tipo: 'inteiro', naTabela: true },
      { nome: 'tentativas', rotulo: 'Tentativas', tipo: 'inteiro', naTabela: true },
      { nome: 'entregue_em', rotulo: 'Entregue', tipo: 'texto', naTabela: true },
      { nome: 'erro', rotulo: 'Erro', tipo: 'texto', naTabela: true },
    ],
  },
  api_chaves: {
    id: 'api_chaves', titulo: 'Chaves de API', singular: 'chave', tabela: 'api_chaves', ordem: 'criado_em', somenteAdmin: true, somenteLeitura: true,
    selecionar: 'id, nome, prefixo, escopos, ultimo_uso, revogada_em, criado_em',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', naTabela: true },
      { nome: 'prefixo', rotulo: 'Prefixo', tipo: 'texto', naTabela: true },
      { nome: 'escopos', rotulo: 'Permissões', tipo: 'lista', naTabela: true },
      { nome: 'ultimo_uso', rotulo: 'Último uso', tipo: 'texto', naTabela: true },
      { nome: 'revogada_em', rotulo: 'Revogada', tipo: 'texto', naTabela: true },
    ],
  },
  solicitacoes: {
    id: 'solicitacoes', titulo: 'Solicitações LGPD', singular: 'solicitação', tabela: 'solicitacoes_lgpd', ordem: 'criado_em', semCriar: true,
    selecionar: 'id, colaborador_nome, tipo, descricao, status, resposta, criado_em, respondido_em',
    apagar: false,
    ajuda: 'Prazo legal de resposta: até 15 dias. Para exclusão, desative o colaborador e peça ao administrador a remoção definitiva quando não houver obrigação legal de guarda.',
    campos: [
      { nome: 'colaborador_nome', rotulo: 'Colaborador', tipo: 'texto', naTabela: true },
      { nome: 'tipo', rotulo: 'Tipo', tipo: 'texto', naTabela: true },
      { nome: 'descricao', rotulo: 'Pedido', tipo: 'textoLongo', naTabela: true },
      {
        nome: 'status', rotulo: 'Situação', tipo: 'enum', naTabela: true,
        opcoes: [{ valor: 'aberta', rotulo: 'Aberta' }, { valor: 'concluida', rotulo: 'Concluída' }, { valor: 'recusada', rotulo: 'Recusada' }],
      },
      { nome: 'resposta', rotulo: 'Resposta ao colaborador', tipo: 'textoLongo' },
    ],
  },
};

/** Campos editáveis da empresa (tela Configurações) */
export const CAMPOS_EMPRESA: Campo[] = [
  { nome: 'nome', rotulo: 'Nome da empresa', tipo: 'texto', obrigatorio: true },
  { nome: 'logo_url', rotulo: 'Logo (URL da imagem)', tipo: 'url' },
  { nome: 'cor_primaria', rotulo: 'Cor da marca', tipo: 'cor' },
  { nome: 'dominio', rotulo: 'Domínio próprio (opcional)', tipo: 'texto', dica: 'ex.: justificativas.suaempresa.com.br — aponte o DNS para a Vercel.' },
  { nome: 'fuso', rotulo: 'Fuso horário', tipo: 'texto', dica: 'ex.: America/Cuiaba, America/Sao_Paulo' },
  { nome: 'email_destino_padrao', rotulo: 'E-mail padrão do RH/DP', tipo: 'emails' },
  { nome: 'email_copia', rotulo: 'Sempre em cópia (CC) no e-mail do RH', tipo: 'emails', dica: 'Essas pessoas recebem cópia de toda justificativa enviada ao RH. Vários: separe por vírgula.' },
  { nome: 'email_agrupar', rotulo: 'Agrupar os e-mails do RH', tipo: 'enum', opcoes: [
    { valor: 'individual', rotulo: 'Uma a uma — envia na hora (padrão)' },
    { valor: 'ao_aprovar', rotulo: 'Ao aprovar em lote — junta as aprovadas juntas e envia na hora' },
    { valor: 'turno', rotulo: 'Por turno — junta e envia no fim de cada turno' },
    { valor: 'dia', rotulo: 'Por dia — junta e envia no fim do expediente' },
  ], dica: 'Como as justificativas aprovadas chegam ao RH. "Ao aprovar em lote": quando você usa "Aprovar selecionadas", as aprovadas vão juntas num e-mail só. Se sobrar só uma no grupo, ela vai sozinha no modelo de sempre.' },
  { nome: 'prazo_retroativo_horas', rotulo: 'Prazo para justificar depois (horas)', tipo: 'inteiro', min: 1, max: 720 },
  { nome: 'escalonamento_horas', rotulo: 'Escalonar pendência parada após (horas)', tipo: 'inteiro', min: 1, max: 720 },
  { nome: 'recorrencia_qtd', rotulo: 'Alerta de recorrência: nº de ocorrências', tipo: 'inteiro', min: 2, max: 100 },
  { nome: 'recorrencia_dias', rotulo: 'Alerta de recorrência: em quantos dias', tipo: 'inteiro', min: 1, max: 365 },
  { nome: 'custo_hora', rotulo: 'Custo médio da hora (R$)', tipo: 'numero', min: 0, max: 100000, dica: 'Usado para estimar o custo das horas perdidas.' },
  { nome: 'retencao_anos', rotulo: 'Guardar dados por (anos)', tipo: 'inteiro', min: 1, max: 30, dica: 'Depois disso, justificativas e comprovantes são apagados automaticamente.' },
  { nome: 'email_horario_inicio', rotulo: 'Horário administrativo: início', tipo: 'hora', dica: 'O e-mail da justificativa aprovada para o RH/DP só sai dentro deste horário. Fora dele, fica agendado.' },
  { nome: 'email_horario_fim', rotulo: 'Horário administrativo: fim', tipo: 'hora' },
  { nome: 'recusa_ao_dp', rotulo: 'Enviar recusas ao DP (e-mail "RECUSADA" com o motivo e quem recusou)', tipo: 'bool' },
  {
    nome: 'email_dias', rotulo: 'Dias administrativos', tipo: 'lista',
    opcoes: [['1', 'Seg'], ['2', 'Ter'], ['3', 'Qua'], ['4', 'Qui'], ['5', 'Sex'], ['6', 'Sáb'], ['7', 'Dom']].map(([valor, rotulo]) => ({ valor, rotulo })),
  },
  { nome: 'teams_webhook_url', rotulo: 'Teams: canal geral (opcional)', tipo: 'url', dica: 'Recebe avisos de nova justificativa, aprovação e recusa. Se o setor tiver canal próprio, usa o do setor.' },
  { nome: 'janela_confirmacao_min', rotulo: 'Aviso antecipado: perguntar à gestão quantos minutos depois do horário previsto', tipo: 'inteiro', min: 0, max: 1440, dica: 'No dia, a gestão da área recebe no Teams, por e-mail e em Pendentes: "ele veio trabalhar?". O e-mail oficial só vai para o RH depois da confirmação; sem resposta, sobe para o nível acima no prazo de escalonamento.' },
  { nome: 'email_previsto', rotulo: 'Também avisar o RH com um e-mail "PREVISTO" na aprovação (normalmente desligado)', tipo: 'bool' },
  { nome: 'tolerancia_ajuste_min', rotulo: 'Tolerância do horário real (minutos)', tipo: 'inteiro', min: 0, max: 240, dica: 'Se o horário real passar do previsto mais que isso, a liderança revalida.' },
  { nome: 'exigir_presenca', rotulo: 'Exigir presença na unidade para confirmar comparecimento e horário real', tipo: 'bool' },
  { nome: 'cerca_lat', rotulo: 'Centro da unidade: latitude', tipo: 'numero', min: -90, max: 90 },
  { nome: 'cerca_lng', rotulo: 'Centro da unidade: longitude', tipo: 'numero', min: -180, max: 180 },
  { nome: 'cerca_raio_m', rotulo: 'Raio da unidade (metros)', tipo: 'inteiro', min: 50, max: 20000, dica: 'Quem estiver dentro deste raio conta como "na unidade".' },
  { nome: 'redes_empresa', rotulo: 'Internet da empresa (IPs, opcional)', tipo: 'texto', dica: 'IPs ou faixas separados por vírgula, ex.: 177.10.20.30, 200.150.0.0/24. Conectado nessa rede conta como presença.' },
  { nome: 'autocadastro_ativo', rotulo: 'Permitir que o colaborador se cadastre sozinho (com validação da liderança)', tipo: 'bool' },
  { nome: 'codigo_cadastro', rotulo: 'Código da empresa para o autocadastro', tipo: 'texto', dica: 'Divulgue só para os colaboradores. Troque se vazar — cadastros já feitos continuam valendo.' },
  { nome: 'exigir_mfa_gestao', rotulo: 'Exigir verificação em duas etapas para RH, diretoria e administração', tipo: 'bool' },
  { nome: 'lider_ve_anexos', rotulo: 'Líder pode abrir atestados/comprovantes', tipo: 'bool' },
  { nome: 'exportacao_mensal', rotulo: 'Enviar extrato mensal por e-mail no dia 1', tipo: 'bool' },
  { nome: 'termo_colaborador_texto', rotulo: 'Termo de ciência do colaborador (LGPD)', tipo: 'textoLongo' },
  { nome: 'termo_colaborador_versao', rotulo: 'Versão do termo do colaborador', tipo: 'texto', dica: 'Mude a versão para que todos aceitem de novo.' },
  { nome: 'termo_gestor_texto', rotulo: 'Termo de confidencialidade da gestão', tipo: 'textoLongo' },
  { nome: 'termo_gestor_versao', rotulo: 'Versão do termo da gestão', tipo: 'texto' },
];
