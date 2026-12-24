-- Regalos por campaña (Navidad 2026: EASY PITCH gratis en /plugins/free-navidad). Un registro por correo y campaña.
create table if not exists public.gift_claims (
    id           bigint generated always as identity primary key,
    created_at   timestamptz not null default now(),
    campaign     text not null,
    email        text not null,
    email_norm   text not null,
    name         text,
    country      text,
    license_id   uuid references public.plugin_licenses(id) on delete set null,
    serial_key   text,
    sent_count   integer not null default 0,
    last_sent_at timestamptz,
    unique (campaign, email_norm)
);
alter table public.gift_claims enable row level security;   -- sin políticas: solo el servidor la lee
revoke all on public.gift_claims from anon, authenticated;
