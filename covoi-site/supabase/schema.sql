-- Run this in your Supabase SQL Editor to set up COVOI's database & storage.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  phone text not null default '',
  city text not null default '',
  bio text not null default '',
  avatar_url text not null default '',
  rating numeric(2,1) not null default 5.0,
  trips_count int not null default 0,
  verified boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.trips (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  type text not null check (type in ('offer', 'demand')),
  from_city text not null,
  to_city text not null,
  date date not null,
  time text not null default '',
  seats int not null check (seats between 1 and 8),
  price int not null check (price >= 0),
  car text not null default '',
  notes text not null default '',
  status text not null default 'open' check (status in ('open', 'full')),
  name text not null,
  phone text not null,
  avatar text not null default '',
  rating numeric(2,1) not null default 5.0,
  trips_count int not null default 0,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id bigint generated always as identity primary key,
  trip_id bigint references public.trips(id) on delete cascade,
  reason text not null,
  details text not null default '',
  reporter_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.reports enable row level security;

-- Public read for trips & profiles
create policy "Trips are viewable by everyone" on public.trips for select using (true);
create policy "Authenticated users can insert trips" on public.trips for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can update own trips" on public.trips for update to authenticated using (auth.uid() = user_id);
create policy "Users can delete own trips" on public.trips for delete to authenticated using (auth.uid() = user_id);

create policy "Profiles are viewable by everyone" on public.profiles for select using (true);
create policy "Users can upsert own profile" on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "Users can update own profile" on public.profiles for update to authenticated using (auth.uid() = id);

create policy "Anyone signed in can report" on public.reports for insert to authenticated with check (auth.uid() = reporter_id);

-- Storage bucket for PFPs
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true) on conflict do nothing;
create policy "Avatar images are publicly accessible" on storage.objects for select using (bucket_id = 'avatars');
create policy "Authenticated users can upload avatars" on storage.objects for insert to authenticated with check (bucket_id = 'avatars');
