-- Scoring format per category, separately for the group stage and the knockouts.
alter table categories add column scoring jsonb not null default
  '{"group": {"points": 21, "deuce": true, "games": 3}, "knockout": {"points": 21, "deuce": true, "games": 3}}';
