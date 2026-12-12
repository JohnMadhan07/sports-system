-- Scorers: people the organiser lets keep the score of matches on court for one event.
-- Keyed by phone so a scorer can be added before they have signed in; they sign in with that number.
create table event_scorers (
  event_id uuid not null references events(id) on delete cascade,
  phone text not null,
  added_by uuid references players(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (event_id, phone)
);
create index event_scorers_phone_idx on event_scorers (phone);
