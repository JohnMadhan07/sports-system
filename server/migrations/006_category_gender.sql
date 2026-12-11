-- Doubles categories can be men's, women's or open (null). Mixed is always one man + one woman.
alter table categories add column gender gender;
alter table categories add constraint categories_gender_doubles_only check (gender is null or kind = 'doubles');
