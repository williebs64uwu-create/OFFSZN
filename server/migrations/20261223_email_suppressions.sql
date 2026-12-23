-- Bajas de correo: quien pidió no recibir promociones, esté o no en store_customers.
-- Correr ANTES de publicar el código que la usa. Idempotente. Solo el backend (service role) lee/escribe.
create table if not exists public.email_suppressions (
    email text primary key check (email = lower(email)),
    source text not null default 'link',     -- link (enlace del correo) | crm (Willie, desde la ficha)
    created_at timestamptz not null default now()
);
alter table public.email_suppressions enable row level security;

-- Las bajas que ya estaban marcadas en clientes
insert into public.email_suppressions (email, source)
select lower(email), 'crm' from public.store_customers where unsubscribed on conflict (email) do nothing;
