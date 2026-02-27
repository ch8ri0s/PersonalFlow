/**
 * Extract [[Display Name]] patterns from note content.
 * Does NOT match inside fenced code blocks or inline code.
 */
export function extractWikiLinks(content: string): string[] {
  const names: string[] = [];

  // Remove fenced code blocks
  const withoutFenced = content.replace(/```[\s\S]*?```/g, '');
  // Remove inline code
  const withoutCode = withoutFenced.replace(/`[^`]*`/g, '');

  const regex = /\[\[([^\]]+)\]\]/g;
  let match;
  while ((match = regex.exec(withoutCode)) !== null) {
    const name = match[1].trim();
    if (name) {
      names.push(name);
    }
  }

  return names;
}
