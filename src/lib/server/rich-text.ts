import sanitizeHtml from 'sanitize-html';

import { isMaintenanceImagePath } from '$lib/maintenance-images';

export const MAX_RICH_TEXT_LENGTH = 20_000;

const sanitizeOptions: sanitizeHtml.IOptions = {
	allowedTags: ['p', 'br', 'strong', 'em', 's', 'u', 'code', 'a', 'ul', 'ol', 'li', 'img'],
	allowedAttributes: {
		a: ['href', 'target', 'rel'],
		img: ['src', 'alt']
	},
	allowedSchemes: ['http', 'https', 'mailto', 'tel'],
	// Images may only point at photos uploaded to this app, never at other hosts.
	allowedSchemesByTag: { img: [] },
	allowProtocolRelative: false,
	transformTags: {
		b: 'strong',
		i: 'em',
		strike: 's',
		del: 's',
		a: (tagName, attribs) => ({
			tagName,
			attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer nofollow' }
		})
	},
	exclusiveFilter: (frame) => frame.tag === 'img' && !isMaintenanceImagePath(frame.attribs.src ?? '')
};

/** Returns an empty string when the input has neither text nor images. */
export function sanitizeRichText(html: string) {
	// The editor always keeps an empty paragraph after a trailing photo.
	const sanitized = sanitizeHtml(html, sanitizeOptions)
		.trim()
		.replace(/(?:<p>(?:\s|<br \/>)*<\/p>)+$/, '');
	const hasContent = richTextToPlainText(sanitized) !== '' || sanitized.includes('<img');
	return hasContent ? sanitized : '';
}

export function richTextToPlainText(html: string) {
	// Keep words from neighbouring blocks apart once the tags are gone.
	const spaced = html.replace(/<(?:br|\/p|\/li)\b[^>]*>/gi, '$& ');
	return sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&amp;/g, '&')
		.replace(/\s+/g, ' ')
		.trim();
}
