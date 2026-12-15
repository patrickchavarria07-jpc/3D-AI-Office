import test from 'node:test';
import assert from 'node:assert/strict';
import { inputHint } from '../src/artifact-view.js';

test('inputHint explains an empty stdin EOFError using the prompts in the source', () => {
  const source = 'choice = input("Enter choice(1/2/3/4): ")\nn1 = float(input("Enter first number: "))\nn2 = float(input("Enter second number: "))\n';
  const stdout = 'Select operation:\n1. Add\nEnter choice(1/2/3/4): \n';
  const stderr = 'Traceback (most recent call last):\n  File "main.py", line 23, in calculator\nEOFError: EOF when reading a line\n';
  const hint = inputHint(source, stdout, stderr);
  assert.match(hint, /no input was typed/);
  assert.match(hint, /Enter choice\(1\/2\/3\/4\)/);
  assert.match(hint, /3 answers/);
  assert.match(hint, /one answer per prompt/);
});

test('inputHint stays quiet for other failures and reports single-input scripts differently', () => {
  assert.equal(inputHint('print(1 / 0)', '', 'ZeroDivisionError: division by zero'), '');
  const hint = inputHint('name = input("Name: ")', 'Name: ', 'EOFError: EOF when reading a line');
  assert.match(hint, /asks for input: “Name:”/);
  assert.doesNotMatch(hint, /calculator/);
});
