-- Run this in your Supabase SQL Editor to set up COVOI's database & storage.

-- 1. User-editable profile & privacy settings (no trusted fields or public phone exposure)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  phone text not null default '',
  city text not null default '',
  bio text not null default '',
  avatar_url text not null default '',
  show_city boolean not null default true,
  show_bio boolean not null default true,
  show_trip_history boolean not null default true,
  show_phone_on_profile boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 2. Server-managed trusted fields (read-only for clients; updated only by triggers/service_role)
create table if not exists public.profile_trust (
  user_id uuid primary key references auth.users(id) on delete cascade,
  rating numeric(2,1) not null default 5.0,
  reviews_count int not null default 0,
  completed_trips_count int not null default 0,
  verified boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 3. Public trips (no phone numbers, no client-writable trusted fields)
create table if not exists public.trips (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('offer', 'demand')),
  from_city text not null,
  to_city text not null,
  date date not null,
  time text not null default '',
  seats int not null check (seats between 1 and 8),
  price int not null check (price >= 0),
  car text not null default '',
  notes text not null default '',
  status text not null default 'open' check (status in ('open', 'full', 'completed')),
  name text not null,
  avatar text not null default '',
  created_at timestamptz not null default now()
);

-- 4. Protected trip contact info (only readable by authenticated users for open trips or own trips)
create table if not exists public.trip_contacts (
  trip_id bigint primary key references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  phone text not null
);

-- 5. Reviews & ratings
create table if not exists public.reviews (
  id bigint generated always as identity primary key,
  trip_id bigint references public.trips(id) on delete set null,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  reviewer_name text not null default '',
  reviewee_id uuid not null references auth.users(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now(),
  constraint reviews_no_self_review check (reviewer_id <> reviewee_id)
);

-- 6. Verification requests (users can only insert 'pending'; only service_role can approve/reject)
create table if not exists public.verification_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  id_type text not null check (id_type in ('cin', 'passport', 'driver_license')),
  document_ref text not null default '',
  phone text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- 7. Abuse reports
create table if not exists public.reports (
  id bigint generated always as identity primary key,
  trip_id bigint references public.trips(id) on delete cascade,
  reason text not null,
  details text not null default '',
  reporter_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.profile_trust enable row level security;
alter table public.trips enable row level security;
alter table public.trip_contacts enable row level security;
alter table public.reviews enable row level security;
alter table public.verification_requests enable row level security;
alter table public.reports enable row level security;

-- Profiles: users can only read/write their own full profile row (protects personal phone number)
create policy "Users can view own profile" on public.profiles
  for select to authenticated using (auth.uid() = id);
create policy "Users can insert own profile" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
create policy "Users can update own profile" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Profile trust: publicly readable, never directly writable by clients
create policy "Profile trust is viewable by everyone" on public.profile_trust
  for select using (true);

-- Trips: publicly readable (contains no PII), writable only by authenticated owner
create policy "Trips are viewable by everyone" on public.trips
  for select using (true);
create policy "Authenticated users can insert trips" on public.trips
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can update own trips" on public.trips
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own trips" on public.trips
  for delete to authenticated using (auth.uid() = user_id);

-- Trip contacts: readable ONLY by authenticated users for open trips or own trips
create policy "Authenticated users can view open trip contacts" on public.trip_contacts
  for select to authenticated using (
    auth.uid() = user_id
    or exists (
      select 1 from public.trips t
      where t.id = trip_id and t.status = 'open'
    )
  );
create policy "Users can insert own trip contact" on public.trip_contacts
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can update own trip contact" on public.trip_contacts
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own trip contact" on public.trip_contacts
  for delete to authenticated using (auth.uid() = user_id);

-- Reviews: publicly readable, insertable by authenticated non-self users
create policy "Reviews are viewable by everyone" on public.reviews
  for select using (true);
create policy "Authenticated users can insert reviews" on public.reviews
  for insert to authenticated with check (auth.uid() = reviewer_id and auth.uid() <> reviewee_id);
create policy "Users can delete own reviews" on public.reviews
  for delete to authenticated using (auth.uid() = reviewer_id);

-- Verification requests: users can read own requests and submit pending requests only
create policy "Users can view own verification requests" on public.verification_requests
  for select to authenticated using (auth.uid() = user_id);
create policy "Users can submit pending verification request" on public.verification_requests
  for insert to authenticated with check (auth.uid() = user_id and status = 'pending');

-- Reports: authenticated users can submit reports
create policy "Anyone signed in can report" on public.reports
  for insert to authenticated with check (auth.uid() = reporter_id);

-- Views & RPCs for safe public data access
create or replace view public.public_trips as
select
  t.id,
  t.user_id,
  t.type,
  t.from_city,
  t.to_city,
  t.date,
  t.time,
  t.seats,
  t.price,
  t.car,
  t.notes,
  t.status,
  t.name,
  t.avatar,
  t.created_at,
  coalesce(pt.rating, 5.0) as rating,
  coalesce(pt.reviews_count, 0) as reviews_count,
  coalesce(pt.completed_trips_count, 0) as trips_count,
  coalesce(pt.verified, false) as verified
from public.trips t
left join public.profile_trust pt on pt.user_id = t.user_id;

create or replace function public.get_public_profile(p_user_id uuid)
returns table (
  id uuid,
  name text,
  city text,
  bio text,
  avatar_url text,
  phone text,
  show_city boolean,
  show_bio boolean,
  show_trip_history boolean,
  show_phone_on_profile boolean,
  rating numeric,
  reviews_count int,
  completed_trips_count int,
  verified boolean
)
language sql
security definer
set search_path = public
as $$
  select
    p.id,
    p.name,
    case when p.show_city or auth.uid() = p.id then p.city else '' end as city,
    case when p.show_bio or auth.uid() = p.id then p.bio else '' end as bio,
    p.avatar_url,
    case when auth.uid() = p.id or (auth.uid() is not null and p.show_phone_on_profile) then p.phone else '' end as phone,
    p.show_city,
    p.show_bio,
    p.show_trip_history,
    p.show_phone_on_profile,
    coalesce(pt.rating, 5.0) as rating,
    coalesce(pt.reviews_count, 0) as reviews_count,
    coalesce(pt.completed_trips_count, 0) as completed_trips_count,
    coalesce(pt.verified, false) as verified
  from public.profiles p
  left join public.profile_trust pt on pt.user_id = p.id
  where p.id = p_user_id;
$$;

-- Server-side triggers to keep profile_trust authoritative
create or replace function public.ensure_profile_trust_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profile_trust (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_ensure_profile_trust on public.profiles;
create trigger trg_ensure_profile_trust
  after insert on public.profiles
  for each row execute function public.ensure_profile_trust_row();

create or replace function public.sync_profile_trust_on_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_id uuid;
begin
  target_id := coalesce(new.reviewee_id, old.reviewee_id);
  insert into public.profile_trust (user_id) values (target_id)
  on conflict (user_id) do nothing;

  update public.profile_trust pt
  set
    rating = coalesce((select round(avg(r.rating)::numeric, 1) from public.reviews r where r.reviewee_id = target_id), 5.0),
    reviews_count = (select count(*)::int from public.reviews r where r.reviewee_id = target_id),
    updated_at = now()
  where pt.user_id = target_id;
  return null;
end;
$$;

drop trigger if exists trg_sync_trust_review on public.reviews;
create trigger trg_sync_trust_review
  after insert or update or delete on public.reviews
  for each row execute function public.sync_profile_trust_on_review();

create or replace function public.sync_profile_trust_on_trip()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_id uuid;
begin
  target_id := coalesce(new.user_id, old.user_id);
  if target_id is null then return null; end if;

  insert into public.profile_trust (user_id) values (target_id)
  on conflict (user_id) do nothing;

  update public.profile_trust pt
  set
    completed_trips_count = (
      select count(*)::int from public.trips t
      where t.user_id = target_id and t.status = 'completed'
    ),
    updated_at = now()
  where pt.user_id = target_id;
  return null;
end;
$$;

drop trigger if exists trg_sync_trust_trip on public.trips;
create trigger trg_sync_trust_trip
  after insert or update or delete on public.trips
  for each row execute function public.sync_profile_trust_on_trip();

create or replace function public.sync_profile_trust_on_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profile_trust (user_id) values (new.user_id)
  on conflict (user_id) do nothing;

  if new.status = 'approved' then
    update public.profile_trust
    set verified = true, updated_at = now()
    where user_id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_trust_verification on public.verification_requests;
create trigger trg_sync_trust_verification
  after update on public.verification_requests
  for each row execute function public.sync_profile_trust_on_verification();

-- Storage bucket for PFPs (scoped to user's own folder)
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true) on conflict do nothing;
create policy "Avatar images are publicly accessible" on storage.objects
  for select using (bucket_id = 'avatars');
create policy "Authenticated users can upload own avatars" on storage.objects
  for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Authenticated users can update own avatars" on storage.objects
  for update to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Authenticated users can delete own avatars" on storage.objects
  for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);


-- 8. Booking requests
create table if not exists public.booking_requests (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.trips(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  requester_name text not null default '',
  trip_owner_id uuid not null references auth.users(id) on delete cascade,
  seats int not null default 1 check (seats between 1 and 8),
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_no_self check (requester_id <> trip_owner_id)
);

-- 9. Conversations & in-app messages
create table if not exists public.conversations (
  id bigint generated always as identity primary key,
  trip_id bigint references public.trips(id) on delete set null,
  user_a uuid not null references auth.users(id) on delete cascade,
  user_a_name text not null default '',
  user_b uuid not null references auth.users(id) on delete cascade,
  user_b_name text not null default '',
  last_message text not null default '',
  updated_at timestamptz not null default now(),
  constraint conversations_distinct_users check (user_a <> user_b)
);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  conversation_id bigint not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null default '',
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

-- 10. Notifications
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  link_trip_id bigint references public.trips(id) on delete set null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.booking_requests enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;

create policy "Participants can view booking requests" on public.booking_requests
  for select to authenticated using (auth.uid() = requester_id or auth.uid() = trip_owner_id);
create policy "Authenticated users can request bookings" on public.booking_requests
  for insert to authenticated with check (auth.uid() = requester_id and auth.uid() <> trip_owner_id and status = 'pending');
create policy "Participants can update booking requests" on public.booking_requests
  for update to authenticated using (auth.uid() = trip_owner_id or auth.uid() = requester_id);

create policy "Participants can view conversations" on public.conversations
  for select to authenticated using (auth.uid() = user_a or auth.uid() = user_b);
create policy "Participants can create conversations" on public.conversations
  for insert to authenticated with check (auth.uid() = user_a or auth.uid() = user_b);
create policy "Participants can update conversations" on public.conversations
  for update to authenticated using (auth.uid() = user_a or auth.uid() = user_b);

create policy "Participants can view messages" on public.messages
  for select to authenticated using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  );
create policy "Participants can send messages" on public.messages
  for insert to authenticated with check (
    auth.uid() = sender_id
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  );

create policy "Users can view own notifications" on public.notifications
  for select to authenticated using (auth.uid() = user_id);
create policy "Users can update own notifications" on public.notifications
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own notifications" on public.notifications
  for delete to authenticated using (auth.uid() = user_id);

-- Triggers for notifications & conversation summaries
create or replace function public.notify_on_booking_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    insert into public.notifications (user_id, type, title, body, link_trip_id)
    values (
      new.trip_owner_id,
      'booking_request',
      'New booking request',
      coalesce(new.requester_name, 'A traveler') || ' requested ' || new.seats || ' seat(s).',
      new.trip_id
    );
  elsif (tg_op = 'UPDATE' and new.status <> old.status and new.status in ('accepted', 'declined')) then
    insert into public.notifications (user_id, type, title, body, link_trip_id)
    values (
      new.requester_id,
      'booking_' || new.status,
      'Booking ' || new.status,
      'Your booking request was ' || new.status || '.',
      new.trip_id
    );
  end if;
  return null;
end;
$$;

drop trigger if exists trg_notify_booking on public.booking_requests;
create trigger trg_notify_booking
  after insert or update on public.booking_requests
  for each row execute function public.notify_on_booking_change();

create or replace function public.handle_new_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  conv public.conversations%rowtype;
  recipient_id uuid;
begin
  select * into conv from public.conversations where id = new.conversation_id;
  if not found then return null; end if;

  update public.conversations
  set last_message = left(new.body, 120), updated_at = now()
  where id = new.conversation_id;

  recipient_id := case when conv.user_a = new.sender_id then conv.user_b else conv.user_a end;
  insert into public.notifications (user_id, type, title, body, link_trip_id)
  values (
    recipient_id,
    'new_message',
    'New message from ' || coalesce(nullif(new.sender_name, ''), 'Traveler'),
    left(new.body, 100),
    conv.trip_id
  );
  return null;
end;
$$;

drop trigger if exists trg_handle_new_message on public.messages;
create trigger trg_handle_new_message
  after insert on public.messages
  for each row execute function public.handle_new_message();
