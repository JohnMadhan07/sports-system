-- Day 5: draw lookups by category, and each team's place in its group (its seed order there).
create index matches_category_idx on matches (category_id, stage, round, position);
alter table teams add column draw_group text;
alter table teams add column draw_position int;
