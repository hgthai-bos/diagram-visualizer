CREATE TABLE diagram_revisions (
  owner TEXT NOT NULL,
  diagram TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version >= 0),
  revision TEXT NOT NULL,
  title TEXT NOT NULL,
  saved INTEGER NOT NULL,
  document TEXT NOT NULL,
  PRIMARY KEY (owner, diagram, version)
) WITHOUT ROWID;
