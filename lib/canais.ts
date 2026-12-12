import 'server-only';
import webpush from 'web-push';
import type { Db } from './supabase-admin';

// ------------------------------------------------------------------
// Push (celular / navegador dos gestores)
// ------------------------------------------------------------------
let vapidOk: boolean | null = null;
function prepararVapid() {
  if (vapidOk !== null) return vapidOk;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (vapidOk = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:suporte@exemplo.com', pub, priv);
  return (vapidOk = true);
}

async function dispararPush(db: Db, coluna: 'gestor_id' | 'colaborador_id', ids: string[], msg: { titulo: string; corpo: string; url: string }) {
  if (!ids.length || !prepararVapid()) return;
  const { data } = await db.from('push_inscricoes').select('id, endpoint, p256dh, auth').in(coluna, ids);
  const carga = JSON.stringify(msg);
  await Promise.all(
    (data ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, { TTL: 3600 });
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from('push_inscricoes').delete().eq('id', s.id);
        else console.error('push', code);
      }
    })
  );
}

export function enviarPush(db: Db, gestorIds: string[], msg: { titulo: string; corpo: string; url: string }) {
  return dispararPush(db, 'gestor_id', gestorIds, msg);
}

/** Push para o celular do proprio colaborador (app instalado) */
export function enviarPushColab(db: Db, colaboradorIds: string[], msg: { titulo: string; corpo: string; url: string }) {
  return dispararPush(db, 'colaborador_id', colaboradorIds, msg);
}

// ------------------------------------------------------------------
// WhatsApp (Meta WhatsApp Cloud API — mensagens de modelo aprovadas)
// ------------------------------------------------------------------
export function whatsappAtivo() {
  return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export async function enviarWhatsapp(telefone: string, modelo: string | undefined, parametros: string[]) {
  if (!whatsappAtivo() || !modelo) return;
  const numero = telefone.replace(/\D/g, '');
  if (numero.length < 10) return;
  const res = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: numero,
      type: 'template',
      template: {
        name: modelo,
        language: { code: process.env.WHATSAPP_IDIOMA || 'pt_BR' },
        components: [{ type: 'body', parameters: parametros.map((t) => ({ type: 'text', text: t.slice(0, 900) })) }],
      },
    }),
  });
  if (!res.ok) console.error('whatsapp', res.status, await res.text());
}

// ------------------------------------------------------------------
// Microsoft Teams (webhook do canal — Workflows ou conector)
// ------------------------------------------------------------------
export async function enviarTeams(url: string | null | undefined, titulo: string, fatos: [string, string][], link: string) {
  if (!url || !/^https:\/\//.test(url)) return;
  const card = {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body: [
            { type: 'TextBlock', text: titulo, weight: 'Bolder', size: 'Medium', wrap: true },
            { type: 'FactSet', facts: fatos.map(([title, value]) => ({ title, value })) },
          ],
          actions: [{ type: 'Action.OpenUrl', title: 'Abrir painel', url: link }],
        },
      },
    ],
  };
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(card) });
    if (!res.ok) console.error('teams', res.status);
  } catch (e) {
    console.error('teams', e);
  }
}
