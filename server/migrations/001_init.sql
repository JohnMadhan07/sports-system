-- Day 1 schema: players, auth, ratings, events, teams, matches.
-- Ratings are always derived from matches; rating tables are rebuildable caches.

create type rating_kind as enum ('doubles', 'mixed');
create type gender as enum ('male', 'female');
create type event_status as enum ('draft', 'open', 'closed', 'in_progress', 'completed', 'rated');
create type team_status as enum ('pending_payment', 'confirmed', 'withdrawn', 'removed');
create type payment_status as enum ('unpaid', 'paid', 'refunded', 'waived');
create type match_stage as enum ('group', 'main', 'plate');
create type match_outcome as enum ('completed', 'retired', 'walkover');

create table players (
  id           uuid primary key default gen_random_uuid(),
  phone        text not null unique check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  name         text check (char_length(name) between 1 and 80),
  gender       gender,
  photo_url    text,
  is_admin     boolean not null default false,
  -- Sign-up answers (years played, highest category, best result, coaching).
  onboarding   jsonb,
  onboarded_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table otp_codes (
  id          uuid primary key default gen_random_uuid(),
  phone       text not null,
  code_hash   text not null,
  attempts    int not null default 0,
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  created_at  timestamptz not null default now()
);
create index otp_codes_phone_idx on otp_codes (phone, created_at desc);

create table sessions (
  id           uuid primary key default gen_random_uuid(),
  token_hash   text not null unique,
  player_id    uuid not null references players (id) on delete cascade,
  expires_at   timestamptz not null,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index sessions_player_idx on sessions (player_id);

-- Current rating per player and kind (Glicko-2, thousands scale).
create table ratings (
  player_id       uuid not null references players (id) on delete cascade,
  kind            rating_kind not null,
  rating          double precision not null,
  rd              double precision not null,
  volatility      double precision not null,
  -- Starting point from sign-up answers or organiser override; replay starts here.
  start_rating    double precision not null,
  start_rd        double precision not null,
  start_set_by    text not null default 'signup' check (start_set_by in ('signup', 'organiser')),
  events_played   int not null default 0,
  updated_at      timestamptz not null default now(),
  primary key (player_id, kind)
);

create table events (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name       text not null,
  starts_on  date,
  venue      text,
  fee_paise  int not null default 0 check (fee_paise >= 0),
  team_cap   int not null default 24 check (team_cap > 0),
  status     event_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table categories (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references events (id) on delete cascade,
  kind       rating_kind not null,
  name       text not null,
  -- Highest peak grade allowed in this category (null = open).
  max_grade  char(1) check (max_grade in ('A', 'B', 'C', 'D', 'E')),
  created_at timestamptz not null default now(),
  unique (event_id, name)
);

-- Rating after each rated event, per player and kind (drives peak grade over 12 months).
create table rating_history (
  id            uuid primary key default gen_random_uuid(),
  player_id     uuid not null references players (id) on delete cascade,
  kind          rating_kind not null,
  event_id      uuid not null references events (id) on delete cascade,
  rating_before double precision not null,
  rd_before     double precision not null,
  rating_after  double precision not null,
  rd_after      double precision not null,
  vol_after     double precision not null,
  rated_at      timestamptz not null default now(),
  unique (player_id, kind, event_id)
);
create index rating_history_player_idx on rating_history (player_id, kind, rated_at desc);

create table teams (
  id                uuid primary key default gen_random_uuid(),
  event_id          uuid not null references events (id) on delete cascade,
  category_id       uuid references categories (id) on delete set null,
  player1_id        uuid not null references players (id),
  player2_id        uuid not null references players (id),
  status            team_status not null default 'pending_payment',
  payment_status    payment_status not null default 'unpaid',
  razorpay_order_id text unique,
  seed              int,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (player1_id <> player2_id)
);
create index teams_event_idx on teams (event_id);

create table matches (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references events (id) on delete cascade,
  category_id uuid not null references categories (id) on delete cascade,
  stage       match_stage not null,
  group_label text,
  round       int not null default 1,
  position    int not null default 1,
  team1_id    uuid references teams (id),
  team2_id    uuid references teams (id),
  court       text,
  created_at  timestamptz not null default now(),
  check (team1_id is null or team2_id is null or team1_id <> team2_id)
);
create index matches_event_idx on matches (event_id);

-- Results are immutable: a correction inserts a new version. The latest version counts.
create table match_results (
  id             uuid primary key default gen_random_uuid(),
  match_id       uuid not null references matches (id) on delete cascade,
  version        int not null,
  -- [[team1, team2], ...] per game, e.g. [[21,17],[19,21],[21,15]].
  games          jsonb not null default '[]',
  outcome        match_outcome not null default 'completed',
  winner_team_id uuid not null references teams (id),
  recorded_by    uuid references players (id),
  note           text,
  created_at     timestamptz not null default now(),
  unique (match_id, version)
);

create view latest_match_results as
  select distinct on (match_id) * from match_results order by match_id, version desc;
