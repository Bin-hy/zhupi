ALTER TABLE sites ADD COLUMN enabled_kinds TEXT NOT NULL DEFAULT '["note","question","suggestion","correction","praise"]';
ALTER TABLE sites ADD COLUMN element_annotations INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sites ADD COLUMN preset_tags TEXT NOT NULL DEFAULT '[]';
ALTER TABLE annotations ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';
