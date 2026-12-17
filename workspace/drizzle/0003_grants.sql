CREATE TABLE diagram_grants (
  owner TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  expires INTEGER NOT NULL,
  graph TEXT NOT NULL,
  PRIMARY KEY (owner, grant_id)
) WITHOUT ROWID;
