-- Whether a headline is printed on the cover. Off unless a person turns it on for the edition.
-- cover_line keeps the words typed for it; empty means the headline of the article the cover photo comes from.
ALTER TABLE mg_edition_front_matter
  ADD COLUMN cover_line_on TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = a headline is printed on the cover' AFTER cover_line;
