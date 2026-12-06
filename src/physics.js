(function exposePhysicsUtilities(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BetterWikiPhysics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const TOPICS = {
    'classical mechanics': ['Classical mechanics', 'Start with motion, forces, conservation, and Newtonian systems.'],
    'newton\'s laws of motion': ['Newton\'s laws of motion', 'Forces, momentum, and inertial motion.'],
    'lagrangian mechanics': ['Lagrangian mechanics', 'Action principles and generalized coordinates.'],
    'hamiltonian mechanics': ['Hamiltonian mechanics', 'Canonical coordinates and phase space.'],
    'special relativity': ['Special relativity', 'Spacetime, Lorentz transformations, and relativistic motion.'],
    'general relativity': ['General relativity', 'Gravity as the geometry of spacetime.'],
    'quantum mechanics': ['Quantum mechanics', 'States, observables, probability, and measurement.'],
    'schrödinger equation': ['Schrödinger equation', 'The evolution of quantum wave functions.'],
    'quantum field theory': ['Quantum field theory', 'Particles and interactions through quantized fields.'],
    'electromagnetism': ['Electromagnetism', 'Electric fields, magnetic fields, and their dynamics.'],
    'maxwell\'s equations': ['Maxwell\'s equations', 'The unified field equations for electromagnetism.'],
    'thermodynamics': ['Thermodynamics', 'Energy, heat, work, and equilibrium.'],
    'statistical mechanics': ['Statistical mechanics', 'Macroscopic behavior from microscopic states.'],
    'entropy': ['Entropy', 'Disorder, information, and the direction of time.'],
    'standard model': ['Standard Model', 'The framework for known elementary particles.'],
    'particle physics': ['Particle physics', 'Particles, interactions, and high-energy experiments.'],
    'higgs boson': ['Higgs boson', 'The particle associated with electroweak symmetry breaking.'],
    'noether\'s theorem': ['Noether\'s theorem', 'The relation between continuous symmetries and conservation laws.'],
    'black hole': ['Black hole', 'Relativistic objects with an event horizon.'],
  };

  const CONNECTIONS = {
    'Classical mechanics': {
      prerequisites: ['Algebra', 'Calculus', 'Vector'],
      related: ['Newton\'s laws of motion', 'Lagrangian mechanics', 'Hamiltonian mechanics'],
    },
    'Newton\'s laws of motion': {
      prerequisites: ['Classical mechanics', 'Vector', 'Derivative'],
      related: ['Momentum', 'Energy', 'Force'],
    },
    'Lagrangian mechanics': {
      prerequisites: ['Classical mechanics', 'Calculus of variations', 'Euler–Lagrange equation'],
      related: ['Hamiltonian mechanics', 'Noether\'s theorem', 'Action (physics)'],
    },
    'Hamiltonian mechanics': {
      prerequisites: ['Lagrangian mechanics', 'Linear algebra', 'Partial derivative'],
      related: ['Poisson bracket', 'Phase space', 'Canonical transformation'],
    },
    'Quantum mechanics': {
      prerequisites: ['Classical mechanics', 'Linear algebra', 'Complex number', 'Probability'],
      related: ['Schrödinger equation', 'Wave function', 'Uncertainty principle', 'Quantum state'],
    },
    'Schrödinger equation': {
      prerequisites: ['Quantum mechanics', 'Differential equation', 'Complex number'],
      related: ['Hamiltonian (quantum mechanics)', 'Wave function', 'Heisenberg picture'],
    },
    'Quantum field theory': {
      prerequisites: ['Quantum mechanics', 'Special relativity', 'Lagrangian mechanics'],
      related: ['Standard Model', 'Gauge theory', 'Quantum electrodynamics'],
    },
    'Special relativity': {
      prerequisites: ['Classical mechanics', 'Algebra', 'Linear transformation'],
      related: ['Lorentz transformation', 'Spacetime', 'Four-vector', 'Mass–energy equivalence'],
    },
    'General relativity': {
      prerequisites: ['Special relativity', 'Differential geometry', 'Tensor'],
      related: ['Black hole', 'Einstein field equations', 'Spacetime', 'Gravitational wave'],
    },
    'Electromagnetism': {
      prerequisites: ['Calculus', 'Vector calculus', 'Classical mechanics'],
      related: ['Maxwell\'s equations', 'Electric field', 'Magnetic field', 'Electromagnetic radiation'],
    },
    'Maxwell\'s equations': {
      prerequisites: ['Electromagnetism', 'Vector calculus', 'Partial derivative'],
      related: ['Gauss\'s law', 'Faraday\'s law of induction', 'Ampère\'s circuital law'],
    },
    'Thermodynamics': {
      prerequisites: ['Classical mechanics', 'Energy', 'Calculus'],
      related: ['Entropy', 'Statistical mechanics', 'Heat capacity', 'Carnot cycle'],
    },
    'Statistical mechanics': {
      prerequisites: ['Thermodynamics', 'Probability', 'Combinatorics'],
      related: ['Partition function (statistical mechanics)', 'Entropy', 'Boltzmann distribution'],
    },
    'Particle physics': {
      prerequisites: ['Quantum mechanics', 'Special relativity', 'Electromagnetism'],
      related: ['Standard Model', 'Higgs boson', 'Quantum field theory'],
    },
    'Standard Model': {
      prerequisites: ['Particle physics', 'Quantum field theory', 'Gauge theory'],
      related: ['Higgs boson', 'Elementary particle', 'Fundamental interaction'],
    },
    'Black hole': {
      prerequisites: ['General relativity', 'Spacetime', 'Gravitation'],
      related: ['Event horizon', 'Schwarzschild metric', 'Hawking radiation'],
    },
    'Noether\'s theorem': {
      prerequisites: ['Lagrangian mechanics', 'Symmetry (physics)', 'Calculus'],
      related: ['Conservation law', 'Action (physics)', 'Gauge symmetry'],
    },
  };

  const LEARNING_PATHS = [
    {
      title: 'Classical foundations',
      description: 'A route from forces to analytical mechanics.',
      topics: ['Classical mechanics', 'Newton\'s laws of motion', 'Lagrangian mechanics', 'Hamiltonian mechanics'],
    },
    {
      title: 'Quantum pathway',
      description: 'Build the mathematics and concepts behind quantum systems.',
      topics: ['Quantum mechanics', 'Schrödinger equation', 'Uncertainty principle', 'Quantum field theory'],
    },
    {
      title: 'Relativity pathway',
      description: 'Move from Lorentz transformations to curved spacetime.',
      topics: ['Special relativity', 'Lorentz transformation', 'General relativity', 'Black hole'],
    },
    {
      title: 'Thermal physics',
      description: 'Connect energy laws to microscopic statistics.',
      topics: ['Thermodynamics', 'Entropy', 'Statistical mechanics', 'Partition function (statistical mechanics)'],
    },
  ];

  const FEATURE_PREFERENCES_KEY = 'betterwiki.physics.v1';
  const DEFAULT_FEATURE_PREFERENCES = Object.freeze({
    homeDiscovery: true,
    searchRanking: true,
    conceptMaps: true,
    equationTools: true,
    symbolHints: true,
  });

  const KEYWORDS = [
    'physics', 'quantum', 'relativ', 'mechanics', 'field', 'particle', 'wave',
    'energy', 'force', 'mass', 'momentum', 'space', 'time', 'thermal', 'entropy',
    'matter', 'electric', 'magnetic', 'electromagnetic', 'astronom', 'cosmo',
    'symmetry', 'tensor', 'operator', 'theory', 'equation', 'boson', 'fermion',
    'photon', 'electron', 'nuclear', 'radiation', 'thermodynamic', 'dynamics',
  ];

  function normalize(value) {
    return String(value || '').trim().toLocaleLowerCase('en').replace(/[’‘]/g, '\'');
  }

  function physicsScore(page) {
    const title = normalize(page.title);
    const description = normalize(page.description);
    const categories = normalize((page.categories || []).join(' '));
    let score = page.physicsBoost ? 8 : 0;
    if (Object.hasOwn(TOPICS, title)) score += 15;
    if (Object.keys(CONNECTIONS).some((topic) => normalize(topic) === title)) score += 8;
    for (const keyword of KEYWORDS) {
      if (title.includes(keyword)) score += 3;
      if (description.includes(keyword)) score += 1;
      if (categories.includes(keyword)) score += 1;
    }
    return score;
  }

  function mergeSearchResults(...groups) {
    const merged = new Map();
    for (const group of groups) {
      for (const page of group || []) {
        const key = normalize(page.title);
        const existing = merged.get(key);
        merged.set(key, existing ? {
          ...existing,
          ...page,
          physicsBoost: existing.physicsBoost || page.physicsBoost,
          index: Math.min(existing.index ?? 999, page.index ?? 999),
        } : page);
      }
    }
    return [...merged.values()]
      .sort((a, b) => physicsScore(b) - physicsScore(a) || (a.index ?? 999) - (b.index ?? 999))
      .slice(0, 10);
  }

  function conceptContext(title, linkedTitles = []) {
    const known = Object.entries(CONNECTIONS).find(([topic]) => normalize(topic) === normalize(title));
    const prerequisites = known ? [...known[1].prerequisites] : [];
    const curatedRelated = known ? [...known[1].related] : [];
    const dynamicRelated = linkedTitles
      .filter((candidate) => normalize(candidate) !== normalize(title))
      .filter((candidate) => physicsScore({ title: candidate, description: '' }) >= 3)
      .slice(0, 20);
    return {
      description: Object.values(TOPICS).find(([topic]) => normalize(topic) === normalize(title))?.[1] || '',
      prerequisites: [...new Set(prerequisites)].slice(0, 5),
      related: [...new Set([...curatedRelated, ...dynamicRelated])].slice(0, 8),
    };
  }

  function normalizeFeaturePreferences(value) {
    const source = value && typeof value === 'object' ? value : {};
    return Object.fromEntries(Object.keys(DEFAULT_FEATURE_PREFERENCES).map((key) => [
      key,
      typeof source[key] === 'boolean' ? source[key] : DEFAULT_FEATURE_PREFERENCES[key],
    ]));
  }

  function loadFeaturePreferences(storage) {
    try {
      return normalizeFeaturePreferences(JSON.parse(storage?.getItem(FEATURE_PREFERENCES_KEY) || ''));
    } catch {
      return { ...DEFAULT_FEATURE_PREFERENCES };
    }
  }

  function saveFeaturePreferences(storage, preferences) {
    const normalized = normalizeFeaturePreferences(preferences);
    storage.setItem(FEATURE_PREFERENCES_KEY, JSON.stringify(normalized));
    return normalized;
  }

  return {
    DEFAULT_FEATURE_PREFERENCES,
    FEATURE_PREFERENCES_KEY,
    LEARNING_PATHS,
    TOPICS,
    conceptContext,
    loadFeaturePreferences,
    mergeSearchResults,
    normalize,
    normalizeFeaturePreferences,
    physicsScore,
    saveFeaturePreferences,
  };
});
