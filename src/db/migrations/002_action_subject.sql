alter table revocation_actions
  add column subject text not null default '',
  add column meta jsonb not null default '{}';
