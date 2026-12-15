import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPreviewPage, describeSource, inputPrompts, opensWindow, runtimeFor } from '../src/code-kind.js';

test('runtimeFor maps short codes and artifact language labels', () => {
  assert.equal(runtimeFor('py'), 'python');
  assert.equal(runtimeFor('Python'), 'python');
  assert.equal(runtimeFor('js'), 'javascript');
  assert.equal(runtimeFor('html'), 'html');
  assert.equal(runtimeFor('css'), '');
});

test('describeSource picks a console run, a window, or a page preview', () => {
  assert.deepEqual(describeSource('py', 'print(1)'), { language: 'python', window: false, page: false });
  assert.equal(describeSource('py', 'import tkinter as tk\nroot = tk.Tk()\n').window, true);
  assert.equal(describeSource('py', 'from PyQt6.QtWidgets import QApplication').window, true);
  assert.equal(describeSource('html', '<html><body>hi</body></html>').page, true);
  assert.equal(describeSource('javascript', 'document.body.append("hi")').page, true);
  assert.equal(describeSource('javascript', 'console.log(2)').page, false);
  assert.equal(opensWindow('javascript', 'console.log(2)'), false);
});

test('inputPrompts lists the prompts of every input() call in order', () => {
  assert.deepEqual(inputPrompts('a = input("First: ")\nb = input()\nc = input("Again?")\n'),
    ['First:', '', 'Again?']);
  assert.deepEqual(inputPrompts('print("no input here")'), []);
});

test('buildPreviewPage inlines sibling scripts and styles into index.html', () => {
  const html = buildPreviewPage([
    { name: 'index.html', language: 'html', source: '<html><head><link rel="stylesheet" href="style.css"></head><body><script src="app.js"></script></body></html>' },
    { name: 'style.css', language: 'css', source: 'body { color: red; }' },
    { name: 'app.js', language: 'js', source: 'document.body.append("hi");' },
  ]);
  assert.ok(html.includes('<style>\nbody { color: red; }\n</style>'));
  assert.ok(html.includes('<script>\ndocument.body.append("hi");\n</script>'));
  assert.ok(!html.includes('href="style.css"'));
});

test('buildPreviewPage wraps a lone DOM script and escapes closing script tags', () => {
  const page = buildPreviewPage([{ name: 'app.js', language: 'js', source: 'const s = "</script><b>";\ndocument.write(s);' }]);
  assert.ok(page.startsWith('<!DOCTYPE html>'));
  assert.ok(!page.includes('</script><b>'));
  assert.ok(page.includes('<\\/script><b>'));
});
