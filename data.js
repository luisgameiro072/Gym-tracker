// Plano Padrão: Upper / Lower (4 dias) + Dia 5 Opcional (Hipertrofia Intermédio)
const DEFAULT_WORKOUT_PLAN = [
  {
    id: 'day-1',
    shortName: 'Dia 1',
    title: 'Superior A',
    focus: 'Peito & Costas',
    optional: false,
    exercises: [
      { id: 'supino-inclinado-halteres', name: 'Supino Inclinado com Halteres', muscle: 'Peito', sets: 3, repMin: 8, repMax: 10, restSec: 120, note: 'RIR 1–2' },
      { id: 'remada-barra-maquina', name: 'Remada com Barra ou Máquina', muscle: 'Costas', sets: 3, repMin: 8, repMax: 10, restSec: 120, note: 'Pega neutra ou pronada' },
      { id: 'press-peito-maquina', name: 'Press de Peito em Máquina ou Fundos', muscle: 'Peito', sets: 3, repMin: 10, repMax: 12, restSec: 90, note: '' },
      { id: 'puxada-frente', name: 'Puxada à Frente (Lat Pulldown)', muscle: 'Costas', sets: 3, repMin: 10, repMax: 12, restSec: 90, note: '' },
      { id: 'elevacoes-laterais', name: 'Elevações Laterais (Halteres ou Polia)', muscle: 'Ombros', sets: 3, repMin: 12, repMax: 15, restSec: 60, note: 'RIR 0–1' },
      { id: 'curl-biceps-ez', name: 'Curl de Bíceps (Barra EZ)', muscle: 'Bíceps', sets: 3, repMin: 10, repMax: 12, restSec: 60, note: 'Opcional: supersérie com Tríceps' },
      { id: 'extensao-triceps-corda', name: 'Extensão de Tríceps na Polia (Corda)', muscle: 'Tríceps', sets: 3, repMin: 10, repMax: 12, restSec: 60, note: 'Opcional: supersérie com Bíceps' }
    ]
  },
  {
    id: 'day-2',
    shortName: 'Dia 2',
    title: 'Inferior A',
    focus: 'Quadríceps',
    optional: false,
    exercises: [
      { id: 'agachamento-hack', name: 'Agachamento Livre ou Hack Squat', muscle: 'Quadríceps', sets: 3, repMin: 6, repMax: 8, restSec: 150, note: 'Aquecer 2–3 séries progressivas' },
      { id: 'rdl', name: 'Peso Morto Romeno (RDL)', muscle: 'Isquiotibiais', sets: 3, repMin: 8, repMax: 10, restSec: 120, note: 'Halteres ou barra' },
      { id: 'leg-press', name: 'Prensa de Pernas (Leg Press)', muscle: 'Quadríceps', sets: 3, repMin: 10, repMax: 12, restSec: 90, note: '' },
      { id: 'leg-extension', name: 'Extensora de Pernas (Leg Extension)', muscle: 'Quadríceps', sets: 3, repMin: 12, repMax: 15, restSec: 75, note: 'RIR 0–1' },
      { id: 'gemeos-em-pe', name: 'Gémeos em Pé', muscle: 'Gémeos', sets: 4, repMin: 12, repMax: 15, restSec: 60, note: 'Pausa 1s no alongamento' },
      { id: 'crunch-polia', name: 'Crunch na Polia ou Elevação de Pernas', muscle: 'Core', sets: 3, repMin: 12, repMax: 15, restSec: 60, note: '' }
    ]
  },
  {
    id: 'day-3',
    shortName: 'Dia 3',
    title: 'Superior B',
    focus: 'Costas & Ombros',
    optional: false,
    exercises: [
      { id: 'elevacoes-puxada-neutra', name: 'Elevações (Pull-Ups) ou Puxada Neutra', muscle: 'Costas', sets: 3, repMin: 8, repMax: 10, restSec: 120, note: '' },
      { id: 'desenvolvimento-ombros', name: 'Desenvolvimento de Ombros', muscle: 'Ombros', sets: 3, repMin: 8, repMax: 10, restSec: 120, note: 'Halteres ou máquina' },
      { id: 'remada-baixa-unilateral', name: 'Remada Baixa na Polia ou Unilateral', muscle: 'Costas', sets: 3, repMin: 10, repMax: 12, restSec: 90, note: '' },
      { id: 'aberturas-peito', name: 'Aberturas de Peito (Peck Deck / Cabos)', muscle: 'Peito', sets: 3, repMin: 12, repMax: 15, restSec: 75, note: 'RIR 0–1' },
      { id: 'face-pull', name: 'Face Pull ou Crucifixo Invertido', muscle: 'Ombros', sets: 3, repMin: 12, repMax: 15, restSec: 60, note: 'Posterior de ombro' },
      { id: 'curl-martelo', name: 'Curl Martelo com Halteres', muscle: 'Bíceps', sets: 3, repMin: 10, repMax: 12, restSec: 60, note: 'Opcional: supersérie com Tríceps' },
      { id: 'triceps-acima-cabeca', name: 'Tríceps Acima da Cabeça na Polia', muscle: 'Tríceps', sets: 3, repMin: 10, repMax: 12, restSec: 60, note: 'Opcional: supersérie com Bíceps' }
    ]
  },
  {
    id: 'day-4',
    shortName: 'Dia 4',
    title: 'Inferior B',
    focus: 'Isquiotibiais & Glúteos',
    optional: false,
    exercises: [
      { id: 'curl-femoral', name: 'Curl Femoral Sentado ou Deitado', muscle: 'Isquiotibiais', sets: 3, repMin: 10, repMax: 12, restSec: 90, note: '' },
      { id: 'agachamento-bulgaro', name: 'Agachamento Búlgaro ou Afundos', muscle: 'Quadríceps', sets: 3, repMin: 8, repMax: 10, restSec: 120, note: 'Reps por perna' },
      { id: 'hip-thrust', name: 'Hip Thrust (Barra ou Máquina)', muscle: 'Glúteos', sets: 3, repMin: 8, repMax: 12, restSec: 120, note: 'Pausa 1s no topo' },
      { id: 'leg-extension-b', name: 'Extensora de Pernas (Leg Extension)', muscle: 'Quadríceps', sets: 3, repMin: 12, repMax: 15, restSec: 75, note: 'RIR 0–1' },
      { id: 'gemeos-sentado', name: 'Gémeos Sentado', muscle: 'Gémeos', sets: 4, repMin: 12, repMax: 15, restSec: 60, note: '' },
      { id: 'prancha-abwheel', name: 'Prancha ou Ab Wheel', muscle: 'Core', sets: 3, repMin: 12, repMax: 20, restSec: 60, note: 'Usa reps ou segundos' }
    ]
  },
  {
    id: 'day-5',
    shortName: 'Dia 5',
    title: 'Opcional',
    focus: 'Ombros & Braços',
    optional: true,
    exercises: [
      { id: 'elevacoes-laterais-polia', name: 'Elevações Laterais na Polia', muscle: 'Ombros', sets: 4, repMin: 12, repMax: 15, restSec: 60, note: '' },
      { id: 'curl-inclinado', name: 'Curl Inclinado com Halteres', muscle: 'Bíceps', sets: 3, repMin: 10, repMax: 12, restSec: 75, note: '' },
      { id: 'extensao-triceps-barra', name: 'Extensão de Tríceps na Polia', muscle: 'Tríceps', sets: 3, repMin: 10, repMax: 12, restSec: 75, note: 'Barra reta ou corda' },
      { id: 'curl-scott', name: 'Curl no Banco Scott (Preacher)', muscle: 'Bíceps', sets: 3, repMin: 12, repMax: 15, restSec: 60, note: '' },
      { id: 'triceps-frances', name: 'Tríceps Francês (Halter ou Polia)', muscle: 'Tríceps', sets: 3, repMin: 12, repMax: 15, restSec: 60, note: '' },
      { id: 'posterior-ombro-peck', name: 'Posterior de Ombro (Peck Deck Invertido)', muscle: 'Ombros', sets: 3, repMin: 15, repMax: 15, restSec: 60, note: '' }
    ]
  }
];

// Metas de Nutrição Padrão (Hipertrofia)
const DEFAULT_NUTRITION_GOALS = {
  calories: 2600,
  protein: 165,
  carbs: 315,
  fat: 75
};

const MEAL_CATEGORIES = [
  { id: 'breakfast', label: 'Pequeno-almoço', icon: '☀️' },
  { id: 'lunch', label: 'Almoço', icon: '🍽️' },
  { id: 'dinner', label: 'Jantar', icon: '🌙' },
  { id: 'snacks', label: 'Snacks / Pós-treino', icon: '⚡' }
];

// Base de dados offline de alimentos comuns de ginásio em Portugal (valores por 100g)
const COMMON_FOODS_PT = [
  { id: 'pt-frango-grelhado', name: 'Peito de Frango Grelhado', brand: 'Base PT', kcal: 165, protein: 31, carbs: 0, fat: 3.6, defaultGrams: 150 },
  { id: 'pt-frango-cru', name: 'Peito de Frango (Cru)', brand: 'Base PT', kcal: 114, protein: 23.1, carbs: 0, fat: 1.9, defaultGrams: 150 },
  { id: 'pt-peru-peito', name: 'Peito de Peru Grelhado', brand: 'Base PT', kcal: 135, protein: 29.5, carbs: 0, fat: 1.6, defaultGrams: 150 },
  { id: 'pt-carne-vaca-magra', name: 'Bife de Vaca Magro / Carne Picada 5%', brand: 'Base PT', kcal: 158, protein: 26, carbs: 0, fat: 5.5, defaultGrams: 150 },
  { id: 'pt-salmao', name: 'Salmão Grelhado', brand: 'Base PT', kcal: 206, protein: 22.1, carbs: 0, fat: 12.4, defaultGrams: 150 },
  { id: 'pt-pescada', name: 'Pescada / Bacalhau Cozido', brand: 'Base PT', kcal: 96, protein: 20.5, carbs: 0, fat: 1.2, defaultGrams: 180 },
  { id: 'pt-atum-agua', name: 'Atum em Água (Escorrido)', brand: 'Base PT', kcal: 112, protein: 25.5, carbs: 0, fat: 0.8, defaultGrams: 120 },
  { id: 'pt-ovo', name: 'Ovo Inteiro (1 ovo ≈ 60g)', brand: 'Base PT', kcal: 143, protein: 12.6, carbs: 0.7, fat: 9.5, defaultGrams: 120 },
  { id: 'pt-claras', name: 'Claras de Ovo Líquidas', brand: 'Base PT', kcal: 52, protein: 10.9, carbs: 0.7, fat: 0.2, defaultGrams: 150 },
  { id: 'pt-whey', name: 'Proteína Whey (Concentrada/Isolada)', brand: 'Suplemento', kcal: 390, protein: 78, carbs: 7, fat: 5.5, defaultGrams: 30 },
  { id: 'pt-skyr', name: 'Skyr / Queijo Quark Natural 0%', brand: 'Laticínio', kcal: 63, protein: 11, carbs: 4, fat: 0.2, defaultGrams: 200 },
  { id: 'pt-iogurte-grego-light', name: 'Iogurte Grego Ligeiro Natural', brand: 'Laticínio', kcal: 68, protein: 8.5, carbs: 4.5, fat: 1.8, defaultGrams: 150 },
  { id: 'pt-leite-magro', name: 'Leite Magro', brand: 'Laticínio', kcal: 34, protein: 3.4, carbs: 4.9, fat: 0.2, defaultGrams: 250 },
  { id: 'pt-leite-meio-gordo', name: 'Leite Meio-Gordo', brand: 'Laticínio', kcal: 46, protein: 3.3, carbs: 4.8, fat: 1.6, defaultGrams: 250 },
  { id: 'pt-queijo-flamengo-light', name: 'Queijo Flamengo Light', brand: 'Laticínio', kcal: 248, protein: 28, carbs: 0.5, fat: 15, defaultGrams: 40 },
  { id: 'pt-fiambre-peru', name: 'Fiambre de Peru / Frango', brand: 'Base PT', kcal: 102, protein: 18, carbs: 2.5, fat: 2, defaultGrams: 60 },
  { id: 'pt-arroz-basmati-cozido', name: 'Arroz Basmati (Cozido)', brand: 'Base PT', kcal: 130, protein: 2.7, carbs: 28.2, fat: 0.3, defaultGrams: 200 },
  { id: 'pt-arroz-basmati-cru', name: 'Arroz Basmati (Cru)', brand: 'Base PT', kcal: 356, protein: 8.2, carbs: 78, fat: 0.7, defaultGrams: 80 },
  { id: 'pt-massa-cozida', name: 'Massa / Esparguete (Cozida)', brand: 'Base PT', kcal: 158, protein: 5.8, carbs: 30.9, fat: 0.9, defaultGrams: 200 },
  { id: 'pt-batata-doce', name: 'Batata Doce Cozida/Assada', brand: 'Base PT', kcal: 90, protein: 2, carbs: 20.7, fat: 0.1, defaultGrams: 200 },
  { id: 'pt-batata-cozida', name: 'Batata Branca Cozida', brand: 'Base PT', kcal: 86, protein: 1.9, carbs: 20, fat: 0.1, defaultGrams: 200 },
  { id: 'pt-aveia', name: 'Aveia em Flocos / Farinha de Aveia', brand: 'Base PT', kcal: 372, protein: 13.5, carbs: 59, fat: 7, defaultGrams: 60 },
  { id: 'pt-pao-integral', name: 'Pão Integral / Mistura', brand: 'Padaria', kcal: 247, protein: 9.5, carbs: 44, fat: 2.8, defaultGrams: 70 },
  { id: 'pt-tortilha-trigo', name: 'Wrap / Tortilha de Trigo', brand: 'Base PT', kcal: 305, protein: 8.2, carbs: 51, fat: 7, defaultGrams: 62 },
  { id: 'pt-feijao-preto', name: 'Feijão Preto / Encarnado Cozido', brand: 'Leguminosa', kcal: 114, protein: 7.6, carbs: 20, fat: 0.5, defaultGrams: 150 },
  { id: 'pt-grao-de-bico', name: 'Grão-de-Bico Cozido', brand: 'Leguminosa', kcal: 139, protein: 7.2, carbs: 22.5, fat: 2.1, defaultGrams: 150 },
  { id: 'pt-banana', name: 'Banana (1 média ≈ 120g)', brand: 'Fruta', kcal: 89, protein: 1.1, carbs: 22.8, fat: 0.3, defaultGrams: 120 },
  { id: 'pt-maca', name: 'Maçã (1 média ≈ 160g)', brand: 'Fruta', kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2, defaultGrams: 160 },
  { id: 'pt-frutos-vermelhos', name: 'Mirtilos / Frutos Vermelhos', brand: 'Fruta', kcal: 57, protein: 0.7, carbs: 14.5, fat: 0.3, defaultGrams: 100 },
  { id: 'pt-brocolos', name: 'Brócolos Cozidos', brand: 'Legumes', kcal: 35, protein: 2.4, carbs: 7.2, fat: 0.4, defaultGrams: 150 },
  { id: 'pt-salada-mista', name: 'Salada Mista / Legumes Salteados', brand: 'Legumes', kcal: 28, protein: 1.5, carbs: 4.5, fat: 0.3, defaultGrams: 150 },
  { id: 'pt-azeite', name: 'Azeite Virgem Extra (1 c. sopa ≈ 10g)', brand: 'Gordura', kcal: 884, protein: 0, carbs: 0, fat: 100, defaultGrams: 10 },
  { id: 'pt-manteiga-amendoim', name: 'Manteiga de Amendoim 100%', brand: 'Gordura', kcal: 598, protein: 25, carbs: 14, fat: 50, defaultGrams: 20 },
  { id: 'pt-abacate', name: 'Abacate', brand: 'Gordura', kcal: 160, protein: 2, carbs: 8.5, fat: 14.7, defaultGrams: 80 },
  { id: 'pt-amendoas', name: 'Amêndoas / Nozes Naturais', brand: 'Frutos Secos', kcal: 579, protein: 21.2, carbs: 21.6, fat: 49.9, defaultGrams: 30 },
  { id: 'pt-mel', name: 'Mel', brand: 'Base PT', kcal: 304, protein: 0.3, carbs: 82.4, fat: 0, defaultGrams: 15 }
];
