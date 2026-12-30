import hljs from 'highlight.js/lib/common';
import { extOf } from './files';

export type CodeLanguage =
  | 'babel'
  | 'typescript'
  | 'json'
  | 'css'
  | 'scss'
  | 'less'
  | 'html'
  | 'markdown'
  | 'yaml';

export interface CodeFormatOptions {
  singleQuote: boolean;
  semi: boolean;
  printWidth: number;
}

export const DEFAULT_CODE_OPTIONS: CodeFormatOptions = {
  singleQuote: false,
  semi: true,
  printWidth: 80,
};

const PARSER_BY_EXT: Record<string, CodeLanguage> = {
  js: 'babel',
  jsx: 'babel',
  mjs: 'babel',
  cjs: 'babel',
  ts: 'typescript',
  tsx: 'typescript',
  json: 'json',
  css: 'css',
  scss: 'scss',
  less: 'less',
  html: 'html',
  htm: 'html',
  md: 'markdown',
  markdown: 'markdown',
  yaml: 'yaml',
  yml: 'yaml',
};

export function codeLanguageForFile(name: string): CodeLanguage | null {
  return PARSER_BY_EXT[extOf(name)] ?? null;
}

export const CODE_LANGUAGE_LABEL: Record<CodeLanguage, string> = {
  babel: 'JavaScript / JSX',
  typescript: 'TypeScript / TSX',
  json: 'JSON',
  css: 'CSS',
  scss: 'SCSS',
  less: 'Less',
  html: 'HTML',
  markdown: 'Markdown',
  yaml: 'YAML',
};

export function hljsLanguage(language: CodeLanguage): string {
  switch (language) {
    case 'babel':
      return 'javascript';
    case 'typescript':
      return 'typescript';
    case 'html':
      return 'xml';
    default:
      return language;
  }
}

export async function formatCode(
  source: string,
  language: CodeLanguage,
  options: CodeFormatOptions = DEFAULT_CODE_OPTIONS,
): Promise<string> {
  const [prettierMod, babelMod, estreeMod, tsMod, postcssMod, htmlMod, mdMod, yamlMod] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/babel'),
    import('prettier/plugins/estree'),
    import('prettier/plugins/typescript'),
    import('prettier/plugins/postcss'),
    import('prettier/plugins/html'),
    import('prettier/plugins/markdown'),
    import('prettier/plugins/yaml'),
  ]);
  const prettier = prettierMod.default ?? prettierMod;
  const plugin = (mod: unknown) => ((mod as { default?: unknown }).default ?? mod) as never;
  const base = [plugin(babelMod), plugin(estreeMod), plugin(postcssMod), plugin(htmlMod), plugin(mdMod), plugin(yamlMod), plugin(tsMod)];
  let plugins = base;
  if (language === 'babel' || language === 'json') {
    plugins = [plugin(babelMod), plugin(estreeMod)];
  } else if (language === 'typescript') {
    plugins = [plugin(typescriptPlugin(tsMod)), plugin(estreeMod)];
  } else if (language === 'css' || language === 'scss' || language === 'less') {
    plugins = [plugin(postcssMod)];
  } else if (language === 'html') {
    plugins = [plugin(htmlMod), plugin(babelMod), plugin(estreeMod), plugin(postcssMod), plugin(typescriptPlugin(tsMod))];
  } else if (language === 'markdown') {
    plugins = [plugin(mdMod), plugin(babelMod), plugin(estreeMod), plugin(postcssMod), plugin(htmlMod), plugin(typescriptPlugin(tsMod)), plugin(yamlMod)];
  } else if (language === 'yaml') {
    plugins = [plugin(yamlMod)];
  }
  const formatted = await prettier.format(source, {
    parser: language,
    plugins,
    singleQuote: options.singleQuote,
    semi: options.semi,
    printWidth: options.printWidth,
    tabWidth: 2,
    trailingComma: 'all',
    endOfLine: 'lf',
  });
  return formatted;
}

function typescriptPlugin(mod: unknown): unknown {
  return (mod as { default?: unknown }).default ?? mod;
}

export function highlightCode(source: string, language: CodeLanguage): string {
  try {
    return hljs.highlight(source, {
      language: hljsLanguage(language),
      ignoreIllegals: true,
    }).value;
  } catch {
    return source.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}

export function highlightedStandaloneHtml(title: string, codeHtml: string, language: CodeLanguage): string {
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const escaped = codeHtml.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // Turn escaped highlight spans back into real spans, keeping text escaped.
  const body = escaped
    .replace(/&lt;span class="hljs-([a-z_]+)"&gt;/g, '<span class="hljs-$1">')
    .replace(/&lt;\/span&gt;/g, '</span>');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
  body{margin:0;background:#07110f;color:#dfeae4;font:13.5px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
  main{max-width:1000px;margin:0 auto;padding:36px 24px 64px}
  h1{font:600 15px/1.4 system-ui,sans-serif;color:#9fb2ac;margin:0 0 18px;letter-spacing:.01em}
  pre{background:#0c1d1a;border:1px solid rgba(226,243,234,.1);border-radius:16px;padding:22px 24px;overflow:auto;margin:0}
  .hljs-comment,.hljs-quote{color:#738b85;font-style:italic}.hljs-keyword,.hljs-selector-tag,.hljs-literal,.hljs-doctag{color:#ff9b7c}
  .hljs-string,.hljs-regexp,.hljs-addition,.hljs-attribute{color:#a8e4c1}.hljs-number,.hljs-symbol,.hljs-bullet,.hljs-variable,.hljs-template-variable{color:#f1cf86}
  .hljs-title,.hljs-section,.hljs-title.function_,.hljs-title.class_{color:#b9adff}.hljs-type,.hljs-built_in,.hljs-builtin-name,.hljs-params{color:#83d8e6}
  .hljs-meta,.hljs-tag{color:#8fb4ab}.hljs-name{color:#ff9b7c}.hljs-attr{color:#f1cf86}
</style></head>
<body><main><h1>${safeTitle} · ${CODE_LANGUAGE_LABEL[language]}</h1><pre><code class="hljs">${body}</code></pre></main></body></html>`;
}
