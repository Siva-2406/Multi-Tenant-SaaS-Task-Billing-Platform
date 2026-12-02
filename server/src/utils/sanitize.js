import sanitizeHtml from 'sanitize-html';
export function cleanText(value) {
  return typeof value === 'string' ? sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} }).trim() : value;
}
export function cleanObject(input) {
  if (Array.isArray(input)) return input.map(cleanObject);
  if (input && typeof input === 'object' && !(input instanceof Date)) {
    const output = {};
    for (const [key, value] of Object.entries(input)) {
      if (key.startsWith('$') || key.includes('.')) continue;
      output[key] = cleanObject(value);
    }
    return output;
  }
  return cleanText(input);
}
