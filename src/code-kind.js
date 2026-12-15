// Classification helpers for code artifacts. Shared by the review drawer (to
// decide whether to show a console run, a live page preview, or an "open
// window" button) and by the server runner (which launches GUI apps on the
// computer running the app).

// Runtime name for a short language code or artifact language label.
export function runtimeFor(code) {
  return {
    py: 'python', python: 'python', pyw: 'python',
    js: 'javascript', javascript: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
    html: 'html', htm: 'html',
  }[String(code ?? '').toLowerCase()] ?? '';
}

// Heuristic: does this code open its own window (a desktop GUI toolkit)?
export function opensWindow(language, source) {
  const text = String(source ?? '');
  if (language === 'python') {
    return /\b(?:tkinter|customtkinter|PyQt[56]?|PySide[26]?|wxPython|pygame|turtle|kivy|PySimpleGUI|easygui)\b/.test(text) ||
      /\bimport\s+wx\b|\bfrom\s+wx\b|\btk\.Tk\s*\(|\bQApplication\s*\(|\bTk\s*\(\s*\)/.test(text);
  }
  if (language === 'javascript') {
    return /\bBrowserWindow\b|\belectron\b/.test(text);
  }
  return false;
}

// Heuristic: a JavaScript file that touches the DOM belongs in a page.
export function usesDom(source) {
  return /\bdocument\b|\bwindow\b/.test(String(source ?? ''));
}

// How should a source file be presented when the user presses Run?
//   window: opens a desktop window on the serving computer (tkinter, PyQt…)
//   page:   renders in a sandboxed preview frame (HTML or DOM JavaScript)
//   console: runs in the console with optional stdin
export function describeSource(language, source) {
  const lang = runtimeFor(language);
  const text = String(source ?? '');
  if (lang === 'html') return { language: 'html', window: false, page: true };
  if (lang === 'python') return { language: 'python', window: opensWindow('python', text), page: false };
  if (lang === 'javascript') {
    const window = opensWindow('javascript', text);
    return { language: 'javascript', window, page: !window && usesDom(text) };
  }
  return { language: '', window: false, page: false };
}

// Prompts read by Python input() calls, in source order. Used to show one
// labelled field per prompt instead of a single mystery stdin box.
export function inputPrompts(source) {
  const prompts = [];
  for (const match of String(source ?? '').matchAll(/\binput\s*\(\s*(?:f?["']([^"'\n]*)["'])?/g)) {
    prompts.push((match[1] ?? '').trim());
  }
  return prompts;
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function inlineScript(source) {
  return String(source ?? '').replace(/<\/script/gi, '<\\/script');
}

// Build one self-contained HTML page from the files of a coding artifact:
// inline every <link rel="stylesheet"> and <script src> that references a
// sibling file, or wrap a lone DOM script in a minimal page. The page is
// rendered in a sandboxed iframe (srcdoc), so it never shares the app origin.
export function buildPreviewPage(files) {
  const list = (Array.isArray(files) ? files : [])
    .filter((file) => typeof file?.source === 'string')
    .map((file) => ({ name: String(file.name ?? ''), language: runtimeFor(file.language || file.name?.split('.').pop()), source: file.source }));
  const page = list.find((file) => file.language === 'html');
  const scripts = list.filter((file) => file.language === 'javascript');
  const styles = list.filter((file) => /\.css$/i.test(file.name));
  if (page) {
    let html = page.source;
    for (const style of styles) {
      const name = escapeRegExp(style.name);
      html = html.replace(new RegExp(`<link\\b[^>]*href=["'](?:[^"']*/)?${name}["'][^>]*>`, 'gi'),
        () => `<style>\n${style.source}\n</style>`);
    }
    for (const script of scripts) {
      const name = escapeRegExp(script.name);
      html = html.replace(new RegExp(`<script\\b[^>]*src=["'](?:[^"']*/)?${name}["'][^>]*>\\s*</script>`, 'gi'),
        () => `<script>\n${inlineScript(script.source)}\n</script>`);
    }
    return html;
  }
  const code = inlineScript(scripts[0]?.source ?? '');
  return [
    '<!DOCTYPE html><html><head><meta charset="utf-8">',
    '<style>html,body{margin:0;font-family:system-ui,sans-serif;background:#fff;color:#111}</style>',
    '</head><body>',
    `<script>\n${code}\n</script>`,
    '</body></html>',
  ].join('\n');
}
