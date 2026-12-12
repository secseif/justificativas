// Configuração da apresentação (landing) — agora servida pelo próprio sistema em thepoit.com.
const limpar = (u?: string) => (u || '').trim().replace(/\/$/, '');

/** Endereço público do site (para Google e compartilhamento). */
export const SITE_URL = limpar(process.env.NEXT_PUBLIC_SITE_URL) || 'https://thepoit.com';
/** Endereço do sistema. Vazio = mesmo domínio (a landing e o app moram juntos agora). */
export const SISTEMA_URL = limpar(process.env.NEXT_PUBLIC_SISTEMA_URL);
/** Opcional: apelido de uma empresa para o botão "Sou colaborador" ir direto. */
export const EMPRESA_PADRAO = (process.env.NEXT_PUBLIC_EMPRESA_PADRAO || '').trim() || null;

// WhatsApp comercial (troque pela variável NEXT_PUBLIC_WHATSAPP na Vercel)
const whats = (process.env.NEXT_PUBLIC_WHATSAPP || '5565999868334').replace(/\D/g, '');
export const CONTATO = {
  email: (process.env.NEXT_PUBLIC_EMAIL_CONTATO || '').trim(),
  whatsapp: whats,
  whatsappLink: whats ? `https://wa.me/${whats}?text=${encodeURIComponent('Olá! Quero conhecer o Justificativas Digitais.')}` : '',
  prazo: (process.env.NEXT_PUBLIC_PRAZO_SUPORTE || 'primeira resposta em até 1 dia útil; problemas que impedem o uso: em até 4 horas úteis').trim(),
};

export const PDF = '/justificativas-digitais-apresentacao.pdf';
