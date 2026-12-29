/**
 * The two forms the API stores: contentText is required because the channels,
 * search and the AI helper read plain text, contentHtml keeps the formatting.
 * Returns null when there is nothing to send.
 */
export function toMessageContent(editor: {
  getText(): string;
  getHTML(): string;
}): { contentText: string; contentHtml: string } | null {
  // The editor adds a blank line per nested block, so a list gives several.
  const contentText = editor.getText().replace(/\n{3,}/g, '\n\n').trim();
  return contentText ? { contentText, contentHtml: editor.getHTML() } : null;
}
