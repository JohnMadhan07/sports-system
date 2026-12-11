-- Live event day: courts, first-match time, and match timing + in-progress score.
alter table events add column courts int not null default 4 check (courts between 1 and 30);
-- First match time on starts_on, venue local time (Asia/Kolkata). Null = not announced.
alter table events add column start_time time;
alter table matches add column started_at timestamptz;
alter table matches add column finished_at timestamptz;
-- In-progress score [[team1, team2], ...] while the match is on court; cleared when the result is saved.
alter table matches add column live_games jsonb;
alter table matches add column live_updated_at timestamptz;
create index matches_live_idx on matches (event_id) where started_at is not null;
