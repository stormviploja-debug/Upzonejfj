-- 0008 — VIP visual (aditiva: só ADICIONA colunas; nenhum dado existente é alterado ou apagado). Faça `npm run db:backup` antes.
--  vip_plans.image_key     imagem do VIP (arquivo no R2, pasta vip/). Todas as durações de um mesmo VIP compartilham a imagem.
--  vip_plans.option_label  nome livre da opção/duração (ex.: "Mensal"). Vazio = o site mostra "N dias".
--  vip_plans.sort_order    ordem de exibição das durações (menor primeiro; empate = menor duração primeiro).
-- Sem esta migração o site continua funcionando como antes (sem imagem, sem nome de opção, ordenado por duração).
ALTER TABLE vip_plans ADD COLUMN image_key TEXT;
ALTER TABLE vip_plans ADD COLUMN option_label TEXT;
ALTER TABLE vip_plans ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
