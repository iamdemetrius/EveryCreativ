-- Creative types (for the library filter) and a written description of each image (for "Make ads with AI").
ALTER TABLE ads ADD COLUMN IF NOT EXISTS types text NOT NULL DEFAULT '';        -- comma list, e.g. "comparison,chart"
ALTER TABLE ads ADD COLUMN IF NOT EXISTS image_notes text NOT NULL DEFAULT '';  -- what the image looks like and says
