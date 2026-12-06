// Registra comandos slash oficiais para a aplicação Discord UPZONE.
// Execute com DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID e DISCORD_GUILD_ID no ambiente.
const token = process.env.DISCORD_BOT_TOKEN;
const applicationId = process.env.DISCORD_APPLICATION_ID;
const guildId = process.env.DISCORD_GUILD_ID;
const products = String(process.env.DISCORD_COMMAND_PRODUCTS || '')
  .split(',').map((part) => part.trim()).filter(Boolean)
  .map((entry) => { const [name, ...idParts] = entry.split(':'); return { name: name.trim().slice(0, 100), value: idParts.join(':').trim().slice(0, 100) }; })
  .filter((item) => item.name && item.value).slice(0, 25);
if (!token || !applicationId || !guildId) {
  console.error('Defina DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID e DISCORD_GUILD_ID antes de executar.');
  process.exit(1);
}
if (!products.length) {
  console.error('Defina DISCORD_COMMAND_PRODUCTS como "VIP Basic:vip-basic,VIP Elite:vip-elite" (nome:id).');
  process.exit(1);
}
const commands = [
  { name: 'comprar', description: 'Criar um pedido UPZONE', options: [{ type: 3, name: 'produto', description: 'Produto que deseja comprar', required: true, choices: products }] },
  { name: 'pedido', description: 'Abrir sua área de pedidos UPZONE' },
  { name: 'ticket', description: 'Responder ou fechar o ticket neste canal', options: [
    { type: 1, name: 'responder', description: 'Enviar resposta ao cliente', options: [{ type: 3, name: 'mensagem', description: 'Mensagem para o cliente', required: true, max_length: 3000 }] },
    { type: 1, name: 'fechar', description: 'Fechar este ticket' },
  ] },
];
const response = await fetch(`https://discord.com/api/v10/applications/${applicationId}/guilds/${guildId}/commands`, {
  method: 'PUT', headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(commands),
});
const result = await response.json().catch(() => ({}));
if (!response.ok) { console.error('Falha ao registrar comandos:', response.status, result); process.exit(1); }
console.log(`Comandos Discord registrados: ${result.map((item) => `/${item.name}`).join(', ')}`);
