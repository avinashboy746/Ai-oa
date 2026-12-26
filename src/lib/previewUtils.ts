export interface CodeBlockInfo {
  lang: string;
  code: string;
}

export function extractCodeBlocks(markdown: string): CodeBlockInfo[] {
  const blocks: CodeBlockInfo[] = [];
  const regex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null = regex.exec(markdown);
  while (match !== null) {
    blocks.push({
      lang: (match[1] || 'text').toLowerCase(),
      code: match[2].trim(),
    });
    match = regex.exec(markdown);
  }
  return blocks;
}

export function buildPreviewDocument(markdown: string, explicitHtml?: string): string | null {
  const blocks = extractCodeBlocks(markdown);
  const htmlBlock =
    explicitHtml ??
    blocks.find((b) => b.lang === 'html' || b.lang === 'htm' || b.lang === 'xml' && /<html|<body|<div/i.test(b.code))
      ?.code;

  if (!htmlBlock) return null;

  const isCompleteDoc = /<!doctype html/i.test(htmlBlock) || /<html[\s>]/i.test(htmlBlock);
  const extraCss = blocks
    .filter((b) => b.lang === 'css')
    .map((b) => b.code)
    .join('\n\n');
  const extraJs = blocks
    .filter((b) => b.lang === 'js' || b.lang === 'javascript')
    .map((b) => b.code)
    .join('\n\n');

  if (isCompleteDoc) {
    let doc = htmlBlock;
    if (extraCss && !htmlBlock.includes(extraCss.slice(0, 32))) {
      doc = doc.replace(/<\/head>/i, `<style>\n${extraCss}\n</style>\n</head>`);
    }
    if (extraJs && !htmlBlock.includes(extraJs.slice(0, 32))) {
      doc = doc.replace(/<\/body>/i, `<script>\n${extraJs}\n</script>\n</body>`);
    }
    return doc;
  }

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>OA AI Live Preview</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 24px; background: #0f172a; color: #f8fafc; }
      ${extraCss}
    </style>
  </head>
  <body>
    ${htmlBlock}
    ${extraJs ? `<script>\n${extraJs}\n</script>` : ''}
  </body>
</html>`;
}
