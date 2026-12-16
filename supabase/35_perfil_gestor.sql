-- Foto de perfil do usuário de gestão (guardada como imagem reduzida, direto na coluna)
alter table public.gestores add column if not exists foto_url text;
