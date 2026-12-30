// @vitest-environment jsdom
// parsePptx / composeSlides / exportPptx on a small deck built here with fflate.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { composeSlides, exportPptx, parsePptx } from '../../../../src/features/activities/slides/lib/pptx';
import { alignText, editRuns } from '../../../../src/features/activities/slides/lib/pptx/text';
import { sectionOf } from '../../../../src/features/activities/slides/lib/pptx/export';
import { applyOp, initialState, type DeckState, type Op } from '../../../../src/features/activities/slides/lib/ops';

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const rels = (...list: [type: string, target: string, external?: boolean][]) =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([type, target, external], i) =>
    `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
const xfrm = (x: number, y: number, w: number, h: number, extra = '') => `<a:xfrm${extra}><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`;
const sp = (id: number, ph: string, spPr: string, text: string, tail = '') =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="s"/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr>${spPr}</p:spPr>${tail}<p:txBody>${text}</p:txBody></p:sp>`;
const page = (tag: string, shapes: string, { bg = '', tail = '', attrs = '' } = {}) =>
  `<p:${tag} ${NS}${attrs}><p:cSld>${bg}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree></p:cSld>${tail}</p:${tag}>`;
const pic = (id: number, blip: string) =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="k"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip ${blip}/></p:blipFill><p:spPr>${xfrm(1, 2, 3, 4)}</p:spPr></p:pic>`;
const frame = (id: number, uri: string, body = '') =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="g"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="200" cy="100"/></p:xfrm><a:graphic><a:graphicData uri="${uri}">${body}</a:graphicData></a:graphic></p:graphicFrame>`;
const cell = (text: string, attrs = '') => `<a:tc${attrs}><a:txBody><a:bodyPr/><a:p><a:r><a:t>${text}</a:t></a:r></a:p></a:txBody></a:tc>`;

const LIST = '<a:bodyPr><a:normAutofit fontScale="50000"/></a:bodyPr><a:lstStyle/>'
  + '<a:p><a:r><a:rPr b="1"/><a:t>egy</a:t></a:r><a:r><a:t> kettő</a:t></a:r></a:p>'
  + '<a:p><a:pPr lvl="1" algn="r"/><a:r><a:rPr sz="1200" i="1"/><a:t>al</a:t></a:r><a:br/><a:r><a:t>sor</a:t></a:r></a:p>'
  + '<a:p><a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>első</a:t></a:r></a:p>'
  + '<a:p><a:endParaRPr sz="1000"/></a:p>';

function files(): Record<string, string | Uint8Array> {
  return {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + [1, 2, 3].map((n) => `<Override PartName="/ppt/slides/slide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')
      + '<Override PartName="/ppt/notesSlides/notesSlide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/></Types>',
    '_rels/.rels': rels(['officeDocument', 'ppt/presentation.xml']),
    'ppt/presentation.xml': `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/><p:sldId id="260" r:id="rId4"/></p:sldIdLst><p:sldSz cx="9000" cy="6000"/><p:notesSz cx="1" cy="1"/>`
      + '<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><s:sectionLst xmlns:s="http://schemas.microsoft.com/office/powerpoint/2010/main"><s:section name="A" id="{1}"><s:sldIdLst><s:sldId id="256"/></s:sldIdLst></s:section><s:section name="B" id="{2}"><s:sldIdLst><s:sldId id="257"/><s:sldId id="260"/></s:sldIdLst></s:section></s:sectionLst></p:ext></p:extLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': rels(['slideMaster', 'slideMasters/slideMaster1.xml'], ['slide', 'slides/slide1.xml'], ['slide', 'slides/slide2.xml'], ['slide', '/ppt/slides/slide3.xml']),
    'ppt/theme/theme1.xml': '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:clrScheme name="t"><a:dk1><a:sysClr val="windowText" lastClr="111111"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:accent1><a:srgbClr val="4080C0"/></a:accent1><a:hlink><a:srgbClr val="0000EE"/></a:hlink></a:clrScheme>'
      + '<a:fontScheme name="t"><a:majorFont><a:latin typeface="Georgia"/></a:majorFont><a:minorFont><a:latin typeface="Verdana"/></a:minorFont></a:fontScheme>'
      + '<a:fmtScheme name="t"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst/><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>',
    'ppt/slideMasters/slideMaster1.xml': page('sldMaster',
      sp(2, '<p:ph type="title"/>', xfrm(10, 20, 300, 40), '<a:bodyPr anchor="ctr"/><a:lstStyle/><a:p/>')
      + sp(3, '<p:ph type="body" idx="1"/>', xfrm(10, 100, 500, 400), '<a:bodyPr/><a:lstStyle/><a:p/>')
      + sp(9, '', `${xfrm(0, 0, 9000, 5)}<a:prstGeom prst="rect"/><a:solidFill><a:schemeClr val="accent1"/></a:solidFill>`, '<a:bodyPr/><a:p/>'),
      { bg: '<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>',
        tail: '<p:clrMap bg1="lt1" tx1="dk1" accent1="accent1" hlink="hlink"/><p:txStyles><p:titleStyle><a:lvl1pPr algn="ctr"><a:buNone/><a:defRPr sz="4400"><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:buChar char="•"/><a:defRPr sz="3200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:lvl1pPr><a:lvl2pPr><a:buFont typeface="Wingdings"/><a:buChar char="§"/><a:defRPr sz="2800"/></a:lvl2pPr></p:bodyStyle></p:txStyles>' }),
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels(['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml'], ['slideLayout', '../slideLayouts/slideLayout2.xml']),
    'ppt/slideLayouts/slideLayout1.xml': page('sldLayout', sp(4, '<p:ph type="body" idx="7"/>', xfrm(50, 60, 700, 800), '<a:bodyPr/><a:lstStyle/><a:p/>')),
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels(['slideMaster', '../slideMasters/slideMaster1.xml']),
    'ppt/slideLayouts/slideLayout2.xml': page('sldLayout', '', { attrs: ' type="blank"' }),
    'ppt/slideLayouts/_rels/slideLayout2.xml.rels': rels(['slideMaster', '../slideMasters/slideMaster1.xml']),
    'ppt/slides/slide1.xml': page('sld',
      sp(2, '<p:ph type="title"/>', '', '<a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Cím</a:t></a:r></a:p>') + sp(3, '<p:ph idx="7"/>', '', LIST),
      { tail: '<p:timing><p:tnLst><p:par><p:cTn id="1"><p:childTnLst><p:set><p:cBhvr><p:cTn id="2"/><p:tgtEl><p:spTgt spid="3"/></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>' }),
    'ppt/slides/_rels/slide1.xml.rels': rels(['slideLayout', '../slideLayouts/slideLayout1.xml'], ['notesSlide', '../notesSlides/notesSlide1.xml']),
    'ppt/notesSlides/notesSlide1.xml': page('notes', ''),
    'ppt/notesSlides/_rels/notesSlide1.xml.rels': rels(['slide', '../slides/slide1.xml']),
    'ppt/slides/slide2.xml': page('sld',
      `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="20" name="g"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="1000" y="1000"/><a:ext cx="2000" cy="1000"/><a:chOff x="0" y="0"/><a:chExt cx="1000" cy="1000"/></a:xfrm></p:grpSpPr>${sp(21, '', `${xfrm(100, 100, 200, 300)}<a:prstGeom prst="ellipse"/>`, '<a:bodyPr/><a:p/>', '<p:style><a:lnRef idx="0"/><a:fillRef idx="1"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="0"/><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></p:style>')}</p:grpSp>`
      + pic(30, 'r:embed="rId2"') + pic(31, 'r:embed="rId3"') + pic(32, 'r:link="rId4"')
      + frame(40, 'http://schemas.openxmlformats.org/drawingml/2006/chart')
      + frame(41, 'http://schemas.openxmlformats.org/drawingml/2006/table', `<a:tbl><a:tblGrid><a:gridCol w="100"/><a:gridCol w="100"/></a:tblGrid><a:tr h="100">${cell('a', ' gridSpan="2"')}${cell('x', ' hMerge="1"')}</a:tr></a:tbl>`)
      + sp(30, '', xfrm(5, 5, 5, 5), '<a:bodyPr/><a:p><a:r><a:rPr><a:hlinkClick r:id="rId5"/></a:rPr><a:t>ugrás</a:t></a:r></a:p>'),
      { bg: '<p:bg><p:bgPr><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"><a:alpha val="50000"/></a:srgbClr></a:gs></a:gsLst><a:lin ang="5400000"/></a:gradFill></p:bgPr></p:bg>' }),
    'ppt/slides/_rels/slide2.xml.rels': rels(['slideLayout', '../slideLayouts/slideLayout2.xml'], ['image', '../media/image1.png'], ['image', '../media/image2.png'], ['image', 'http://evil.example/x.png', true], ['slide', 'slide1.xml']),
    'ppt/media/image1.png': PNG,
    'ppt/media/image2.png': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'ppt/slides/slide3.xml': page('sld', sp(2, '', xfrm(0, 0, 9, 9), '<a:bodyPr/><a:p><a:fld id="{1}" type="slidenum"><a:t>‹#›</a:t></a:fld></a:p>')),
    'ppt/slides/_rels/slide3.xml.rels': rels(['slideLayout', '../slideLayouts/slideLayout2.xml'])
  };
}
const zip = (f = files()) => zipSync(Object.fromEntries(Object.entries(f).map(([n, v]) => [n, typeof v === 'string' ? strToU8(v) : v])));
const noImage = async (): Promise<Uint8Array> => { throw new Error('unexpected'); };
const run = (...ops: Op[]): DeckState => ops.reduce((s, op) => {
  const next = applyOp(s, op);
  if (!next) throw new Error('op refused');
  return next;
}, initialState(['s256', 's257', 's260']));
const save = async (state: DeckState, load = noImage) => {
  const bytes = await exportPptx(zip(), state, load);
  const parts = unzipSync(bytes);
  return { bytes, parts, text: (name: string) => strFromU8(parts[name]!) };
};
const texts = (slide: { shapes: { paragraphs?: { runs: { text: string }[] }[] }[] }) =>
  slide.shapes.flatMap((s) => (s.paragraphs ?? []).map((p) => p.runs.map((r) => r.text).join(''))).filter(Boolean);

let made: Blob[] = [];
const revoked = vi.fn();
beforeEach(() => {
  made = [];
  revoked.mockClear();
  vi.stubGlobal('URL', { createObjectURL: (b: Blob) => `blob:${made.push(b)}`, revokeObjectURL: revoked });
});
afterEach(() => vi.unstubAllGlobals());

describe('parsePptx', () => {
  it('resolves placeholders through layout, master and theme', async () => {
    const { deck } = await parsePptx(zip());
    expect(deck).toMatchObject({ width: 9000, height: 6000 });
    expect(deck.slides.map((s) => s.id)).toEqual(['s256', 's257', 's260']);
    const [line, title, body] = deck.slides[0]!.shapes;
    expect(deck.slides[0]!.background).toBe('#ffffff');
    expect(line).toMatchObject({ locked: true, fill: '#4080c0', w: 9000 });
    expect(title).toMatchObject({ id: 'p2', x: 10, y: 20, w: 300, h: 40, anchor: 'middle' });
    expect(title!.paragraphs![0]).toMatchObject({ align: 'center', runs: [{ text: 'Cím', size: 44, font: 'Georgia', color: '#111111' }] });
    // idx picks the layout placeholder, not the master's; fontScale halves the sizes
    expect(body).toMatchObject({ id: 'p3', x: 50, y: 60, w: 700, h: 800, anchor: 'top' });
    expect(body!.paragraphs).toMatchObject([
      { bullet: '•', runs: [{ text: 'egy', bold: true, size: 16, font: 'Verdana' }, { text: ' kettő', size: 16 }] },
      { bullet: '▪', level: 1, align: 'right', runs: [{ text: 'al', size: 6, italic: true }, { text: '\n' }, { text: 'sor', size: 14 }] },
      { bullet: '1.' },
      { runs: [{ text: '', size: 5 }] }
    ]);
    expect(body!.paragraphs![3]!.bullet).toBeUndefined();
  });

  it('reads groups, theme styles, pictures, tables and placeholders for the rest', async () => {
    const { deck, dispose } = await parsePptx(zip());
    const slide = deck.slides[1]!;
    const shapes = slide.shapes.filter((s) => !s.locked);
    expect(slide.background).toBe('linear-gradient(180deg, #ff0000 0%, rgba(0, 0, 255, 0.5) 100%)');
    expect(shapes[0]).toMatchObject({ id: 'p21', x: 1200, y: 1100, w: 400, h: 300, geometry: 'ellipse', fill: '#4080c0' });
    expect(shapes[0]!.paragraphs![0]!.runs[0]!.color).toBe('#ffffff');
    expect(shapes.slice(1, 6).map((s) => [s.kind, s.label])).toEqual([
      ['image', undefined], ['unsupported', 'Kép (nem támogatott formátum)'], ['unsupported', 'Külső kép'], ['unsupported', 'Diagram'], ['table', undefined]
    ]);
    expect(shapes[5]!.rows).toEqual([['a', '']]);
    // a repeated cNvPr id gets a free number
    expect(new Set(shapes.map((s) => s.id)).size).toBe(shapes.length);
    // only the real PNG became a blob, whatever the other part is called
    expect(made.map((b) => b.type)).toEqual(['image/png']);
    dispose();
    expect(revoked).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['not a zip', () => strToU8('hello')],
    ['no presentation', () => zipSync({ 'a.xml': strToU8('<a/>') })],
    ['a DTD', () => zip({ ...files(), 'ppt/slides/slide1.xml': '<!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>' })],
    ['a missing slide', () => { const { 'ppt/slides/slide2.xml': _gone, ...rest } = files(); return zip(rest); }],
    ['broken XML', () => zip({ ...files(), 'ppt/slides/slide1.xml': '<p:sld' })]
  ])('refuses %s in Hungarian', async (_name, make) => {
    await expect(parsePptx(make())).rejects.toThrow(/fájl|bemutató/);
  });

  describe('limits', () => {
    const MB = 2 ** 20;
    const TOO_LARGE = 'túl nagy vagy túl összetett';
    const withSlide = (shapes: string) => zip({ ...files(), 'ppt/slides/slide1.xml': page('sld', shapes) });
    const box = (id: number, text = '<a:p/>') => sp(id, '', '', `<a:bodyPr/>${text}`);
    const many = (n: number, make: (i: number) => string) => Array.from({ length: n }, (_, i) => make(i)).join('');
    const table = (id: number, cells: number) =>
      frame(id, 'http://schemas.openxmlformats.org/drawingml/2006/table', `<a:tbl><a:tblGrid/><a:tr h="1">${cell('x').repeat(cells)}</a:tr></a:tbl>`);
    /** Rewrites the declared unpacked size of one entry in both zip headers. */
    const declare = (bytes: Uint8Array, name: string, size: number) => {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
      const text = strFromU8(bytes, true);
      for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
        if (at >= 46 && view.getUint32(at - 46, true) === 0x02014b50) view.setUint32(at - 46 + 24, size, true);
        else if (at >= 30 && view.getUint32(at - 30, true) === 0x04034b50) view.setUint32(at - 30 + 22, size, true);
      }
      return bytes;
    };

    it.each<[string, () => Uint8Array]>([
      ['a huge XML part', () => zip({ ...files(), 'ppt/bomb.xml': new Uint8Array(8 * MB + 1) })],
      ['too much XML in all', () => zip({ ...files(), ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`ppt/b${n}.xml`, new Uint8Array(7 * MB)])) })],
      ['too much unpacked data, also in parts it would not read', () => declare(zip({ ...files(), 'ppt/media/v.mp4': new Uint8Array(9) }), 'ppt/media/v.mp4', 201 * MB)],
      ['too many entries', () => zip({ ...files(), ...Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [`x/${i}`, ''])) })],
      ['too many shapes on a slide', () => withSlide(many(2001, (i) => box(i + 2)))],
      ['too many table cells on a slide', () => withSlide(table(2, 1600) + table(3, 1600))],
      ['a part made of tiny tags', () => withSlide('<p:x/>'.repeat(200_001))],
      ['too much text in all', () => withSlide(box(2, '<a:p><a:r><a:t>x</a:t></a:r></a:p>'.repeat(30_001)))]
    ])('refuses %s', async (_name, make) => {
      await expect(parsePptx(make())).rejects.toThrow(TOO_LARGE);
    });

    it('stops an entry that unpacks to more than it declares', async () => {
      const packed = zip({ ...files(), 'ppt/lie.xml': new Uint8Array(100 * MB) });
      const start = performance.now();
      await expect(parsePptx(declare(packed, 'ppt/lie.xml', 100))).rejects.toThrow(TOO_LARGE);
      expect(performance.now() - start).toBeLessThan(1000);
      await expect(parsePptx(declare(zip(), 'ppt/slides/slide1.xml', 90_000))).rejects.toThrow('sérült');
    });

    it('gives up after too much work', async () => {
      let now = 0;
      const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 4000));
      try {
        await expect(parsePptx(zip())).rejects.toThrow(TOO_LARGE);
      } finally {
        clock.mockRestore();
      }
    });

    it('opens a busy but real-sized slide, and an entry packed in many steps', async () => {
      const noise = Uint8Array.from({ length: 300_000 }, (_, i) => PNG[i] ?? (i * i * 31 + (i >> 3)) % 251);
      const { deck } = await parsePptx(zip({ ...files(), 'ppt/media/image1.png': noise, 'ppt/slides/slide1.xml': page('sld', many(300, (i) => box(i + 2)) + table(900, 400)) }));
      expect(deck.slides[0]!.shapes.filter((s) => !s.locked)).toHaveLength(301);
      expect(made[0]!.size).toBe(300_000);
    });
  });
});

describe('alignText', () => {
  it('keeps unchanged paragraphs and soft breaks', () => {
    expect(alignText(['a', 'b\nc', 'd'], ['a', 'b', 'c', 'd'])).toEqual([0, 1, 2].map((from) => ({ text: ['a', 'b\nc', 'd'][from], from, same: true })));
    expect(alignText(['a', 'b\nc'], ['a', 'b', 'C'])[1]).toEqual({ text: 'b\nC', from: 1, same: false });
    expect(alignText(['a', 'b'], ['a', 'új', 'b'])).toEqual([{ text: 'a', from: 0, same: true }, { text: 'új', from: 0, same: false, loose: true }, { text: 'b', from: 1, same: true }]);
    expect(alignText(['a', 'b'], ['b'])).toEqual([{ text: 'b', from: 1, same: true }]);
    expect(alignText(['a'], [])).toEqual([{ text: '', from: 0, same: false }]);
  });
});

describe('editRuns', () => {
  const runs = [{ text: 'Fontos', link: true }, { text: ': ' }, { text: 'kövér' }, { text: ' vég' }];
  const edit = (next: string, loose?: boolean) => editRuns(runs, next, loose).map((p) => `${p.from}${p.text}`);
  it('keeps the runs around an edit', () => {
    expect(edit('Fontos: kövér, vég')).toEqual(['0Fontos', '1: ', '2kövér,', '3 vég']);
    expect(edit('Fontos: kvér vég')).toEqual(['0Fontos', '1: ', '2kvér', '3 vég']);
    expect(edit('Fontos: vég')).toEqual(['0Fontos', '1: ', '3vég']);
  });
  it('does not spread a link', () => {
    expect(edit('Fontos!: kövér vég')).toEqual(['0Fontos', '1!: ', '2kövér', '3 vég']);
    expect(edit('Egészen új')).toEqual(['1Egészen új']);
  });
  it('needs a real match for a paragraph that may be new', () => {
    expect(edit('Fa meg még valami vég', true)).toEqual(['1Fa meg még valami vég']);
    expect(edit('kövér vég', true)).toEqual(['2kövér', '3 vég']);
  });
  it('empties, fills and never splits an emoji', () => {
    expect(edit('')).toEqual(['1']);
    expect(editRuns([], 'x')).toEqual([{ text: 'x', from: 0 }]);
    expect(editRuns([{ text: 'a😀' }, { text: 'b' }], 'a😁b')).toEqual([{ text: 'a😁', from: 0 }, { text: 'b', from: 1 }]);
  });
});

describe('sectionOf', () => {
  it('gives a moved or new slide the section it lands in', () => {
    expect(sectionOf([1, 0, 0, 1, 1])).toEqual([0, 0, 0, 1, 1]); // the last one moved to the front
    expect(sectionOf([0, 1, 1, 0])).toEqual([0, 1, 1, 1]);
    expect(sectionOf([undefined, 0, undefined, 1, 2])).toEqual([0, 0, 0, 1, 2]);
    expect(sectionOf([undefined])).toEqual([0]);
  });
});

describe('composeSlides', () => {
  it('applies patches, renumbers and follows the slide order', async () => {
    const { deck } = await parsePptx(zip());
    const state = run(
      { type: 'patch', slideId: 's256', shapeId: 'p3', patch: { x: 1, text: ['egy kettő', 'al', 'sor', 'első', 'második'], style: { color: '#00ff00' } } },
      { type: 'patch', slideId: 's256', shapeId: 'p2', patch: { deleted: true } },
      { type: 'addSlide', id: 'n-copy', index: 0, copyFrom: 's256' },
      { type: 'addSlide', id: 'n-blank', index: 1 },
      { type: 'addShape', slideId: 'n-blank', shape: { id: 'a-pict', kind: 'image', src: '/uploads/a.png' }, patch: { x: 3 } }
    );
    const slides = composeSlides(deck, state);
    expect(slides.map((s) => s.id)).toEqual(['n-copy', 'n-blank', 's256', 's257', 's260']);
    const body = slides[0]!.shapes.filter((s) => !s.locked);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ x: 1, y: 60 });
    expect(body[0]!.paragraphs!.map((p) => [p.bullet, p.runs.length])).toEqual([['•', 2], ['▪', 3], ['1.', 1], ['•', 1]]);
    expect(body[0]!.paragraphs!.every((p) => p.runs.every((r) => r.color === '#00ff00'))).toBe(true);
    expect(slides[1]!.shapes.at(-1)).toMatchObject({ id: 'a-pict', imageUrl: '/uploads/a.png', x: 3 });
    expect(slides[3]).toBe(deck.slides[1]);
    expect(texts(slides[4]!)).toEqual(['5']);
    expect(texts(deck.slides[2]!)).toEqual(['3']);
  });
});

describe('exportPptx', () => {
  it('leaves every part alone when nothing changed', async () => {
    const { parts } = await save(run());
    const before = unzipSync(zip());
    expect(Object.keys(parts)).toEqual(Object.keys(before));
    for (const name of Object.keys(before)) expect(strFromU8(parts[name]!), name).toBe(strFromU8(before[name]!));
  });

  it('keeps runs of unchanged paragraphs and gives an inherited placeholder its own xfrm', async () => {
    const { text, parts } = await save(run({ type: 'patch', slideId: 's256', shapeId: 'p3', patch: { x: 99, text: ['egy kettő', 'AL & <b>\u0001', 'sor', 'első', ''], style: { size: 20, color: '#abcdef' } } }));
    const xml = text('ppt/slides/slide1.xml');
    expect(xml).toContain('<p:spPr><a:xfrm><a:off x="99" y="60"/><a:ext cx="700" cy="800"/></a:xfrm></p:spPr>');
    const rPr = (attrs: string) => `<a:rPr ${attrs}><a:solidFill><a:srgbClr val="ABCDEF"/></a:solidFill></a:rPr>`;
    expect(xml).toContain(`<a:p><a:r>${rPr('b="1" sz="2000"')}<a:t>egy</a:t></a:r><a:r>${rPr('sz="2000"')}<a:t> kettő</a:t></a:r></a:p>`);
    expect(xml).toContain(`<a:p><a:pPr lvl="1" algn="r"/><a:r>${rPr('sz="2000" i="1"')}<a:t>AL &amp; &lt;b&gt;</a:t></a:r><a:br>${rPr('sz="2000"')}</a:br><a:r>${rPr('sz="2000"')}<a:t>sor</a:t></a:r></a:p>`);
    expect(xml).toContain('<a:normAutofit/>');
    expect(strFromU8(parts['ppt/slides/slide2.xml']!)).toBe(files()['ppt/slides/slide2.xml']);
  });

  it('shows and saves the same runs after an edit inside a paragraph', async () => {
    const state = run({ type: 'patch', slideId: 's256', shapeId: 'p3', patch: { text: ['egy, kettő', 'al', 'sorok', 'első', ''] } },
      { type: 'patch', slideId: 's257', shapeId: 'p42', patch: { text: ['Ez ugrás'] } });
    const { bytes, text } = await save(state);
    const look = (deck: Awaited<ReturnType<typeof parsePptx>>['deck'], slides = deck.slides) => slides.slice(0, 2).map((s) =>
      s.shapes.flatMap((x) => (x.paragraphs ?? []).map((p) => p.runs.map((r) => [r.text, r.bold, r.italic, r.size, r.underline, r.color]))));
    const before = (await parsePptx(zip())).deck;
    const shown = look(before, composeSlides(before, state));
    expect(shown[0]).toContainEqual([['egy,', true, undefined, 16, undefined, '#111111'], [' kettő', undefined, undefined, 16, undefined, '#111111']]);
    expect(look((await parsePptx(bytes)).deck)).toEqual(shown);
    expect(text('ppt/slides/slide1.xml')).toContain('<a:r><a:rPr b="1"/><a:t>egy,</a:t></a:r><a:r><a:t> kettő</a:t></a:r>');
  });

  describe('equations', () => {
    const math = (name: string) => `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" Requires="a14"><a14:m><m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:r><m:t>${name}</m:t></m:r></m:oMath></a14:m></mc:Choice><mc:Fallback><a:r><a:t>kép</a:t></a:r></mc:Fallback></mc:AlternateContent>`;
    const r = (text: string) => `<a:r><a:t>${text}</a:t></a:r>`;
    const source = zip({ ...files(), 'ppt/slides/slide3.xml': page('sld', sp(2, '', '', `<a:bodyPr/><a:p>${r('Ha ')}${math('E1')}${r(' akkor')}</a:p><a:p>${math('E2')}</a:p>`)) });
    /** The paragraphs after an edit: texts and equations in order. */
    const edit = async (text: string[], style = {}) => {
      const out = await exportPptx(source, run({ type: 'patch', slideId: 's260', shapeId: 'p2', patch: { text, style } }), noImage);
      const doc = new DOMParser().parseFromString(strFromU8(unzipSync(out)['ppt/slides/slide3.xml']!), 'application/xml');
      return [...doc.getElementsByTagName('a:p')].map((p) => [...p.children].map((c) =>
        c.localName === 'AlternateContent' ? `<${c.getElementsByTagName('m:t')[0]!.textContent}${c.getElementsByTagName('mc:Fallback').length ? '' : '!'}>` : c.textContent).filter(Boolean));
    };
    it('stay in place when the text around them changes', async () => {
      expect(texts((await parsePptx(source)).deck.slides[2]!)).toEqual(['Ha \ufffc akkor', '\ufffc']);
      expect(await edit(['Hogyha \ufffc, akkor', '\ufffc'], { bold: true })).toEqual([['Hogyha ', '<E1>', ',', ' akkor'], ['<E2>']]);
      expect(await edit(['Ha \ufffc akkor', '\ufffc és'])).toEqual([['Ha ', '<E1>', ' akkor'], ['<E2>', ' és']]);
    });
    it('follow their paragraph when it is split or joined, and go only when deleted', async () => {
      expect(await edit(['Ha ', '\ufffc akkor', '\ufffc'])).toEqual([['Ha '], ['<E1>', ' akkor'], ['<E2>']]);
      expect(await edit(['Ha \ufffc akkor\ufffc'])).toEqual([['Ha ', '<E1>', ' akkor', '<E2>']]);
      expect(await edit(['Ha  akkor', '\ufffc'])).toEqual([['Ha ', ' akkor'], ['<E2>']]);
      expect(await edit(['Ha \ufffc\ufffc\ufffc akkor', '\ufffc'])).toEqual([['Ha ', '<E1>', ' akkor'], ['<E2>']]);
    });
  });

  it('converts slide coordinates back into the group and scales tables', async () => {
    const { text, bytes } = await save(run(
      { type: 'patch', slideId: 's257', shapeId: 'p21', patch: { x: 1400, w: 800 } },
      { type: 'patch', slideId: 's257', shapeId: 'p41', patch: { w: 400 } }
    ));
    expect(text('ppt/slides/slide2.xml')).toContain('<a:off x="200" y="100"/><a:ext cx="400" cy="300"/>');
    expect(text('ppt/slides/slide2.xml').match(/gridCol w="200"/g)).toHaveLength(2);
    expect((await parsePptx(bytes)).deck.slides[1]!.shapes.find((s) => s.id === 'p21')).toMatchObject({ x: 1400, y: 1100, w: 800, h: 300 });
  });

  it('drops the animations of a deleted shape', async () => {
    const { text } = await save(run({ type: 'patch', slideId: 's256', shapeId: 'p3', patch: { deleted: true } }));
    expect(text('ppt/slides/slide1.xml')).not.toMatch(/timing|id="3"/);
  });

  it('adds, duplicates, removes and reorders slides', async () => {
    const load = vi.fn(async () => PNG);
    const state = run(
      { type: 'patch', slideId: 's256', shapeId: 'p2', patch: { text: ['Másolt'] } },
      { type: 'addSlide', id: 'n-copy', index: 3, copyFrom: 's256' },
      { type: 'removeSlide', slideId: 's256' },
      { type: 'addSlide', id: 'n-blank', index: 0 },
      { type: 'addShape', slideId: 'n-blank', shape: { id: 'a-text', kind: 'text' }, patch: { x: 1, y: 2, w: 3, h: 4, text: ['új', 'szöveg'], style: { align: 'center' } } },
      { type: 'addShape', slideId: 'n-blank', shape: { id: 'a-pic1', kind: 'image', src: '/uploads/a.png' }, patch: {} },
      { type: 'addShape', slideId: 's260', shape: { id: 'a-pic1', kind: 'image', src: '/uploads/a.png' }, patch: {} },
      { type: 'moveSlide', slideId: 's260', index: 1 }
    );
    const { bytes, parts, text } = await save(state, load);
    expect(load).toHaveBeenCalledTimes(1);

    const { deck } = await parsePptx(bytes);
    expect(deck.slides.map((s) => s.id)).toEqual(['s261', 's260', 's257', 's262']);
    expect(deck.slides.map(texts)).toEqual([['új', 'szöveg'], ['2'], ['ugrás'], ['Másolt', 'egy kettő', 'al\nsor', 'első']]);
    expect(deck.slides[0]!.shapes.at(-1)!.kind).toBe('image');

    // the removed slide is gone with its notes and the links to it; the copy has its own notes, pointing back at it
    expect(parts['ppt/slides/slide1.xml']).toBeUndefined();
    expect(parts['ppt/notesSlides/notesSlide1.xml']).toBeUndefined();
    expect(text('ppt/slides/slide2.xml')).not.toContain('hlinkClick');
    expect(text('ppt/slides/_rels/slide5.xml.rels')).toContain('../notesSlides/notesSlide2.xml');
    expect(text('ppt/notesSlides/_rels/notesSlide2.xml.rels')).toContain('../slides/slide5.xml');

    const types = text('[Content_Types].xml');
    const overrides = [...types.matchAll(/PartName="\/([^"]+)"/g)].map((m) => m[1]!);
    expect(overrides.sort()).toEqual(Object.keys(parts).filter((n) => /^ppt\/(slides|notesSlides)\/[^/]+$/.test(n)).sort());
    expect(types).toContain('Extension="png" ContentType="image/png"');
    // no section refers to a slide that is not there, and their order is the slides' order
    const sections = text('ppt/presentation.xml').split('sectionLst')[1]!;
    expect([...sections.matchAll(/sldId id="(\d+)"/g)].map((m) => m[1])).toEqual(['261', '260', '257', '262']);
  });

  it('says so when an inserted picture cannot be loaded', async () => {
    const state = run({ type: 'addShape', slideId: 's256', shape: { id: 'a-pic1', kind: 'image', src: '/uploads/a.png' }, patch: {} });
    await expect(save(state)).rejects.toThrow('beszúrt kép');
  });
});
