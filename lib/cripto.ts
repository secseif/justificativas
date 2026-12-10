import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

/** Chave de cifra dos segredos guardados no banco (ex.: senha do SMTP). Variável CHAVE_CRIPTO na Vercel. */
function chave() {
  const s = process.env.CHAVE_CRIPTO;
  if (!s || s.length < 16) throw new Error('CHAVE_CRIPTO não configurada (mínimo 16 caracteres).');
  return createHash('sha256').update(s).digest();
}

export function temChaveCripto() {
  return !!process.env.CHAVE_CRIPTO && process.env.CHAVE_CRIPTO.length >= 16;
}

/** Por que a chave não serve (para a tela explicar): null = está boa */
export function problemaChaveCripto(): string | null {
  const s = process.env.CHAVE_CRIPTO;
  if (!s) return 'Falta a variável CHAVE_CRIPTO na Vercel.';
  if (s.length < 16) return `A CHAVE_CRIPTO da Vercel tem só ${s.length} caracteres; use pelo menos 16 (o ideal são 40 ou mais, aleatórios).`;
  if (process.env.CRON_SECRET && s === process.env.CRON_SECRET) return 'A CHAVE_CRIPTO está igual ao CRON_SECRET. Use valores diferentes.';
  return null;
}

/** AES-256-GCM → "v1:iv:tag:dados" (base64) */
export function cifrar(texto: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave(), iv);
  const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), dados.toString('base64')].join(':');
}

export function decifrar(valor: string) {
  const [v, iv, tag, dados] = valor.split(':');
  if (v !== 'v1') throw new Error('Formato de segredo desconhecido.');
  const d = createDecipheriv('aes-256-gcm', chave(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(dados, 'base64')), d.final()]).toString('utf8');
}
