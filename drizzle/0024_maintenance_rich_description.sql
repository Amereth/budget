-- Maintenance descriptions become rich text HTML: escape the existing plain text and turn each line into a paragraph.
UPDATE `maintenance_event`
SET `description` = '<p>' || replace(
	replace(replace(replace(replace(`description`, char(13), ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
	char(10),
	'</p><p>'
) || '</p>';
