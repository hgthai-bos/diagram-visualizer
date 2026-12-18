CREATE INDEX recent_by_owner ON diagram_revisions(owner, saved DESC, diagram);
