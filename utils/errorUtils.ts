export function sanitizeServerError(message?: string | null, maxLength = 280) {
  if (!message) return "";
  const stripped = message.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!stripped) return message.trim();
  return stripped.length <= maxLength
    ? stripped
    : `${stripped.slice(0, maxLength - 1)}…`;
}
