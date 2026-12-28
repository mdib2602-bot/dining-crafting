export type TextLike = { nodeValue: string | null };

const origTextMap = new WeakMap<TextLike, string>();
const writtenTrMap = new WeakMap<TextLike, string>();

export function applyTrToTextNode(textNode: TextLike, translate: (text: string) => string): void {
  const cur = textNode.nodeValue ?? '';
  const lastWritten = writtenTrMap.get(textNode);
  if (cur === lastWritten) return;
  const next = translate(cur);
  if (next !== cur) {
    origTextMap.set(textNode, cur);
    writtenTrMap.set(textNode, next);
    textNode.nodeValue = next;
  } else {
    origTextMap.delete(textNode);
    writtenTrMap.delete(textNode);
  }
}

export function restoreEnTextNode(textNode: TextLike): void {
  const orig = origTextMap.get(textNode);
  const written = writtenTrMap.get(textNode);
  if (orig !== undefined && written !== undefined && textNode.nodeValue === written) {
    textNode.nodeValue = orig;
  }
  origTextMap.delete(textNode);
  writtenTrMap.delete(textNode);
}
