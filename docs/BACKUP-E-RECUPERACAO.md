# Backup e recuperação — UPZONE

Nada aqui é executado automaticamente. Restaurar sobrescreve dados: só faça com autorização do proprietário.

## D1 (banco)
1. Gerar backup (somente leitura): `npm run db:backup` → `backups/upzone-AAAA-MM-DD.sql` + `.sha256`.
2. Verificar integridade: `npm run db:backup:verify` (confere o hash e importa o SQL num banco temporário).
3. Guarde cópia fora do computador e fora do Git (contém dados de clientes). A pasta `backups/` está no `.gitignore`.
4. Antes de qualquer atualização de schema: faça o backup, depois `npm run db:migrate:remote`. As migrações só usam `CREATE ... IF NOT EXISTS` (nunca apagam nem alteram dados).
5. Restauração (manual e consciente): crie um banco **novo e separado** (`wrangler d1 create upzone-db-restore`), importe com `wrangler d1 execute upzone-db-restore --remote --file=backups/ARQUIVO.sql`, confira os dados e só então decida trocar o `database_id` no `wrangler.toml`. Não importe por cima do banco em produção.
6. O D1 também oferece Time Travel (restauração a um ponto no tempo, pelo `wrangler d1 time-travel`): consulte a documentação da Cloudflare para a janela de retenção do seu plano.

## R2 (comprovantes e anexos)
- Bucket `upzone-uploads` é privado (sem domínio público). Os arquivos só saem pela API, para administradores com permissão, e cada leitura de comprovante é registrada em log.
- Proteção: não apague objetos pelo painel da Cloudflare; para cópia periódica use `rclone` com o endpoint S3 do R2 para outro bucket/local (credenciais de API do R2 ficam só na sua máquina).
- Recuperação: copie os objetos de volta ao bucket com o mesmo nome de chave (as chaves estão em `payment_proofs.r2_key` e `ticket_messages.attachment_key`).

## Logs
`audit_logs` é protegido por gatilhos do banco contra UPDATE/DELETE. Inclua-o nos backups.
