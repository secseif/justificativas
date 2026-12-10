/**
 * Monitoramento de erros do servidor.
 * - Erros não tratados de qualquer rota/página (onRequestError);
 * - Erros tratados que o código registra com console.error (ex.: falha ao enviar e-mail, rotina que falhou).
 * Tudo vai para a tabela erros_sistema (agrupado) e gera alerta por e-mail (ALERTA_EMAILS) e/ou
 * Teams/Slack (ALERTA_WEBHOOK_URL). Veja docs/MONITORAMENTO.md.
 */
const vistos = (): WeakSet<object> => ((globalThis as Record<string, unknown>).__errosVistos ??= new WeakSet()) as WeakSet<object>;

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.MONITOR_DESLIGADO === 'true') return;
  const original = console.error.bind(console);
  let dentro = false;
  console.error = (...args: unknown[]) => {
    original(...args);
    if (dentro) return;
    dentro = true;
    try {
      const erro = args.find((a) => a instanceof Error) as Error | undefined;
      const rotulo = args.filter((a) => typeof a === 'string').join(' ').slice(0, 200);
      // ignora avisos internos do Next/React que não são falhas do sistema
      if (!erro && /^\s*(Warning:|⚠)/.test(rotulo)) return;
      const msg = erro ? `${rotulo ? rotulo + ': ' : ''}${erro.message}` : rotulo || String(args[0]).slice(0, 300);
      const e = erro ? Object.assign(new Error(msg), { stack: erro.stack }) : new Error(msg);
      // o mesmo erro pode chegar também pelo onRequestError: registra uma vez só
      if (erro && vistos().has(erro)) return;
      if (erro) vistos().add(erro); // (o registro abaixo usa uma cópia com o rótulo do log)
      import('./lib/monitor')
        .then((m) => m.registrarErro(e, { origem: /e-?mail|resend/i.test(msg) ? 'email' : 'servidor', rota: rotulo.split(' ')[0] || undefined }))
        .catch(() => null);
    } finally {
      dentro = false;
    }
  };
}

export async function onRequestError(
  err: unknown,
  request: { path: string; method: string },
  context: { routerKind: string; routePath: string }
) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (err && typeof err === 'object' && vistos().has(err)) return;
  const { registrarErro } = await import('./lib/monitor');
  await registrarErro(err, { origem: 'servidor', rota: `${request.method} ${context.routePath || request.path}` });
}
