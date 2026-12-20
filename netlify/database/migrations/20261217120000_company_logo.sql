-- Profile picture shown in the Facebook/Instagram post previews: a site path like /logos/notion.png or an https URL.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS logo text;
