-- 202612120025_gatherly_budget_finance.sql
-- Gatherly Budget & Finance Redesign + Global Dynamic Participant Count Migration
-- Idempotent, non-destructive. Zero fake financial data, zero hardcoded participant counts.

begin;

-- 1. GLOBAL CLEANUP: Remove any previously seeded hardcoded participant count (32) or sample budget (11000)
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='gatherly_event' and column_name='expected_participants') then
    alter table public.gatherly_event alter column expected_participants drop not null;
    alter table public.gatherly_event alter column expected_participants drop default;
    update public.gatherly_event set expected_participants = null where expected_participants = 32;
  end if;
exception when others then null; end $$;

do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='gatherly_attendance_settings' and column_name='expected_target') then
    alter table public.gatherly_attendance_settings alter column expected_target drop not null;
    alter table public.gatherly_attendance_settings alter column expected_target drop default;
    update public.gatherly_attendance_settings set expected_target = null where expected_target = 32;
  end if;
exception when others then null; end $$;

do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='gatherly_venue_poll' and column_name='default_participants') then
    alter table public.gatherly_venue_poll alter column default_participants drop not null;
    alter table public.gatherly_venue_poll alter column default_participants drop default;
    update public.gatherly_venue_poll set default_participants = null where default_participants = 32;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='gatherly_venue_poll' and column_name='budget_php') then
    alter table public.gatherly_venue_poll alter column budget_php drop not null;
    alter table public.gatherly_venue_poll alter column budget_php drop default;
    update public.gatherly_venue_poll set budget_php = null where budget_php = 11000;
  end if;
exception when others then null; end $$;

-- 2. Private storage bucket for payment proofs & expense receipts
insert into storage.buckets (id, name, public)
values ('gatherly-finance-docs', 'gatherly-finance-docs', false)
on conflict (id) do nothing;

-- 3. Financial Settings (all monetary fields NULL until configured by admin)
create table if not exists public.gatherly_finance_settings (
  id integer primary key check (id = 1),
  planned_budget_centavos bigint check (planned_budget_centavos is null or planned_budget_centavos >= 0),
  budget_description text not null default '',
  funding_sources text[] not null default array['Participant contributions']::text[],
  calc_method text not null default 'tbd' check (calc_method in ('tbd','equal','fixed','custom','none')),
  finalized_contribution_centavos bigint check (finalized_contribution_centavos is null or finalized_contribution_centavos >= 0),
  non_participant_funding_centavos bigint not null default 0 check (non_participant_funding_centavos >= 0),
  collection_open boolean not null default false,
  payment_instructions text not null default '',
  payment_methods text[] not null default array['Cash','GCash','Maya','Bank transfer','Other']::text[],
  visibility text not null default 'summary' check (visibility in ('summary','detailed','admin_only')),
  notes text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.gatherly_finance_settings (id)
values (1)
on conflict (id) do nothing;

-- 4. Editable Expense Categories (12 planning options, planned_centavos = NULL)
create table if not exists public.gatherly_finance_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  icon text not null default 'more',
  color text not null default '#25D0C2',
  planned_centavos bigint check (planned_centavos is null or planned_centavos >= 0),
  notes text not null default '',
  sort_order integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.gatherly_finance_categories (name, icon, color, sort_order) values
  ('Venue and Resort', 'palmtree', '#25D0C2', 1),
  ('Entrance Fees', 'ticket', '#38BDF8', 2),
  ('Cottage Rental', 'home', '#22D3EE', 3),
  ('Food and Meals', 'utensils', '#FB923C', 4),
  ('Drinks and Refreshments', 'cup', '#60A5FA', 5),
  ('Transportation', 'bus', '#A78BFA', 6),
  ('Games and Activities', 'gamepad', '#34D399', 7),
  ('Prizes and Awards', 'trophy', '#FACC15', 8),
  ('Decorations', 'sparkles', '#C084FC', 9),
  ('Supplies and Materials', 'package', '#94A3B8', 10),
  ('Emergency Expenses', 'shield', '#F87171', 11),
  ('Miscellaneous', 'more', '#9CB8C0', 12)
on conflict (name) do nothing;

-- 5. Contribution Obligations (Empty initially; only created after admin confirmation)
create table if not exists public.gatherly_finance_obligations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null unique references public.gatherly_members(id) on delete cascade,
  required_centavos bigint not null check (required_centavos >= 0),
  status text not null default 'Unpaid' check (status in ('Unpaid','Partially Paid','Pending Verification','Paid','Refunded','Exempted')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Payment Submissions (Empty initially; Pending Verification until admin approves)
create table if not exists public.gatherly_finance_payments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.gatherly_members(id) on delete cascade,
  amount_centavos bigint not null check (amount_centavos > 0),
  method text not null default 'Cash',
  paid_date date not null default current_date,
  reference_no text not null default '',
  proof_path text not null default '',
  status text not null default 'Pending Verification' check (status in ('Pending Verification','Verified','Rejected','Refunded')),
  rejection_reason text not null default '',
  verified_by uuid references public.gatherly_members(id) on delete set null,
  verified_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- 7. Financial Transaction Ledger (Empty initially; payment_id unique prevents double counting)
create table if not exists public.gatherly_finance_transactions (
  id uuid primary key default gen_random_uuid(),
  tx_type text not null check (tx_type in ('Contribution','Other Funding','Expense','Refund','Adjustment')),
  category_id uuid references public.gatherly_finance_categories(id) on delete set null,
  amount_centavos bigint not null check (amount_centavos > 0),
  description text not null,
  tx_date date not null default current_date,
  vendor text not null default '',
  method text not null default 'Cash',
  member_id uuid references public.gatherly_members(id) on delete set null,
  payment_id uuid unique references public.gatherly_finance_payments(id) on delete set null,
  receipt_path text not null default '',
  receipt_public boolean not null default false,
  status text not null default 'Active' check (status in ('Active','Voided')),
  void_reason text not null default '',
  recorded_by uuid references public.gatherly_members(id) on delete set null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. Financial Planning Polls (4 Draft Templates, 0 votes)
create table if not exists public.gatherly_finance_polls (
  id uuid primary key default gen_random_uuid(),
  title text not null unique,
  question text not null,
  options jsonb not null default '[]'::jsonb,
  status text not null default 'Draft' check (status in ('Draft','Open','Closed','Finalized')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.gatherly_finance_poll_votes (
  poll_id uuid not null references public.gatherly_finance_polls(id) on delete cascade,
  member_id uuid not null references public.gatherly_members(id) on delete cascade,
  choice text not null,
  updated_at timestamptz not null default now(),
  primary key (poll_id, member_id)
);

insert into public.gatherly_finance_polls (title, question, options, status, sort_order) values
  ('Contribution Method', 'How should we determine our event contributions?',
   '["Equal sharing among confirmed attendees","Use available class funds first","Fixed contribution amount","Combination of available funds and contributions","Discuss during the planning meeting"]'::jsonb, 'Draft', 1),
  ('Spending Priority', 'Which event expenses should we prioritize?',
   '["Venue and facilities","Food and refreshments","Transportation","Games and activities","Balanced spending"]'::jsonb, 'Draft', 2),
  ('Food Arrangement', 'How should we arrange food for the event?',
   '["Group-prepared meals","Order prepared food","Bring-and-share arrangement","Combination of prepared and ordered food"]'::jsonb, 'Draft', 3),
  ('Remaining Funds', 'What should we do with any remaining funds after the event?',
   '["Refund to contributors","Retain as class funds","Use for additional agreed event expenses","Decide after the event"]'::jsonb, 'Draft', 4)
on conflict (title) do nothing;

-- 9. Financial Audit Trail (Append-only)
create table if not exists public.gatherly_finance_audit (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  performed_by uuid references public.gatherly_members(id) on delete set null,
  prev_val jsonb,
  next_val jsonb,
  reason text not null default '',
  created_at timestamptz not null default now()
);

-- 10. Row Level Security
alter table public.gatherly_finance_settings enable row level security;
alter table public.gatherly_finance_categories enable row level security;
alter table public.gatherly_finance_obligations enable row level security;
alter table public.gatherly_finance_payments enable row level security;
alter table public.gatherly_finance_transactions enable row level security;
alter table public.gatherly_finance_polls enable row level security;
alter table public.gatherly_finance_poll_votes enable row level security;
alter table public.gatherly_finance_audit enable row level security;

revoke all on
  public.gatherly_finance_settings,
  public.gatherly_finance_categories,
  public.gatherly_finance_obligations,
  public.gatherly_finance_payments,
  public.gatherly_finance_transactions,
  public.gatherly_finance_polls,
  public.gatherly_finance_poll_votes,
  public.gatherly_finance_audit
from public, anon, authenticated;

-- 11. Security Definer RPCs

create or replace function public.gatherly_finance_read() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  adm boolean := public.gatherly_is_admin();
  evt record;
  cfg public.gatherly_finance_settings%rowtype;
  reg_count integer := 0;
  going_count integer := 0;
  pass_count integer := 0;
  undecided_count integer := 0;
  no_resp_count integer := 0;
  collected_c bigint := 0;
  expenses_c bigint := 0;
  refunds_c bigint := 0;
  pending_cnt integer := 0;
  own_status text := 'No Response';
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;

  select * into evt from public.gatherly_event where id = 1;
  select * into cfg from public.gatherly_finance_settings where id = 1;

  -- Dynamic participant counts from actual eligible registered members (exclude admin-only accounts)
  select count(*)::integer into reg_count from public.gatherly_members where state = 'active' and role <> 'admin';
  select count(*)::integer into going_count
    from public.gatherly_rsvps r join public.gatherly_members m on m.id = r.member_id
    where m.state = 'active' and m.role <> 'admin' and r.status = 'Going';
  select count(*)::integer into pass_count
    from public.gatherly_rsvps r join public.gatherly_members m on m.id = r.member_id
    where m.state = 'active' and m.role <> 'admin' and r.status = 'Pass';
  select count(*)::integer into undecided_count
    from public.gatherly_rsvps r join public.gatherly_members m on m.id = r.member_id
    where m.state = 'active' and m.role <> 'admin' and r.status = 'Undecided';
  no_resp_count := greatest(0, reg_count - going_count - pass_count - undecided_count);

  select coalesce(r.status, 'No Response') into own_status
    from public.gatherly_rsvps r where r.member_id = auth.uid();
  if own_status is null then own_status := 'No Response'; end if;

  -- Verified financial totals from active ledger transactions only
  select coalesce(sum(amount_centavos), 0) into collected_c
    from public.gatherly_finance_transactions
    where status = 'Active' and tx_type in ('Contribution','Other Funding');
  select coalesce(sum(amount_centavos), 0) into expenses_c
    from public.gatherly_finance_transactions
    where status = 'Active' and tx_type = 'Expense';
  select coalesce(sum(amount_centavos), 0) into refunds_c
    from public.gatherly_finance_transactions
    where status = 'Active' and tx_type = 'Refund';
  select count(*)::integer into pending_cnt
    from public.gatherly_finance_payments where status = 'Pending Verification';

  return jsonb_build_object(
    'event', jsonb_build_object(
      'name', coalesce(evt.event_name, evt.title, 'BSIT 4D Year-End Party 2026'),
      'location', coalesce(evt.location, 'Marinduque'),
      'outing_date', evt.outing_date,
      'status', coalesce(evt.event_status, 'Planning'),
      'banner_url', coalesce(evt.banner_url, '')
    ),
    'attendance', jsonb_build_object(
      'registered', reg_count,
      'going', going_count,
      'pass', pass_count,
      'undecided', undecided_count,
      'no_response', no_resp_count,
      'own_status', own_status
    ),
    'settings', to_jsonb(cfg),
    'totals', jsonb_build_object(
      'planned_budget_centavos', cfg.planned_budget_centavos,
      'collected_centavos', collected_c,
      'expenses_centavos', expenses_c,
      'refunds_centavos', refunds_c,
      'available_cash_centavos', collected_c - expenses_c - refunds_c,
      'remaining_budget_centavos', case when cfg.planned_budget_centavos is not null then cfg.planned_budget_centavos - expenses_c else null end,
      'pending_payments_count', pending_cnt
    ),
    'categories', coalesce((
      select jsonb_agg(
        to_jsonb(c) || jsonb_build_object(
          'actual_centavos', coalesce((
            select sum(t.amount_centavos) from public.gatherly_finance_transactions t
            where t.category_id = c.id and t.status = 'Active' and t.tx_type = 'Expense'
          ), 0)
        ) order by c.sort_order, c.name
      ) from public.gatherly_finance_categories c where c.active
    ), '[]'::jsonb),
    'transactions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'tx_type', t.tx_type,
          'category_id', t.category_id,
          'category_name', coalesce(c.name, 'General'),
          'category_color', coalesce(c.color, '#25D0C2'),
          'amount_centavos', t.amount_centavos,
          'description', t.description,
          'tx_date', t.tx_date,
          'vendor', t.vendor,
          'method', t.method,
          'status', t.status,
          'void_reason', t.void_reason,
          'notes', case when adm then t.notes else '' end,
          'member_name', case when adm then coalesce(m.name, '') else '' end,
          'recorded_by_name', coalesce(rec.name, 'Admin'),
          'created_at', t.created_at
        ) order by t.tx_date desc, t.created_at desc
      )
      from public.gatherly_finance_transactions t
      left join public.gatherly_finance_categories c on c.id = t.category_id
      left join public.gatherly_members m on m.id = t.member_id
      left join public.gatherly_members rec on rec.id = t.recorded_by
      where adm or (t.status = 'Active' and cfg.visibility <> 'admin_only')
    ), '[]'::jsonb),
    'own_payments', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.created_at desc)
      from public.gatherly_finance_payments p where p.member_id = auth.uid()
    ), '[]'::jsonb),
    'all_payments', case when adm then coalesce((
      select jsonb_agg(to_jsonb(p) || jsonb_build_object('member_name', m.name) order by
        case p.status when 'Pending Verification' then 0 else 1 end, p.created_at desc)
      from public.gatherly_finance_payments p
      join public.gatherly_members m on m.id = p.member_id
    ), '[]'::jsonb) else '[]'::jsonb end,
    'members', case when adm then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'name', m.name,
        'attendance', coalesce(r.status, 'No Response'),
        'verified_centavos', coalesce((select sum(p.amount_centavos) from public.gatherly_finance_payments p where p.member_id = m.id and p.status = 'Verified'), 0),
        'pending_centavos', coalesce((select sum(p.amount_centavos) from public.gatherly_finance_payments p where p.member_id = m.id and p.status = 'Pending Verification'), 0)
      ) order by m.name)
      from public.gatherly_members m
      left join public.gatherly_rsvps r on r.member_id = m.id
      where m.state = 'active' and m.role <> 'admin'
    ), '[]'::jsonb) else '[]'::jsonb end,
    'resorts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'title', v.title, 'location', v.location, 'entrance', v.entrance,
        'cottage', v.cottage, 'cottage_options', v.cottage_options
      ) order by v.display_order, v.title)
      from public.gatherly_venue_options v where coalesce(v.visible, true)
    ), '[]'::jsonb),
    'polls', coalesce((
      select jsonb_agg(
        to_jsonb(p) || jsonb_build_object(
          'total_votes', (select count(*)::integer from public.gatherly_finance_poll_votes v where v.poll_id = p.id),
          'own_choice', (select v.choice from public.gatherly_finance_poll_votes v where v.poll_id = p.id and v.member_id = auth.uid()),
          'tallies', coalesce((
            select jsonb_object_agg(choice, cnt)
            from (select v.choice, count(*)::integer as cnt from public.gatherly_finance_poll_votes v where v.poll_id = p.id group by 1) t
          ), '{}'::jsonb)
        ) order by p.sort_order, p.id
      )
      from public.gatherly_finance_polls p
      where adm or p.status <> 'Draft'
    ), '[]'::jsonb),
    'audit', case when adm then coalesce((
      select jsonb_agg(
        to_jsonb(a) || jsonb_build_object('actor', coalesce(m.name, 'Admin'))
        order by a.created_at desc
      )
      from (select * from public.gatherly_finance_audit order by created_at desc limit 40) a
      left join public.gatherly_members m on m.id = a.performed_by
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

create or replace function public.gatherly_finance_budget_save(cfg jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  prev_row jsonb;
  next_budget bigint := case when nullif(cfg->>'planned_budget_centavos','') is not null then (cfg->>'planned_budget_centavos')::bigint else null end;
  next_contrib bigint := case when nullif(cfg->>'finalized_contribution_centavos','') is not null then (cfg->>'finalized_contribution_centavos')::bigint else null end;
  next_non_part bigint := coalesce(nullif(cfg->>'non_participant_funding_centavos','')::bigint, 0);
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  select to_jsonb(s) into prev_row from public.gatherly_finance_settings s where id = 1;

  update public.gatherly_finance_settings
  set planned_budget_centavos = next_budget,
      budget_description = coalesce(trim(cfg->>'budget_description'), ''),
      funding_sources = coalesce((select array_agg(x) from jsonb_array_elements_text(cfg->'funding_sources') x), funding_sources),
      calc_method = coalesce(nullif(cfg->>'calc_method',''), calc_method),
      finalized_contribution_centavos = next_contrib,
      non_participant_funding_centavos = greatest(0, next_non_part),
      collection_open = coalesce((cfg->>'collection_open')::boolean, collection_open),
      payment_instructions = coalesce(trim(cfg->>'payment_instructions'), payment_instructions),
      visibility = coalesce(nullif(cfg->>'visibility',''), visibility),
      notes = coalesce(trim(cfg->>'notes'), notes),
      updated_at = now()
  where id = 1;

  -- Keep gatherly_event synced with configured budget/contribution (null if unset)
  update public.gatherly_event
  set event_budget = case when next_budget is not null then round(next_budget / 100.0, 2) else null end,
      contribution_amount = case when next_contrib is not null then round(next_contrib / 100.0, 2) else null end
  where id = 1;

  insert into public.gatherly_finance_audit(action, performed_by, prev_val, next_val, reason)
  values ('budget_configured', auth.uid(), prev_row, cfg, coalesce(trim(cfg->>'notes'), 'Updated budget configuration'));

  return true;
end;
$$;

create or replace function public.gatherly_finance_category_alloc(target uuid, planned bigint, cat_notes text default '') returns boolean
language plpgsql security definer set search_path = '' as $$
declare prev_row jsonb;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if planned is not null and planned < 0 then return false; end if;
  select to_jsonb(c) into prev_row from public.gatherly_finance_categories c where id = target;
  if prev_row is null then return false; end if;

  update public.gatherly_finance_categories
  set planned_centavos = planned, notes = coalesce(trim(cat_notes), ''), updated_at = now()
  where id = target;

  insert into public.gatherly_finance_audit(action, performed_by, prev_val, next_val, reason)
  values ('allocation_updated', auth.uid(), prev_row, jsonb_build_object('id', target, 'planned_centavos', planned, 'notes', cat_notes), 'Category allocation updated');
  return true;
end;
$$;

create or replace function public.gatherly_finance_expense_add(doc jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
  amt bigint := (doc->>'amount_centavos')::bigint;
  cat_ref uuid := nullif(doc->>'category_id','')::uuid;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if amt is null or amt <= 0 then raise exception 'Invalid amount'; end if;

  insert into public.gatherly_finance_transactions
    (tx_type, category_id, amount_centavos, description, tx_date, vendor, method, notes, recorded_by)
  values (
    'Expense',
    cat_ref,
    amt,
    trim(doc->>'description'),
    coalesce(nullif(doc->>'tx_date','')::date, current_date),
    coalesce(trim(doc->>'vendor'), ''),
    coalesce(nullif(trim(doc->>'method'),''), 'Cash'),
    coalesce(trim(doc->>'notes'), ''),
    auth.uid()
  )
  returning id into new_id;

  insert into public.gatherly_finance_audit(action, performed_by, next_val, reason)
  values ('expense_recorded', auth.uid(), doc || jsonb_build_object('tx_id', new_id), 'Recorded expense');
  return new_id;
end;
$$;

create or replace function public.gatherly_finance_tx_void(target uuid, reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare prev_row jsonb;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if length(trim(coalesce(reason,''))) < 2 then return false; end if;
  select to_jsonb(t) into prev_row from public.gatherly_finance_transactions t where id = target and status = 'Active';
  if prev_row is null then return false; end if;

  update public.gatherly_finance_transactions
  set status = 'Voided', void_reason = trim(reason), updated_at = now()
  where id = target;

  insert into public.gatherly_finance_audit(action, performed_by, prev_val, next_val, reason)
  values ('transaction_voided', auth.uid(), prev_row, jsonb_build_object('id', target, 'status', 'Voided'), trim(reason));
  return true;
end;
$$;

create or replace function public.gatherly_finance_payment_submit(doc jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
  amt bigint := (doc->>'amount_centavos')::bigint;
  is_open boolean;
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;
  select collection_open into is_open from public.gatherly_finance_settings where id = 1;
  if not coalesce(is_open, false) then return null; end if;
  if amt is null or amt <= 0 then return null; end if;

  insert into public.gatherly_finance_payments
    (member_id, amount_centavos, method, paid_date, reference_no, notes, status)
  values (
    auth.uid(),
    amt,
    coalesce(nullif(trim(doc->>'method'),''), 'GCash'),
    coalesce(nullif(doc->>'paid_date','')::date, current_date),
    coalesce(trim(doc->>'reference_no'), ''),
    coalesce(trim(doc->>'notes'), ''),
    'Pending Verification'
  )
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.gatherly_finance_payment_verify(target uuid, decision text, reason text default '') returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  p public.gatherly_finance_payments%rowtype;
  m_name text;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if decision not in ('Verified','Rejected') then return false; end if;
  if decision = 'Rejected' and length(trim(coalesce(reason,''))) < 2 then return false; end if;

  select * into p from public.gatherly_finance_payments where id = target and status = 'Pending Verification' for update;
  if not found then return false; end if;
  select name into m_name from public.gatherly_members where id = p.member_id;

  update public.gatherly_finance_payments
  set status = decision,
      rejection_reason = case when decision = 'Rejected' then trim(reason) else '' end,
      verified_by = auth.uid(),
      verified_at = now()
  where id = target;

  if decision = 'Verified' then
    insert into public.gatherly_finance_transactions
      (tx_type, amount_centavos, description, tx_date, method, member_id, payment_id, recorded_by, notes)
    values (
      'Contribution',
      p.amount_centavos,
      'Verified contribution from ' || coalesce(m_name, 'Participant'),
      p.paid_date,
      p.method,
      p.member_id,
      p.id,
      auth.uid(),
      p.notes
    )
    on conflict (payment_id) do nothing;
  end if;

  insert into public.gatherly_finance_audit(action, performed_by, next_val, reason)
  values ('payment_' || lower(decision), auth.uid(), jsonb_build_object('payment_id', target, 'amount_centavos', p.amount_centavos, 'member_id', p.member_id), coalesce(trim(reason), decision));
  return true;
end;
$$;

create or replace function public.gatherly_finance_contribution_record(doc jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  pay_id uuid;
  m_id uuid := (doc->>'member_id')::uuid;
  amt bigint := (doc->>'amount_centavos')::bigint;
  m_name text;
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if amt is null or amt <= 0 then return null; end if;
  select name into m_name from public.gatherly_members where id = m_id and state = 'active';
  if m_name is null then return null; end if;

  insert into public.gatherly_finance_payments
    (member_id, amount_centavos, method, paid_date, reference_no, notes, status, verified_by, verified_at)
  values (
    m_id,
    amt,
    coalesce(nullif(trim(doc->>'method'),''), 'Cash'),
    coalesce(nullif(doc->>'paid_date','')::date, current_date),
    coalesce(trim(doc->>'reference_no'), ''),
    coalesce(trim(doc->>'notes'), ''),
    'Verified',
    auth.uid(),
    now()
  )
  returning id into pay_id;

  insert into public.gatherly_finance_transactions
    (tx_type, amount_centavos, description, tx_date, method, member_id, payment_id, recorded_by, notes)
  values (
    'Contribution',
    amt,
    'Contribution received from ' || m_name,
    coalesce(nullif(doc->>'paid_date','')::date, current_date),
    coalesce(nullif(trim(doc->>'method'),''), 'Cash'),
    m_id,
    pay_id,
    auth.uid(),
    coalesce(trim(doc->>'notes'), '')
  );

  insert into public.gatherly_finance_audit(action, performed_by, next_val, reason)
  values ('contribution_recorded', auth.uid(), jsonb_build_object('payment_id', pay_id, 'member_id', m_id, 'amount_centavos', amt), 'Direct contribution recorded by admin');
  return pay_id;
end;
$$;

create or replace function public.gatherly_finance_poll_phase(target uuid, next_status text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.gatherly_is_admin() then raise insufficient_privilege; end if;
  if next_status not in ('Draft','Open','Closed','Finalized') then return false; end if;
  update public.gatherly_finance_polls set status = next_status where id = target;
  return found;
end;
$$;

create or replace function public.gatherly_finance_poll_vote(target uuid, chosen text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  p public.gatherly_finance_polls%rowtype;
  allowed text[];
begin
  if not exists(select 1 from public.gatherly_members where id = auth.uid() and state = 'active')
  then raise insufficient_privilege; end if;
  select * into p from public.gatherly_finance_polls where id = target;
  if not found or p.status <> 'Open' then return false; end if;
  select coalesce(array_agg(x), '{}'::text[]) into allowed from jsonb_array_elements_text(p.options) x;
  if not (chosen = any(allowed)) then return false; end if;

  insert into public.gatherly_finance_poll_votes(poll_id, member_id, choice, updated_at)
  values (target, auth.uid(), chosen, now())
  on conflict (poll_id, member_id) do update set choice = excluded.choice, updated_at = now();
  return true;
end;
$$;

revoke all on function
  public.gatherly_finance_read(),
  public.gatherly_finance_budget_save(jsonb),
  public.gatherly_finance_category_alloc(uuid, bigint, text),
  public.gatherly_finance_expense_add(jsonb),
  public.gatherly_finance_tx_void(uuid, text),
  public.gatherly_finance_payment_submit(jsonb),
  public.gatherly_finance_payment_verify(uuid, text, text),
  public.gatherly_finance_contribution_record(jsonb),
  public.gatherly_finance_poll_phase(uuid, text),
  public.gatherly_finance_poll_vote(uuid, text) from public, anon;

grant execute on function
  public.gatherly_finance_read(),
  public.gatherly_finance_budget_save(jsonb),
  public.gatherly_finance_category_alloc(uuid, bigint, text),
  public.gatherly_finance_expense_add(jsonb),
  public.gatherly_finance_tx_void(uuid, text),
  public.gatherly_finance_payment_submit(jsonb),
  public.gatherly_finance_payment_verify(uuid, text, text),
  public.gatherly_finance_contribution_record(jsonb),
  public.gatherly_finance_poll_phase(uuid, text),
  public.gatherly_finance_poll_vote(uuid, text) to authenticated;

commit;
