import {
  decodeEntities,
  isImportableUrl,
  newBookmarksOnly,
  parseBookmarksHtml,
  serializeBookmarksHtml,
  type HtmlBookmark
} from '@/utils/bookmarkHtml'

describe('bookmarkHtml', () => {
  it('round-trips bookmarks with folders, titles needing escapes and dates', () => {
    const list: HtmlBookmark[] = [
      { title: 'Tom & Jerry <3 "quotes"', url: 'https://example.com/?a=1&b=2', added: 1_700_000_000_000 },
      { title: 'Docs', url: 'https://docs.example.org/', folder: 'Work' },
      { title: 'Tools', url: 'http://tools.example.net/x', folder: 'Work / Tools', added: 1_600_000_000_000 }
    ]
    const html = serializeBookmarksHtml(list)
    expect(html.startsWith('<!DOCTYPE NETSCAPE-Bookmark-file-1>')).toBe(true)
    expect(html).toContain('HREF="https://example.com/?a=1&amp;b=2"')
    expect(parseBookmarksHtml(html)).toEqual(list)
  })

  it('decodes named, decimal and hex entities', () => {
    expect(decodeEntities('a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39; &#x263A; &nbsp;f &bogus;')).toBe(
      'a & b <c> "d" \'e\' ☺  f &bogus;'
    )
    const parsed = parseBookmarksHtml(
      '<DL><p><DT><A HREF="https://x.com/?q=1&amp;r=2">Caf&eacute; &amp; Bar &#8212; ok</A></DL>'
    )
    expect(parsed[0].url).toBe('https://x.com/?q=1&r=2')
    // unknown named entity left as is
    expect(parsed[0].title).toBe('Caf&eacute; & Bar — ok')
  })

  it('flattens nested folders and drops browser root folders (Chrome export)', () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1" LAST_MODIFIED="2" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
    <DL><p>
        <DT><A HREF="https://top.example/" ADD_DATE="1700000000">Top</A>
        <DT><H3>Work</H3>
        <DL><p>
            <DT><A HREF="https://work.example/">Work site</A>
            <DT><H3>Tools</H3>
            <DL><p>
                <DT><A HREF="https://tool.example/">Tool</A>
            </DL><p>
            <DT><A HREF="https://after.example/">Back in Work</A>
        </DL><p>
    </DL><p>
    <DT><H3>Other bookmarks</H3>
    <DL><p>
        <DT><A HREF="https://other.example/">Other</A>
    </DL><p>
</DL><p>`
    expect(parseBookmarksHtml(html)).toEqual([
      { title: 'Top', url: 'https://top.example/', added: 1_700_000_000_000 },
      { title: 'Work site', url: 'https://work.example/', folder: 'Work' },
      { title: 'Tool', url: 'https://tool.example/', folder: 'Work / Tools' },
      { title: 'Back in Work', url: 'https://after.example/', folder: 'Work' },
      { title: 'Other', url: 'https://other.example/' }
    ])
  })

  it('rejects javascript:, data:, file:, place: and malformed URLs', () => {
    const html = `<DL>
      <DT><A HREF="javascript:alert(1)">Bookmarklet</A>
      <DT><A HREF="JavaScript:void(0)">Bookmarklet 2</A>
      <DT><A HREF="data:text/html,hi">Data</A>
      <DT><A HREF="file:///etc/passwd">File</A>
      <DT><A HREF="place:sort=8">Firefox query</A>
      <DT><A HREF="not a url">Broken</A>
      <DT><A>No href</A>
      <DT><A HREF="https://ok.example/">OK</A>
    </DL>`
    expect(parseBookmarksHtml(html).map(b => b.url)).toEqual(['https://ok.example/'])
    expect(isImportableUrl('javascript:alert(1)')).toBe(false)
    expect(isImportableUrl('https://a.b')).toBe(true)
  })

  it('keeps one bookmark per URL and skips ones already saved', () => {
    const parsed = parseBookmarksHtml(
      `<DL><DT><A HREF="https://a.example/">A</A><DT><A HREF="https://a.example/">A again</A><DT><A HREF="https://b.example/">B</A></DL>`
    )
    expect(parsed.map(b => b.title)).toEqual(['A', 'B'])
    expect(newBookmarksOnly(parsed, ['https://b.example/']).map(b => b.url)).toEqual(['https://a.example/'])
  })

  it('handles lowercase tags, single-quoted attributes and untitled links', () => {
    const parsed = parseBookmarksHtml(`<dl><dt><a href='https://q.example/'></a></dl>`)
    expect(parsed).toEqual([{ title: 'https://q.example/', url: 'https://q.example/' }])
  })
})
