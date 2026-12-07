(function exposeArticleUtilities(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BetterWikiArticle = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const ALLOWED_TAGS = new Set([
    'a', 'abbr', 'annotation', 'annotation-xml', 'b', 'bdi', 'bdo', 'blockquote', 'br', 'caption', 'code', 'dd',
    'del', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'h1', 'h2',
    'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'mark',
    'math', 'menclose', 'merror', 'mfenced', 'mfrac', 'mi', 'mmultiscripts', 'mn',
    'mo', 'mover', 'mpadded', 'mphantom', 'mprescripts', 'mroot', 'mrow', 'ms',
    'mspace', 'msqrt', 'mstyle', 'msub', 'msubsup', 'msup', 'mtable', 'mtd',
    'mtext', 'mtr', 'munder', 'munderover', 'none', 'ol', 'p', 'picture', 'semantics',
    'pre', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'section', 'small', 'source',
    'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th',
    'thead', 'tr', 'u', 'ul', 'var',
  ]);
  const SAFE_ATTRIBUTES = new Set([
    'alt', 'aria-label', 'aria-labelledby', 'class', 'colspan', 'decoding',
    'dir', 'display', 'displaystyle', 'encoding', 'headers', 'height', 'id',
    'lang', 'loading', 'mathvariant', 'role', 'rowspan', 'scope', 'scriptlevel',
    'src', 'href', 'stretchy', 'title', 'width', 'xmlns',
  ]);
  const TEMPLATE_INTEGRALS = new Map([
    ['\\int', '∫'],
    ['\\iint', '∬'],
    ['\\iiint', '∭'],
    ['\\iiiint', '⨌'],
    ['\\oint', '∮'],
    ['\\oiint', '∯'],
    ['\\oiiint', '∰'],
  ]);

  function integralMathElement(documentObject, symbol, scriptContent) {
    const math = documentObject.createElement('math');
    math.className = 'mwe-math-element mwe-math-element-inline template-integral';
    math.setAttribute('display', 'inline');
    const label = [...TEMPLATE_INTEGRALS].find(([, value]) => value === symbol)?.[0] || symbol;
    math.setAttribute('aria-label', label);

    const operator = documentObject.createElement('mo');
    operator.setAttribute('stretchy', 'false');
    operator.textContent = symbol;

    if (scriptContent) {
      const subscript = documentObject.createElement('msub');
      const script = documentObject.createElement('mrow');
      script.append(...[...scriptContent.childNodes].map((node) => node.cloneNode(true)));
      subscript.append(operator, script);
      math.append(subscript);
    } else {
      math.append(operator);
    }
    return math;
  }

  function mathFragment(element) {
    if (!element) return null;
    if (element.localName === 'math') return element;
    if (element.childElementCount === 1 && element.firstElementChild?.localName === 'math') {
      return element.firstElementChild;
    }
    return null;
  }

  function appendVisibleMathContent(target, math) {
    const appendNode = (node) => {
      if (node.nodeType !== 1) {
        target.append(node);
        return;
      }
      const tag = node.localName.toLowerCase();
      if (tag === 'annotation' || tag === 'annotation-xml') return;
      if (tag === 'semantics') {
        [...node.childNodes].forEach(appendNode);
        return;
      }
      target.append(node);
    };
    [...math.childNodes].forEach(appendNode);
  }

  function combineMathFragments(fragments, documentObject) {
    const populated = fragments.filter(Boolean);
    if (populated.length < 2) return populated[0];

    const merged = populated[0];
    const row = documentObject.createElement('mrow');
    populated.forEach((math) => appendVisibleMathContent(row, math));
    merged.replaceChildren(row);
    merged.classList.add('template-integral');

    populated.slice(1).forEach((math) => {
      const wrapper = math.parentElement;
      if (wrapper && wrapper !== merged.parentElement && wrapper.childElementCount === 1) wrapper.remove();
      else math.remove();
    });
    return merged;
  }

  function replaceTemplateIntegralImages(template, documentObject) {
    template.content.querySelectorAll('img[alt]').forEach((image) => {
      const symbol = TEMPLATE_INTEGRALS.get(image.alt.trim());
      if (!symbol) return;

      const container = image.closest('.skin-invert') || image;
      const previousMath = mathFragment(container.previousElementSibling);
      const next = container.nextElementSibling;
      const scriptContent = next?.childElementCount === 1 && next.firstElementChild?.localName === 'math'
        ? next.firstElementChild
        : null;
      const followingMath = scriptContent
        ? mathFragment(next.nextElementSibling)
        : mathFragment(next);
      const integral = integralMathElement(documentObject, symbol, scriptContent);
      container.replaceWith(integral);
      if (scriptContent) next.remove();
      combineMathFragments([previousMath, integral, followingMath], documentObject);
    });
  }

  function markMathContainers(template) {
    template.content.querySelectorAll('.math_proof, .math_proof-qed, .equation-box, .math_theorem').forEach((element) => {
      element.classList.add('bw-math-box');
      if (element.classList.contains('math_proof') || element.classList.contains('math_proof-qed')) {
        element.classList.add('bw-proof-box');
        element.setAttribute('role', 'group');
        element.setAttribute('aria-label', 'Mathematical proof');
      } else if (element.classList.contains('math_theorem')) {
        element.classList.add('bw-theorem-box');
      } else {
        element.classList.add('bw-equation-box');
      }
    });
  }

  function isSafeLink(value) {
    return value.startsWith('/wiki/')
      || value.startsWith('#')
      || /^https?:\/\//i.test(value);
  }

  function isSafeImage(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:'
        && (
          url.hostname === 'wikimedia.org'
          || url.hostname.endsWith('.wikimedia.org')
          || url.hostname === 'wikipedia.org'
          || url.hostname.endsWith('.wikipedia.org')
        );
    } catch {
      return false;
    }
  }

  function sanitizeArticleHtml(html, documentObject = document) {
    const template = documentObject.createElement('template');
    template.innerHTML = html;

    markMathContainers(template);
    replaceTemplateIntegralImages(template, documentObject);

    template.content.querySelectorAll('[src^="//"]').forEach((element) => {
      element.setAttribute('src', `https:${element.getAttribute('src')}`);
    });

    [...template.content.querySelectorAll('*')].forEach((element) => {
      const tag = element.localName.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        element.remove();
        return;
      }

      [...element.attributes].forEach((attribute) => {
        const name = attribute.name.toLowerCase();
        const value = attribute.value.trim();
        if (
          !SAFE_ATTRIBUTES.has(name)
          || name.startsWith('on')
          || (name === 'href' && !isSafeLink(value))
          || (name === 'src' && !isSafeImage(value))
        ) {
          element.removeAttribute(attribute.name);
        }
      });

      if (element.localName === 'a' && element.hasAttribute('href')) {
        element.setAttribute('rel', 'noopener noreferrer');
      }
    });

    template.content.querySelectorAll('img').forEach((image) => {
      image.setAttribute('loading', 'lazy');
      image.setAttribute('decoding', 'async');
    });
    return template.innerHTML;
  }

  function plainTextHtml(html, documentObject = document) {
    const template = documentObject.createElement('template');
    template.innerHTML = html;
    template.content.querySelectorAll('script, style, template').forEach((element) => element.remove());
    return template.content.textContent.trim();
  }

  function wikipediaThumbnailUrl(data) {
    const source = data?.query?.pages?.[0]?.thumbnail?.source;
    return typeof source === 'string' && isSafeImage(source) ? source : null;
  }

  const LATEX_OPERATORS = new Map([
    ['−', '-'], ['×', '\\times'], ['÷', '\\div'], ['±', '\\pm'],
    ['∓', '\\mp'], ['·', '\\cdot'], ['⋯', '\\cdots'], ['…', '\\ldots'],
    ['≤', '\\leq'], ['≥', '\\geq'], ['≠', '\\neq'], ['≈', '\\approx'],
    ['∝', '\\propto'], ['∈', '\\in'], ['∉', '\\notin'], ['∞', '\\infty'],
    ['→', '\\to'], ['↦', '\\mapsto'], ['∂', '\\partial'], ['∇', '\\nabla'],
    ['∫', '\\int'], ['∬', '\\iint'], ['∭', '\\iiint'], ['⨌', '\\iiiint'],
    ['∮', '\\oint'], ['∯', '\\oiint'], ['∰', '\\oiiint'], ['∑', '\\sum'], ['∏', '\\prod'],
    ['√', '\\sqrt'], ['→', '\\rightarrow'], ['∀', '\\forall'], ['∃', '\\exists'],
  ]);
  const LATEX_GREEK = new Map([
    ['α', '\\alpha'], ['β', '\\beta'], ['γ', '\\gamma'], ['δ', '\\delta'],
    ['ε', '\\epsilon'], ['ζ', '\\zeta'], ['η', '\\eta'], ['θ', '\\theta'],
    ['ι', '\\iota'], ['κ', '\\kappa'], ['λ', '\\lambda'], ['μ', '\\mu'],
    ['ν', '\\nu'], ['ξ', '\\xi'], ['π', '\\pi'], ['ρ', '\\rho'],
    ['σ', '\\sigma'], ['τ', '\\tau'], ['φ', '\\phi'], ['χ', '\\chi'],
    ['ψ', '\\psi'], ['ω', '\\omega'], ['Γ', '\\Gamma'], ['Δ', '\\Delta'],
    ['Θ', '\\Theta'], ['Λ', '\\Lambda'], ['Ξ', '\\Xi'], ['Π', '\\Pi'],
    ['Σ', '\\Sigma'], ['Φ', '\\Phi'], ['Ψ', '\\Psi'], ['Ω', '\\Omega'],
  ]);

  function latexText(value) {
    return [...value].map((character) => {
      if (LATEX_OPERATORS.has(character)) return LATEX_OPERATORS.get(character);
      if (LATEX_GREEK.has(character)) return LATEX_GREEK.get(character);
      return ({ 'ℏ': '\\hbar', 'ℓ': '\\ell', '⟨': '\\langle', '⟩': '\\rangle' })[character] || character;
    }).join('');
  }

  function childrenAsLatex(element) {
    return [...element.children].map(mathNodeToLatex).join('');
  }

  function mathNodeToLatex(node) {
    if (node.nodeType !== 1) return latexText(node.nodeValue || '');
    const tag = node.localName.toLowerCase();
    const children = [...node.children];
    switch (tag) {
      case 'mfrac':
        return `\\frac{${mathNodeToLatex(children[0])}}{${mathNodeToLatex(children[1])}}`;
      case 'msqrt':
        return `\\sqrt{${childrenAsLatex(node)}}`;
      case 'mroot':
        return `\\sqrt[${mathNodeToLatex(children[1])}]{${mathNodeToLatex(children[0])}}`;
      case 'msub':
        return `{${mathNodeToLatex(children[0])}}_{${mathNodeToLatex(children[1])}}`;
      case 'msup':
        return `{${mathNodeToLatex(children[0])}}^{${mathNodeToLatex(children[1])}}`;
      case 'msubsup':
        return `{${mathNodeToLatex(children[0])}}_{${mathNodeToLatex(children[1])}}^{${mathNodeToLatex(children[2])}}`;
      case 'munder':
        return `{${mathNodeToLatex(children[0])}}_{${mathNodeToLatex(children[1])}}`;
      case 'mover': {
        const accent = mathNodeToLatex(children[1]);
        if (accent === 'ˆ' || accent === '^' || accent === '̂') return `\\hat{${mathNodeToLatex(children[0])}}`;
        if (accent === '→' || accent === '\\rightarrow') return `\\vec{${mathNodeToLatex(children[0])}}`;
        return `{${mathNodeToLatex(children[0])}}^{${accent}}`;
      }
      case 'munderover':
        return `{${mathNodeToLatex(children[0])}}_{${mathNodeToLatex(children[1])}}^{${mathNodeToLatex(children[2])}}`;
      case 'mtable':
        return `\\begin{matrix}${children.map(mathNodeToLatex).join(' \\\\ ')}\\end{matrix}`;
      case 'mtr':
        return children.map(mathNodeToLatex).join(' & ');
      case 'mtd':
        return childrenAsLatex(node);
      case 'mtext':
        return `\\text{${node.textContent.trim()}}`;
      case 'mphantom':
      case 'mprescripts':
      case 'none':
        return '';
      case 'mi':
      case 'mn':
        return latexText(node.textContent.trim());
      case 'mo':
        return latexText(node.textContent.trim()).replace('ˆ', '^');
      default:
        return [...node.childNodes].map(mathNodeToLatex).join('');
    }
  }

  function mathToLatex(math) {
    const annotation = math.querySelector('annotation[encoding="application/x-tex"]');
    if (annotation?.textContent.trim()) return annotation.textContent.trim();
    return mathNodeToLatex(math)
      .replace(/\s+/g, ' ')
      .replace(/([a-zA-Z\\])(?=\\(?:alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|phi|chi|psi|omega|hbar|ell))/g, '$1 ')
      .trim();
  }

  function equationData(math) {
    const visible = math.cloneNode(true);
    visible.querySelectorAll('annotation, annotation-xml').forEach((node) => node.remove());
    return {
      latex: mathToLatex(math),
      mathml: math.outerHTML,
      plainText: visible.textContent.trim().replace(/\s+/g, ' '),
    };
  }

  return {
    equationData,
    isSafeImage,
    isSafeLink,
    mathToLatex,
    plainTextHtml,
    sanitizeArticleHtml,
    wikipediaThumbnailUrl,
  };
});
