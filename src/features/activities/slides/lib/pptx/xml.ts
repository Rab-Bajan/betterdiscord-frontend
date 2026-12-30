/** Small DOM helpers. Matching is by local name, so Transitional and Strict files read the same. */

export const kids = (el: Element | undefined, ...names: string[]): Element[] =>
  el ? [...el.children].filter((c) => !names.length || names.includes(c.localName)) : [];

/** Follows a path of child names. */
export const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
  path.reduce<Element | undefined>((at, name) => kids(at, name)[0], el);

export const attr = (el: Element | undefined, name: string): string | undefined => el?.getAttribute(name) ?? undefined;

export const num = (el: Element | undefined, name: string): number | undefined => {
  const value = Number.parseFloat(attr(el, name) ?? '');
  return Number.isFinite(value) ? value : undefined;
};

export const flag = (el: Element | undefined, name: string): boolean | undefined => {
  const value = attr(el, name);
  return value === undefined ? undefined : value === '1' || value === 'true' || value === 'on';
};

/** All descendants with that local name. */
export const all = (root: Document | Element, name: string): Element[] => [...root.getElementsByTagNameNS('*', name)];

/** An `r:id`-like attribute (`r:embed`, `r:link`, …). */
export const relAttr = (el: Element | undefined, name = 'id'): string | undefined =>
  [...(el?.attributes ?? [])].find((a) => a.localName === name && a.namespaceURI?.endsWith('/relationships'))?.value;

/** The namespaces of the file's own flavour. */
export function namespaces(root: Element): { p: string; a: string; r: string } {
  const base = root.namespaceURI?.startsWith('http://purl.oclc.org/')
    ? ['http://purl.oclc.org/ooxml/', '']
    : ['http://schemas.openxmlformats.org/', '2006/'];
  const at = (kind: string, name: string) => `${base[0]}${kind}/${base[1]}${name}`;
  return { p: at('presentationml', 'main'), a: at('drawingml', 'main'), r: at('officeDocument', 'relationships') };
}

/** Text that may stand in XML 1.0; anything else would make PowerPoint refuse the file. */
export const xmlText = (text: string): string =>
  // eslint-disable-next-line no-control-regex
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Surrogate}/gu, '');

export const xmlAttr = (text: string): string =>
  xmlText(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
