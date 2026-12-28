-- ERP private admin and quotation storage for Supabase.
-- Run this migration only after creating the Supabase project.

create table if not exists public.admin_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  full_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.inventory_products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price numeric(12,2) not null check (price > 0),
  description text not null default '',
  image_url text not null default 'assets/logo.svg',
  created_by uuid not null references public.admin_profiles(id),
  created_at timestamptz not null default now()
);

create unique index if not exists inventory_products_name_lower_unique
  on public.inventory_products (lower(name));

create table if not exists public.product_inquiries (
  id uuid primary key default gen_random_uuid(),
  product_name text not null,
  quantity integer not null check (quantity > 0),
  uom text not null default 'PCS',
  customer_name text not null default '',
  customer_contact text not null default '',
  delivery_location text not null default '',
  created_by uuid not null references public.admin_profiles(id),
  created_at timestamptz not null default now()
);

create sequence if not exists public.erp_quote_number_seq start with 1;

create table if not exists public.quotations (
  id uuid primary key default gen_random_uuid(),
  quote_number text not null unique,
  customer_name text not null default '',
  customer_contact text not null default '',
  delivery_location text not null default '',
  payment_terms text not null default '',
  ship_via text not null default '',
  warranty text not null default '',
  total numeric(12,2) not null check (total >= 0),
  item_count integer not null check (item_count >= 0),
  created_by uuid not null references public.admin_profiles(id),
  conformed_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  uom text not null default 'PCS',
  unit_price numeric(12,2) not null check (unit_price > 0),
  line_total numeric(12,2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.admin_activity (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.admin_profiles(id),
  activity text not null,
  created_at timestamptz not null default now()
);

create or replace function public.is_active_erp_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_profiles p
    where p.id = (select auth.uid()) and p.is_active = true
  );
$$;

create or replace function public.next_erp_quote_number()
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_erp_admin() then
    raise exception 'Active administrator access required';
  end if;
  return 'ERP' || lpad(nextval('public.erp_quote_number_seq')::text, 8, '0');
end;
$$;

create or replace function public.set_quotation_server_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_name text;
begin
  if new.created_by is distinct from auth.uid() then
    raise exception 'Quotation creator must match the authenticated administrator';
  end if;
  select p.full_name into admin_name
  from public.admin_profiles p
  where p.id = auth.uid() and p.is_active = true;
  if admin_name is null then
    raise exception 'Active administrator profile required';
  end if;
  new.conformed_by := admin_name;
  if new.quote_number is null or new.quote_number = '' then
    new.quote_number := 'ERP' || lpad(nextval('public.erp_quote_number_seq')::text, 8, '0');
  end if;
  return new;
end;
$$;

create or replace function public.create_erp_quotation(quote_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  quote_row public.quotations%rowtype;
  quote_item jsonb;
begin
  if not public.is_active_erp_admin() then
    raise exception 'Active administrator access required';
  end if;

  insert into public.quotations (
    quote_number, customer_name, customer_contact, delivery_location,
    payment_terms, ship_via, warranty, total, item_count, created_by
  ) values (
    quote_payload->>'quote_number',
    coalesce(quote_payload->>'customer_name', ''),
    coalesce(quote_payload->>'customer_contact', ''),
    coalesce(quote_payload->>'delivery_location', ''),
    coalesce(quote_payload->>'payment_terms', ''),
    coalesce(quote_payload->>'ship_via', ''),
    coalesce(quote_payload->>'warranty', ''),
    (quote_payload->>'total')::numeric,
    (quote_payload->>'item_count')::integer,
    auth.uid()
  ) returning * into quote_row;

  for quote_item in select value from jsonb_array_elements(coalesce(quote_payload->'items', '[]'::jsonb))
  loop
    insert into public.quotation_items (
      quotation_id, product_name, quantity, uom, unit_price, line_total
    ) values (
      quote_row.id,
      quote_item->>'product_name',
      (quote_item->>'quantity')::integer,
      coalesce(quote_item->>'uom', 'PCS'),
      (quote_item->>'unit_price')::numeric,
      (quote_item->>'line_total')::numeric
    );
  end loop;

  return jsonb_build_object(
    'id', quote_row.id,
    'quote_number', quote_row.quote_number,
    'customer_name', quote_row.customer_name,
    'customer_contact', quote_row.customer_contact,
    'delivery_location', quote_row.delivery_location,
    'payment_terms', quote_row.payment_terms,
    'ship_via', quote_row.ship_via,
    'warranty', quote_row.warranty,
    'total', quote_row.total,
    'item_count', quote_row.item_count,
    'created_by', quote_row.created_by,
    'conformed_by', quote_row.conformed_by,
    'created_at', quote_row.created_at,
    'admin_profiles', jsonb_build_object('full_name', quote_row.conformed_by)
  );
end;
$$;

drop trigger if exists quotations_server_fields on public.quotations;
create trigger quotations_server_fields
before insert on public.quotations
for each row execute function public.set_quotation_server_fields();

alter table public.admin_profiles enable row level security;
alter table public.inventory_products enable row level security;
alter table public.product_inquiries enable row level security;
alter table public.quotations enable row level security;
alter table public.quotation_items enable row level security;
alter table public.admin_activity enable row level security;

-- Private profile lookup is limited to the signed-in admin's own identity.
drop policy if exists "admins read active profiles" on public.admin_profiles;
create policy "admins read active profiles" on public.admin_profiles
for select to authenticated using (public.is_active_erp_admin() and is_active);

-- Any active admin may manage the shared inventory.
drop policy if exists "active admins read inventory" on public.inventory_products;
create policy "active admins read inventory" on public.inventory_products
for select to authenticated using (public.is_active_erp_admin());
drop policy if exists "active admins add inventory" on public.inventory_products;
create policy "active admins add inventory" on public.inventory_products
for insert to authenticated with check (public.is_active_erp_admin() and created_by = (select auth.uid()));
drop policy if exists "active admins update inventory" on public.inventory_products;
create policy "active admins update inventory" on public.inventory_products
for update to authenticated using (public.is_active_erp_admin()) with check (public.is_active_erp_admin());
drop policy if exists "active admins delete inventory" on public.inventory_products;
create policy "active admins delete inventory" on public.inventory_products
for delete to authenticated using (public.is_active_erp_admin());

-- All admins can see the shared inquiry/quote/activity dashboard. Creator IDs
-- and names are always tied to the authenticated identity/server profile.
create policy "active admins read inquiries" on public.product_inquiries
for select to authenticated using (public.is_active_erp_admin());
create policy "admins create own inquiries" on public.product_inquiries
for insert to authenticated with check (public.is_active_erp_admin() and created_by = (select auth.uid()));

create policy "active admins read quotations" on public.quotations
for select to authenticated using (public.is_active_erp_admin());
create policy "admins create own quotations" on public.quotations
for insert to authenticated with check (public.is_active_erp_admin() and created_by = (select auth.uid()));

create policy "active admins read quote items" on public.quotation_items
for select to authenticated using (
  public.is_active_erp_admin() and exists (
    select 1 from public.quotations q where q.id = quotation_id
  )
);
create policy "admins add items to own quotations" on public.quotation_items
for insert to authenticated with check (
  public.is_active_erp_admin() and exists (
    select 1 from public.quotations q
    where q.id = quotation_id and q.created_by = (select auth.uid())
  )
);

create policy "active admins read activity" on public.admin_activity
for select to authenticated using (public.is_active_erp_admin());
create policy "admins log own activity" on public.admin_activity
for insert to authenticated with check (public.is_active_erp_admin() and admin_id = (select auth.uid()));

-- Keep profiles and server-controlled identity fields inaccessible to anonymous clients.
revoke all on public.admin_profiles from anon, authenticated;
grant select on public.admin_profiles to authenticated;
grant select, insert, update, delete on public.inventory_products to authenticated;
grant select, insert on public.product_inquiries to authenticated;
grant select, insert on public.quotations to authenticated;
grant select, insert on public.quotation_items to authenticated;
grant select, insert on public.admin_activity to authenticated;
revoke all on sequence public.erp_quote_number_seq from anon, authenticated;
revoke all on function public.next_erp_quote_number() from public, anon;
grant execute on function public.next_erp_quote_number() to authenticated;
revoke all on function public.create_erp_quotation(jsonb) from public, anon;
grant execute on function public.create_erp_quotation(jsonb) to authenticated;
