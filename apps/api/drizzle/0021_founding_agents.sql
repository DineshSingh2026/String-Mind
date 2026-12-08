-- Rename the platform's course agents ("masters") to Founding Agents in user-visible names and descriptions.
UPDATE "agents" SET "name" = regexp_replace("name", '\s*Master$', ' Founding Agent'), "updated_at" = now()
WHERE "permissions" ? 'master' AND "name" ~ '\sMaster$';--> statement-breakpoint
UPDATE "agents" SET "description" = replace(replace("description", 'Hue Mind master course:', 'Hue Mind course:'), 'trains with the master,', 'trains with the Founding Agent,')
WHERE "permissions" ? 'master';
