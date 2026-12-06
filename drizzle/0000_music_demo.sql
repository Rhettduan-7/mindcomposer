CREATE TABLE music_demo (
  event TEXT PRIMARY KEY,
  reserved_ms INTEGER NOT NULL DEFAULT 0 CHECK (reserved_ms BETWEEN 0 AND 300000)
);
--> statement-breakpoint
INSERT INTO music_demo (event) VALUES ('neurohack-2026');
