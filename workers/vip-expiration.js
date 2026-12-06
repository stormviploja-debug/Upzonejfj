// Worker agendado opcional: executa reconciliação de vencimentos VIP a cada 15 minutos.
export default {
  async scheduled(_event, env) {
    if (!env.APP_URL || !env.CRON_SECRET) throw new Error('APP_URL e CRON_SECRET são obrigatórios.');
    const response = await fetch(`${env.APP_URL.replace(/\/$/, '')}/api/cron/vips`, {
      method: 'POST', headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
    });
    if (!response.ok) throw new Error(`Falha ao processar expiração VIP: HTTP ${response.status}`);
    return response.json();
  },
};
