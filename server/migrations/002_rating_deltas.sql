-- Per-match rating changes (derived; rebuilt on every rating replay).
create table rating_match_deltas (
  match_id      uuid not null references matches (id) on delete cascade,
  player_id     uuid not null references players (id) on delete cascade,
  kind          rating_kind not null,
  event_id      uuid not null references events (id) on delete cascade,
  delta         double precision not null,
  primary key (match_id, player_id)
);
create index rating_match_deltas_player_idx on rating_match_deltas (player_id, event_id);

alter table events add column rated_at timestamptz;
