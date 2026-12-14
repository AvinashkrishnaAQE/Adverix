-- Each breached attack points at the finding it created or was counted against ("seen again").
ALTER TABLE attacks ADD COLUMN finding_id uuid REFERENCES findings (id);
CREATE INDEX attacks_finding_idx ON attacks (finding_id);
