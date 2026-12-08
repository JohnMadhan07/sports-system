-- Day 3: event details and who entered a team.
alter table events add column description text;
alter table teams add column entered_by uuid references players (id);
create index teams_player1_idx on teams (player1_id);
create index teams_player2_idx on teams (player2_id);
