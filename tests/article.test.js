const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const {
  equationData,
  mathToLatex,
  plainTextHtml,
  sanitizeArticleHtml,
  wikipediaThumbnailUrl,
} = require('../src/article');

const { document } = new JSDOM('<!doctype html>').window;

test('sanitizes executable markup and unsafe URLs', () => {
  const input = `
    <p onclick="alert(1)" class="safe">Text</p>
    <script>alert(1)</script>
    <iframe src="https://evil.example"></iframe>
    <a href="javascript:alert(1)">Unsafe</a>
    <img src="https://attacker.example/pixel.png" onerror="alert(1)" />
  `;

  const output = sanitizeArticleHtml(input, document);
  const root = document.createElement('div');
  root.innerHTML = output;

  assert.equal(root.querySelector('script, iframe, [onclick], [onerror]'), null);
  assert.equal(root.querySelector('a').hasAttribute('href'), false);
  assert.equal(root.querySelector('img').hasAttribute('src'), false);
  assert.equal(root.querySelector('p').getAttribute('class'), 'safe');
});

test('preserves article links, Wikimedia images, and math markup', () => {
  const output = sanitizeArticleHtml(`
    <a href="/wiki/Quantum_mechanics">Quantum</a>
    <img src="//upload.wikimedia.org/wikipedia/commons/example.svg" />
    <img src="https://en.wikipedia.org/api/rest_v1/media/math/render/svg/example" />
    <math><mrow><mi>E</mi><mo>=</mo><mrow><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></mrow></mrow></math>
  `, document);
  const root = document.createElement('div');
  root.innerHTML = output;

  assert.equal(root.querySelector('a').getAttribute('href'), '/wiki/Quantum_mechanics');
  assert.equal(
    root.querySelector('img').getAttribute('src'),
    'https://upload.wikimedia.org/wikipedia/commons/example.svg',
  );
  assert.equal(
    root.querySelectorAll('img')[1].getAttribute('src'),
    'https://en.wikipedia.org/api/rest_v1/media/math/render/svg/example',
  );
  assert.equal(root.querySelectorAll('math mrow, math mi, math mo, math mn, math msup').length, 8);
});

test('replaces template integral images with native MathML', () => {
  const output = sanitizeArticleHtml(`
    <span class="nowrap">
      <math class="mwe-math-element"><mrow><mi>F</mi><mo>=</mo></mrow></math>
      <span class="skin-invert"><img alt="\\oiint" src="https://upload.wikimedia.org/example.png" width="25" height="44"></span>
      <span style="position:relative; right:8px; top:18px">
        <math class="mwe-math-element"><mrow><mi>S</mi></mrow></math>
      </span>
      <math class="mwe-math-element"><mrow><mi>F</mi></mrow></math>
    </span>
  `, document);
  const root = document.createElement('div');
  root.innerHTML = output;
  const equations = root.querySelectorAll('math');
  const integral = equations[0];

  assert.equal(equations.length, 1);
  assert.equal(integral.querySelector('msub > mo').textContent, '∯');
  assert.equal(integral.querySelector('msub > mrow').textContent, 'S');
  assert.equal(root.querySelector('img'), null);
  assert.equal(mathToLatex(integral), 'F={\\oiint}_{S}F');
});

test('leaves non-integral article images intact', () => {
  const output = sanitizeArticleHtml(`
    <img class="mw-file-element" alt="A vector field" src="https://upload.wikimedia.org/example.png">
  `, document);
  const root = document.createElement('div');
  root.innerHTML = output;

  assert.equal(root.querySelector('img').alt, 'A vector field');
});

test('normalizes Wikipedia theorem, proof, and equation boxes', () => {
  const output = sanitizeArticleHtml(`
    <div class="math&#95;theorem" style="border: 10px solid red"><p><strong class="theorem-name">Theorem</strong> Statement</p></div>
    <div class="math&#95;proof" style="padding: 99px"><strong>Proof</strong><p>Reasoning.</p></div>
    <div class="equation-box" style="border-color: red; display: table"><b>Euler equation</b><br><math><mi>E</mi><mo>=</mo><mi>x</mi></math></div>
  `, document);
  const root = document.createElement('div');
  root.innerHTML = output;

  const theorem = root.querySelector('.math_theorem');
  const proof = root.querySelector('.math_proof');
  const equation = root.querySelector('.equation-box');
  assert.equal(theorem.classList.contains('bw-theorem-box'), true);
  assert.equal(proof.classList.contains('bw-proof-box'), true);
  assert.equal(proof.getAttribute('role'), 'group');
  assert.equal(proof.getAttribute('aria-label'), 'Mathematical proof');
  assert.equal(equation.classList.contains('bw-equation-box'), true);
  assert.equal(root.querySelector('[style]'), null);
  assert.equal(root.querySelectorAll('.bw-math-box').length, 3);
});

test('extracts a safe plain-text title', () => {
  assert.equal(plainTextHtml('<b>Schrödinger</b> equation <script>bad()</script>', document), 'Schrödinger equation');
});

test('extracts only safe Wikipedia preview thumbnails', () => {
  assert.equal(
    wikipediaThumbnailUrl({
      query: { pages: [{ thumbnail: { source: 'https://upload.wikimedia.org/example.jpg' } }] },
    }),
    'https://upload.wikimedia.org/example.jpg',
  );
  assert.equal(
    wikipediaThumbnailUrl({
      query: { pages: [{ thumbnail: { source: 'https://attacker.example/pixel.png' } }] },
    }),
    null,
  );
  assert.equal(wikipediaThumbnailUrl({ query: { pages: [] } }), null);
});

test('converts common MathML structures to LaTeX', () => {
  const root = document.createElement('div');
  root.innerHTML = `
    <math>
      <mrow>
        <mi>ℏ</mi><msup><mi>c</mi><mn>2</mn></msup>
        <mo>=</mo><mfrac><mi>E</mi><msub><mi>m</mi><mn>0</mn></msub></mfrac>
      </mrow>
    </math>
  `;
  const latex = mathToLatex(root.querySelector('math'));
  assert.match(latex, /\\hbar/);
  assert.match(latex, /\{c\}\^\{2\}/);
  assert.match(latex, /\\frac\{E\}\{\{m\}_\{0\}\}/);
  assert.match(latex, /=/);
});

test('converts native multiple-integral symbols to LaTeX', () => {
  const root = document.createElement('div');
  root.innerHTML = '<math><msub><mo>∯</mo><mi>S</mi></msub></math>';

  assert.equal(mathToLatex(root.querySelector('math')), '{\\oiint}_{S}');
});

test('prefers embedded TeX annotations and extracts copy formats', () => {
  const root = document.createElement('div');
  root.innerHTML = `
    <math class="mwe-math-element">
      <semantics><mrow><mi>ψ</mi><mo>=</mo><mn>1</mn></mrow>
        <annotation encoding="application/x-tex">\\psi = 1</annotation>
      </semantics>
    </math>
  `;
  const data = equationData(root.querySelector('math'));
  assert.equal(data.latex, '\\psi = 1');
  assert.equal(data.plainText, 'ψ=1');
  assert.match(data.mathml, /application\/x-tex/);
});
