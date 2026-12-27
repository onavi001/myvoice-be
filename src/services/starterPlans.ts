// "Plan de inicio": rutinas probadas para quien empieza. Se arman al instante, sin IA: para un principiante la mejor
// rutina es casi siempre la misma (cuerpo completo, pocos básicos, progresión lenta) y pedírsela a la IA solo añade
// espera, coste y variación sin ventaja. La IA queda para quien escribe notas (lesiones, gustos) o ya entrena.
import mongoose from 'mongoose';
import {
  computeBmi,
  getBmiCategory,
  type RoutineEquipment,
  type RoutineGoal,
  type RoutineLevel,
} from './routineExercisePlan';

export type StarterFocus = 'equilibrado' | 'pierna_gluteo' | 'tren_superior';

export type StarterPlanInput = {
  name: string;
  goal: RoutineGoal;
  days: number;
  equipment: RoutineEquipment;
  focus: StarterFocus;
  sessionDurationMin: number;
  heightCm: number;
  weightKg: number;
};

/** Principiante sin notas: el plan de inicio. Con notas (una lesión, un gusto) la IA sí aporta. */
export function shouldUseStarterPlan(input: { level: RoutineLevel; notes: string }): boolean {
  return input.level === 'principiante' && input.notes.trim() === '';
}

type Slot =
  | 'squat'
  | 'hinge'
  | 'glute'
  | 'lunge'
  | 'abductor'
  | 'calves'
  | 'pushH'
  | 'pushV'
  | 'pullH'
  | 'pullV'
  | 'lateral'
  | 'biceps'
  | 'triceps'
  | 'plank'
  | 'deadbug';

type Kind = 'compound' | 'accessory' | 'core';

type Move = { name: string; muscles: string[]; tip: string; timed?: boolean };

type SlotMoves = { kind: Kind } & Record<RoutineEquipment, Move>;

const move = (name: string, muscles: string[], tip: string, timed = false): Move => ({ name, muscles, tip, timed });

const sameEverywhere = (kind: Kind, m: Move): SlotMoves => ({ kind, gym: m, pesas: m, casa: m });

/** Un ejercicio por patrón de movimiento y lugar. Nombres sencillos y una sola clave de técnica. */
const MOVES: Record<Slot, SlotMoves> = {
  squat: {
    kind: 'compound',
    gym: move(
      'Prensa de piernas',
      ['Piernas', 'Glúteos'],
      'Baja hasta que las rodillas formen un ángulo recto, sin despegar la espalda del respaldo.'
    ),
    pesas: move(
      'Sentadilla goblet',
      ['Piernas', 'Glúteos'],
      'Sujeta la mancuerna pegada al pecho y baja como si te sentaras, con el pecho alto.'
    ),
    casa: move(
      'Sentadilla',
      ['Piernas', 'Glúteos'],
      'Baja como si te sentaras en una silla, con los talones apoyados y el pecho alto.'
    ),
  },
  hinge: {
    kind: 'compound',
    gym: move(
      'Peso muerto rumano con mancuernas',
      ['Isquiotibiales', 'Glúteos'],
      'Lleva la cadera hacia atrás con la espalda recta; baja hasta sentir el estiramiento detrás del muslo.'
    ),
    pesas: move(
      'Peso muerto rumano con mancuernas',
      ['Isquiotibiales', 'Glúteos'],
      'Lleva la cadera hacia atrás con la espalda recta; baja hasta sentir el estiramiento detrás del muslo.'
    ),
    casa: move(
      'Buenos días sin peso',
      ['Isquiotibiales', 'Glúteos'],
      'Manos en el pecho, rodillas un poco flexionadas: inclínate llevando la cadera hacia atrás, espalda recta.'
    ),
  },
  glute: {
    kind: 'compound',
    gym: move(
      'Hip thrust con barra',
      ['Glúteos'],
      'Espalda alta apoyada en el banco; sube la cadera apretando el glúteo, sin arquear la zona lumbar. Empieza con la barra sola.'
    ),
    pesas: move(
      'Hip thrust con mancuerna',
      ['Glúteos'],
      'Espalda alta en el sofá o un banco y la mancuerna sobre la cadera; sube apretando el glúteo.'
    ),
    casa: move(
      'Puente de glúteo',
      ['Glúteos'],
      'Acostado boca arriba, pies cerca del glúteo: sube la cadera apretando el glúteo y aguanta un segundo arriba.'
    ),
  },
  lunge: {
    kind: 'compound',
    gym: move(
      'Zancada atrás con mancuernas',
      ['Piernas', 'Glúteos'],
      'Da un paso largo hacia atrás y baja la rodilla de atrás casi al suelo; el peso en el pie de delante.'
    ),
    pesas: move(
      'Zancada atrás con mancuernas',
      ['Piernas', 'Glúteos'],
      'Da un paso largo hacia atrás y baja la rodilla de atrás casi al suelo; el peso en el pie de delante.'
    ),
    casa: move(
      'Zancada atrás',
      ['Piernas', 'Glúteos'],
      'Da un paso largo hacia atrás y baja la rodilla de atrás casi al suelo. Apóyate en una pared si lo necesitas.'
    ),
  },
  abductor: {
    kind: 'accessory',
    gym: move(
      'Abducción de cadera en máquina',
      ['Abductores', 'Glúteos'],
      'Abre las piernas despacio y vuelve controlando, sin rebotar.'
    ),
    pesas: move(
      'Abducción de cadera con banda',
      ['Abductores', 'Glúteos'],
      'Banda sobre las rodillas, sentado: abre las rodillas contra la banda y vuelve despacio.'
    ),
    casa: move(
      'Abducción de cadera acostado de lado',
      ['Abductores', 'Glúteos'],
      'De lado, cuerpo en línea: sube la pierna de arriba sin girar la cadera y bájala despacio.'
    ),
  },
  calves: {
    kind: 'accessory',
    gym: move(
      'Elevación de talones en máquina',
      ['Pantorrillas'],
      'Sube de puntillas lo más alto que puedas y baja despacio hasta estirar.'
    ),
    pesas: move(
      'Elevación de talones con mancuernas',
      ['Pantorrillas'],
      'Sube de puntillas lo más alto que puedas y baja despacio hasta estirar.'
    ),
    casa: move(
      'Elevación de talones',
      ['Pantorrillas'],
      'Sube de puntillas lo más alto que puedas y baja despacio. Apóyate en una pared para el equilibrio.'
    ),
  },
  pushH: {
    kind: 'compound',
    gym: move(
      'Press de pecho en máquina',
      ['Pecho', 'Tríceps'],
      'Empuja hasta casi estirar los brazos y vuelve despacio, con los hombros abajo y atrás.'
    ),
    pesas: move(
      'Press de pecho en el suelo con mancuernas',
      ['Pecho', 'Tríceps'],
      'Acostado en el suelo, baja las mancuernas hasta que los codos toquen el piso y empuja hacia arriba.'
    ),
    casa: move(
      'Flexiones inclinadas',
      ['Pecho', 'Tríceps'],
      'Manos en una mesa o el sofá y el cuerpo recto como una tabla. Cuanto más alto el apoyo, más fácil.'
    ),
  },
  pushV: {
    kind: 'compound',
    gym: move(
      'Press de hombro con mancuernas',
      ['Hombros', 'Tríceps'],
      'Sentado con la espalda apoyada, sube las mancuernas sin arquear la espalda.'
    ),
    pesas: move(
      'Press de hombro con mancuernas',
      ['Hombros', 'Tríceps'],
      'Sentado con la espalda recta, sube las mancuernas sin arquear la espalda.'
    ),
    casa: move(
      'Flexiones pica con manos en una silla',
      ['Hombros', 'Tríceps'],
      'Cadera alta formando una V invertida: dobla los codos acercando la cabeza a la silla.'
    ),
  },
  pullH: {
    kind: 'compound',
    gym: move(
      'Remo sentado en polea',
      ['Espalda', 'Bíceps'],
      'Pecho alto: lleva el agarre hacia el ombligo juntando las escápulas, sin balancearte.'
    ),
    pesas: move(
      'Remo con mancuerna a una mano',
      ['Espalda', 'Bíceps'],
      'Apoya mano y rodilla en una silla y tira de la mancuerna hacia la cadera, con el codo pegado.'
    ),
    casa: move(
      'Remo con mochila',
      ['Espalda', 'Bíceps'],
      'Mochila con libros o botellas: inclínate con la espalda recta y llévala hacia el ombligo.'
    ),
  },
  pullV: {
    kind: 'compound',
    gym: move(
      'Jalón al pecho',
      ['Espalda', 'Bíceps'],
      'Baja la barra hacia la parte alta del pecho llevando los codos hacia abajo; no tires con el cuello.'
    ),
    pesas: move(
      'Remo inclinado con dos mancuernas',
      ['Espalda', 'Bíceps'],
      'Inclínate con la espalda recta y las rodillas un poco dobladas; lleva las mancuernas hacia la cadera.'
    ),
    casa: move(
      'Superman en Y',
      ['Espalda', 'Hombros'],
      'Boca abajo con los brazos en Y: despega pecho y brazos del suelo, aguanta un segundo y baja.'
    ),
  },
  lateral: {
    kind: 'accessory',
    gym: move(
      'Elevaciones laterales con mancuernas',
      ['Hombros'],
      'Sube los brazos hacia los lados hasta la altura del hombro, con los codos un poco doblados.'
    ),
    pesas: move(
      'Elevaciones laterales con mancuernas',
      ['Hombros'],
      'Sube los brazos hacia los lados hasta la altura del hombro, con los codos un poco doblados.'
    ),
    casa: move(
      'Elevaciones laterales con botellas',
      ['Hombros'],
      'Una botella de agua en cada mano: sube los brazos hacia los lados hasta la altura del hombro.'
    ),
  },
  biceps: {
    kind: 'accessory',
    gym: move(
      'Curl de bíceps con mancuernas',
      ['Bíceps'],
      'Codos pegados al cuerpo: sube sin balancearte y baja despacio.'
    ),
    pesas: move(
      'Curl de bíceps con mancuernas',
      ['Bíceps'],
      'Codos pegados al cuerpo: sube sin balancearte y baja despacio.'
    ),
    casa: move(
      'Curl de bíceps con mochila',
      ['Bíceps'],
      'Sujeta la mochila por las asas con los codos pegados al cuerpo; sube y baja despacio.'
    ),
  },
  triceps: {
    kind: 'accessory',
    gym: move(
      'Extensión de tríceps en polea',
      ['Tríceps'],
      'Codos quietos pegados al cuerpo: estira los brazos hacia abajo y vuelve despacio.'
    ),
    pesas: move(
      'Extensión de tríceps con mancuerna',
      ['Tríceps'],
      'Mancuerna sobre la cabeza con las dos manos: bájala por detrás doblando solo los codos.'
    ),
    casa: move(
      'Fondos en silla',
      ['Tríceps'],
      'Manos en el borde de una silla firme: baja doblando los codos hacia atrás. Con las rodillas dobladas es más fácil.'
    ),
  },
  plank: sameEverywhere(
    'core',
    move(
      'Plancha',
      ['Core'],
      'Apoyado en antebrazos y puntas de los pies, cuerpo recto: aprieta abdomen y glúteos.',
      true
    )
  ),
  deadbug: sameEverywhere(
    'core',
    move(
      'Bicho muerto',
      ['Core'],
      'Boca arriba, brazos y rodillas arriba: estira brazo y pierna contrarios sin despegar la zona lumbar del suelo. Cuenta cada lado.'
    )
  ),
};

/** Variantes de bajo impacto para obesidad (rodillas y espalda primero, sin saltos). */
const LOW_IMPACT: Partial<Record<Slot, Move>> = {
  lunge: move(
    'Step-up a un escalón bajo',
    ['Piernas', 'Glúteos'],
    'Sube a un escalón bajo apoyando todo el pie y baja despacio; agárrate de algo si lo necesitas.'
  ),
  plank: move(
    'Plancha con rodillas apoyadas',
    ['Core'],
    'Antebrazos y rodillas en el suelo, cuerpo recto de rodillas a cabeza: aprieta el abdomen.',
    true
  ),
};
const LOW_IMPACT_HOME_SQUAT = move(
  'Sentadilla a una silla',
  ['Piernas', 'Glúteos'],
  'Siéntate despacio en una silla y levántate sin impulso, empujando con los talones.'
);

/**
 * Plan intermedio (graduación): variantes más difíciles de los básicos. Lo que no aparece aquí se mantiene; con
 * obesidad se usan las del plan de inicio (bajo impacto).
 */
const HARDER: Partial<Record<Slot, Partial<Record<RoutineEquipment, Move>>>> = {
  squat: {
    gym: move(
      'Sentadilla con barra',
      ['Piernas', 'Glúteos'],
      'Barra sobre la parte alta de la espalda: baja con el pecho alto hasta que los muslos queden paralelos al suelo.'
    ),
    pesas: move(
      'Sentadilla búlgara con mancuernas',
      ['Piernas', 'Glúteos'],
      'Pie de atrás sobre una silla o banco: baja la rodilla de atrás hacia el suelo con el torso recto. Cuenta cada pierna.'
    ),
    casa: move(
      'Sentadilla búlgara',
      ['Piernas', 'Glúteos'],
      'Pie de atrás sobre una silla: baja la rodilla de atrás hacia el suelo con el torso recto. Cuenta cada pierna.'
    ),
  },
  hinge: {
    gym: move(
      'Peso muerto rumano con barra',
      ['Isquiotibiales', 'Glúteos'],
      'Barra pegada a las piernas: lleva la cadera hacia atrás con la espalda recta hasta media espinilla.'
    ),
    casa: move(
      'Peso muerto a una pierna',
      ['Isquiotibiales', 'Glúteos'],
      'De pie sobre una pierna, inclínate con la espalda recta llevando la otra hacia atrás. Apóyate en una pared si lo necesitas.'
    ),
  },
  glute: {
    casa: move(
      'Puente de glúteo a una pierna',
      ['Glúteos'],
      'Boca arriba con una pierna estirada: sube la cadera empujando con el otro talón y aguanta un segundo. Cuenta cada lado.'
    ),
  },
  lunge: {
    gym: move(
      'Zancada caminando con mancuernas',
      ['Piernas', 'Glúteos'],
      'Pasos largos hacia delante bajando la rodilla de atrás casi al suelo; el torso recto.'
    ),
    pesas: move(
      'Zancada caminando con mancuernas',
      ['Piernas', 'Glúteos'],
      'Pasos largos hacia delante bajando la rodilla de atrás casi al suelo; el torso recto.'
    ),
    casa: move(
      'Zancada atrás con mochila',
      ['Piernas', 'Glúteos'],
      'Con la mochila cargada en la espalda, da un paso largo hacia atrás y baja la rodilla casi al suelo.'
    ),
  },
  pushH: {
    gym: move(
      'Press de banca con mancuernas',
      ['Pecho', 'Tríceps'],
      'En un banco plano, baja las mancuernas a los lados del pecho y empuja sin chocarlas arriba.'
    ),
    casa: move(
      'Flexiones',
      ['Pecho', 'Tríceps'],
      'Manos bajo los hombros y cuerpo recto: baja el pecho casi al suelo. Si no llegas, apoya las rodillas en las últimas.'
    ),
  },
  pushV: {
    casa: move(
      'Flexiones pica',
      ['Hombros', 'Tríceps'],
      'Manos y pies en el suelo con la cadera alta: dobla los codos acercando la cabeza al suelo.'
    ),
  },
  pullV: {
    gym: move(
      'Dominadas asistidas en máquina',
      ['Espalda', 'Bíceps'],
      'Elige el contrapeso que te deje hacer las repeticiones con buena técnica: sube el pecho hacia la barra.'
    ),
    casa: move(
      'Superman en W con pausa',
      ['Espalda'],
      'Boca abajo: lleva los codos hacia las costillas formando una W, aprieta la espalda 2 segundos y baja.'
    ),
  },
};

const CARDIO: Record<RoutineEquipment, Move> & { jumping: Move } = {
  gym: move('Bicicleta estática', ['Cardio'], 'Ritmo en el que puedas hablar con frases cortas.', true),
  pesas: move(
    'Marcha rápida en el sitio',
    ['Cardio'],
    'Sube las rodillas y mueve los brazos; ritmo en el que puedas hablar con frases cortas.',
    true
  ),
  casa: move(
    'Marcha rápida en el sitio',
    ['Cardio'],
    'Sube las rodillas y mueve los brazos; ritmo en el que puedas hablar con frases cortas.',
    true
  ),
  jumping: move(
    'Jumping jacks',
    ['Cardio'],
    'Abre y cierra piernas y brazos a buen ritmo, cayendo suave sobre la punta de los pies.',
    true
  ),
};

type DayTemplate = { name: string; kind: 'full' | 'lower' | 'upper'; slots: Slot[] };

// Cada lista va por prioridad: con poco tiempo se quitan los últimos. Se ordenan al final (básicos, accesorios, core).
const FULL: Record<StarterFocus, DayTemplate[]> = {
  equilibrado: [
    { name: 'Cuerpo completo A', kind: 'full', slots: ['squat', 'pushH', 'pullH', 'glute', 'plank', 'calves'] },
    { name: 'Cuerpo completo B', kind: 'full', slots: ['hinge', 'pushV', 'pullV', 'lunge', 'deadbug', 'biceps'] },
    { name: 'Cuerpo completo C', kind: 'full', slots: ['squat', 'pullV', 'pushH', 'hinge', 'plank', 'triceps'] },
  ],
  pierna_gluteo: [
    { name: 'Pierna y glúteo A', kind: 'full', slots: ['squat', 'glute', 'pushH', 'pullH', 'abductor', 'plank'] },
    { name: 'Pierna y glúteo B', kind: 'full', slots: ['hinge', 'lunge', 'pullV', 'glute', 'pushV', 'deadbug'] },
    { name: 'Pierna y glúteo C', kind: 'full', slots: ['glute', 'squat', 'pullH', 'abductor', 'pushV', 'plank'] },
  ],
  tren_superior: [
    { name: 'Tren superior y pierna A', kind: 'full', slots: ['pushH', 'pullH', 'squat', 'pushV', 'plank', 'biceps'] },
    {
      name: 'Tren superior y pierna B',
      kind: 'full',
      slots: ['pullV', 'pushH', 'hinge', 'lateral', 'deadbug', 'triceps'],
    },
    {
      name: 'Tren superior y pierna C',
      kind: 'full',
      slots: ['pushH', 'pullV', 'squat', 'lateral', 'plank', 'biceps'],
    },
  ],
};

const LOWER_A: DayTemplate = {
  name: 'Pierna A',
  kind: 'lower',
  slots: ['squat', 'hinge', 'glute', 'calves', 'plank', 'abductor'],
};
const LOWER_B: DayTemplate = {
  name: 'Pierna B',
  kind: 'lower',
  slots: ['hinge', 'lunge', 'glute', 'abductor', 'deadbug', 'calves'],
};
const UPPER_A: DayTemplate = {
  name: 'Tren superior A',
  kind: 'upper',
  slots: ['pushH', 'pullH', 'pushV', 'pullV', 'deadbug', 'triceps'],
};
const UPPER_B: DayTemplate = {
  name: 'Tren superior B',
  kind: 'upper',
  slots: ['pullV', 'pushH', 'pullH', 'lateral', 'plank', 'biceps'],
};

/** Cuatro días de fuerza: pierna y tren superior alternos; el enfoque cambia el cuarto día. */
function fourDays(focus: StarterFocus): DayTemplate[] {
  if (focus === 'pierna_gluteo') return [LOWER_A, UPPER_A, LOWER_B, FULL.pierna_gluteo[0]];
  if (focus === 'tren_superior') return [UPPER_A, LOWER_A, UPPER_B, FULL.tren_superior[0]];
  return [LOWER_A, UPPER_A, LOWER_B, UPPER_B];
}

const ACTIVE_DAY = 'Cardio suave y movilidad';

/** Días de fuerza en orden; null es un día de cardio suave y movilidad (más de 4 días no suma fuerza). */
function weekTemplates(days: number, focus: StarterFocus): Array<DayTemplate | null> {
  if (days <= 3) return FULL[focus].slice(0, days);
  const [a, b, c, d] = fourDays(focus);
  if (days === 4) return [a, b, c, d];
  if (days === 5) return [a, b, null, c, d];
  if (days === 6) return [a, b, null, c, d, null];
  return [a, b, null, c, d, null, null];
}

function exercisesPerSession(sessionDurationMin: number): number {
  if (sessionDurationMin <= 30) return 4;
  if (sessionDurationMin <= 45) return 5;
  return 6;
}

type Scheme = { sets: number; reps: number; rest: string };

type Tier = 'starter' | 'intermediate';

/** Plan intermedio: una serie más en los básicos y en los accesorios, planchas más largas. */
function intermediateScheme(goal: RoutineGoal, kind: Kind, slot: Slot, equipment: RoutineEquipment): Scheme {
  if (slot === 'plank') return { sets: 3, reps: goal === 'resistencia' ? 45 : 40, rest: '45' };
  if (slot === 'deadbug') return { sets: 3, reps: 10, rest: '45' };
  if (slot === 'calves') return { sets: 4, reps: 15, rest: '45' };
  if (kind === 'accessory') {
    if (goal === 'fuerza') return { sets: 3, reps: 10, rest: '60' };
    if (goal === 'resistencia') return { sets: 3, reps: 15, rest: '45' };
    return { sets: 3, reps: 12, rest: '60' };
  }
  const bodyweightBonus = equipment === 'casa' ? 2 : 0;
  if (goal === 'fuerza') return { sets: 4, reps: 6 + bodyweightBonus, rest: '150' };
  if (goal === 'resistencia') return { sets: 4, reps: 15, rest: '45' };
  return { sets: 4, reps: 10 + bodyweightBonus, rest: '90' };
}

function schemeFor(goal: RoutineGoal, kind: Kind, slot: Slot, equipment: RoutineEquipment): Scheme {
  if (slot === 'plank') return { sets: 3, reps: goal === 'resistencia' ? 30 : 20, rest: '45' };
  if (slot === 'deadbug') return { sets: 3, reps: 8, rest: '45' };
  if (slot === 'calves') return { sets: 3, reps: 15, rest: '45' };
  if (kind === 'accessory') {
    if (goal === 'fuerza') return { sets: 2, reps: 12, rest: '60' };
    if (goal === 'resistencia') return { sets: 2, reps: 15, rest: '45' };
    return { sets: 3, reps: 12, rest: '60' };
  }
  // Con el peso del cuerpo hacen falta más repeticiones para el mismo esfuerzo.
  const bodyweightBonus = equipment === 'casa' ? 2 : 0;
  if (goal === 'fuerza') return { sets: 3, reps: 8 + bodyweightBonus, rest: '120' };
  if (goal === 'resistencia') return { sets: 3, reps: 15, rest: '45' };
  return { sets: 3, reps: 10 + bodyweightBonus, rest: '90' };
}

const KIND_ORDER: Record<Kind | 'cardio', number> = { compound: 0, accessory: 1, core: 2, cardio: 3 };

type Exercise = {
  _id: string;
  name: string;
  muscleGroup: string[];
  sets: number;
  reps: number;
  repsUnit: 'count' | 'seconds';
  weightUnit: 'kg';
  weight: number;
  rest: string;
  tips: string[];
  notes: string;
  circuitId: string;
  completed: boolean;
  videos: string[];
};

const newId = () => new mongoose.Types.ObjectId().toString();

function toExercise(m: Move, scheme: Scheme): Exercise {
  return {
    _id: newId(),
    name: m.name,
    muscleGroup: [...m.muscles],
    sets: scheme.sets,
    reps: scheme.reps,
    repsUnit: m.timed ? 'seconds' : 'count',
    weightUnit: 'kg',
    weight: 0,
    rest: scheme.rest,
    tips: [m.tip],
    notes: '',
    circuitId: '',
    completed: false,
    videos: [],
  };
}

const WARMUP: Record<RoutineEquipment, string[]> = {
  gym: [
    '5 min de bici o caminadora suave',
    '10 sentadillas sin peso y 10 círculos de brazos',
    'Una serie ligera del primer ejercicio',
  ],
  pesas: [
    '3 min de marcha en el sitio',
    '10 sentadillas sin peso y 10 círculos de brazos',
    'Una serie ligera del primer ejercicio',
  ],
  casa: ['3 min de marcha en el sitio', '10 círculos de cadera y 10 de brazos', '10 sentadillas lentas'],
};

const BEGINNER_GUIDE =
  'Plan de inicio. Las primeras dos semanas usa un peso con el que te sobren 2 o 3 repeticiones y cuida la técnica. ' +
  'Cuando completes todas las series con facilidad, la app te sugerirá subir.';

const INTERMEDIATE_GUIDE =
  'Plan intermedio. Ya dominas la técnica: usa un peso con el que las dos últimas repeticiones cuesten. ' +
  'Cuando completes todas las series con buena técnica, sube un poco el peso o la dificultad.';

const DAY_SUMMARY: Record<DayTemplate['kind'], string> = {
  full: 'Cuerpo completo: un ejercicio por grupo grande para practicar los movimientos básicos varias veces por semana.',
  lower: 'Piernas y glúteo, más core.',
  upper: 'Pecho, espalda, hombros y brazos, más core.',
};

const FOCUS_NOTE: Record<StarterFocus, string> = {
  equilibrado: '',
  pierna_gluteo: ' Con más trabajo de pierna y glúteo, como pediste.',
  tren_superior: ' Con más trabajo de tren superior, como pediste.',
};

function strengthDay(
  template: DayTemplate,
  input: StarterPlanInput,
  lowImpact: boolean,
  jumpsOk: boolean,
  tier: Tier = 'starter'
) {
  const base = exercisesPerSession(input.sessionDurationMin);
  // El plan intermedio suma un ejercicio por sesión, con tope en los 6 de cada plantilla.
  const perSession = tier === 'intermediate' ? Math.min(6, base + 1) : base;
  const withCardio = input.goal === 'resistencia';
  const slots = template.slots.slice(0, withCardio ? perSession - 1 : perSession);

  const chosen = slots.map((slot) => {
    const { kind } = MOVES[slot];
    let m = MOVES[slot][input.equipment];
    if (lowImpact) m = (slot === 'squat' && input.equipment === 'casa' ? LOW_IMPACT_HOME_SQUAT : LOW_IMPACT[slot]) ?? m;
    else if (tier === 'intermediate') m = HARDER[slot]?.[input.equipment] ?? m;
    const scheme =
      tier === 'intermediate'
        ? intermediateScheme(input.goal, kind, slot, input.equipment)
        : schemeFor(input.goal, kind, slot, input.equipment);
    return { order: KIND_ORDER[kind], exercise: toExercise(m, scheme) };
  });

  if (withCardio) {
    const short = input.sessionDurationMin <= 30;
    const cardio =
      input.equipment !== 'gym' && jumpsOk
        ? toExercise(CARDIO.jumping, { sets: 3, reps: 30, rest: '30' })
        : toExercise(CARDIO[input.equipment], { sets: 1, reps: short ? 300 : 600, rest: '60' });
    chosen.push({ order: KIND_ORDER.cardio, exercise: cardio });
  }

  // Orden estable: básicos, accesorios, core y cardio, respetando la prioridad dentro de cada grupo.
  const exercises = chosen
    .map((item, index) => ({ ...item, index }))
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map((item) => item.exercise);

  return {
    _id: newId(),
    dayName: template.name,
    explanation: `${DAY_SUMMARY[template.kind]}${FOCUS_NOTE[input.focus]} ${
      tier === 'intermediate' ? INTERMEDIATE_GUIDE : BEGINNER_GUIDE
    }${lowImpact ? ' Ejercicios de bajo impacto, sin saltos.' : ''}`,
    warmupOptions: [...WARMUP[input.equipment]],
    musclesWorked: [...new Set(exercises.flatMap((exercise) => exercise.muscleGroup))],
    exercises,
  };
}

function activeDay(input: StarterPlanInput) {
  const walk = input.equipment === 'gym' ? 'Caminata en caminadora' : 'Caminata a paso rápido';
  const exercises = [
    toExercise(move(walk, ['Cardio'], 'Ritmo en el que puedas hablar, pero no cantar.', true), {
      sets: 1,
      reps: 1200,
      rest: '60',
    }),
    toExercise(
      move(
        'Gato-camello',
        ['Movilidad'],
        'En cuatro apoyos, alterna redondear y arquear la espalda despacio, respirando.'
      ),
      { sets: 2, reps: 10, rest: '30' }
    ),
    toExercise(
      move(
        'Estiramiento de flexor de cadera',
        ['Movilidad'],
        'Rodilla de atrás en el suelo: lleva la cadera hacia delante sin arquear la espalda. Cada lado.',
        true
      ),
      { sets: 2, reps: 30, rest: '30' }
    ),
  ];
  return {
    _id: newId(),
    dayName: ACTIVE_DAY,
    explanation:
      'Día suave para recuperarte y moverte: camina y estira. Si estás cansado, cámbialo por descanso; también cuenta.',
    warmupOptions: ['Empieza caminando despacio 3 min'],
    musclesWorked: ['Cardio', 'Movilidad'],
    exercises,
  };
}

function buildRoutine(input: StarterPlanInput, tier: Tier, name: string) {
  const bmiCategory = getBmiCategory(computeBmi(input.heightCm, input.weightKg));
  const lowImpact = bmiCategory === 'obesidad';
  const jumpsOk = bmiCategory === 'normal' || bmiCategory === 'bajo_peso';
  const days = Math.min(7, Math.max(1, Math.round(input.days) || 3));
  const now = new Date().toISOString();
  return {
    _id: newId(),
    name,
    days: weekTemplates(days, input.focus).map((template) =>
      template ? strengthDay(template, input, lowImpact, jumpsOk, tier) : activeDay(input)
    ),
    createdAt: now,
    updatedAt: now,
  };
}

/** La rutina completa del plan de inicio, con la misma forma que el borrador que genera la IA. */
export function buildStarterRoutine(input: StarterPlanInput) {
  return buildRoutine(input, 'starter', `${input.name} (${input.goal})`);
}

/**
 * «Plan intermedio» para quien se gradúa del plan de inicio: mismos días y enfoque, variantes más difíciles de los
 * básicos y más volumen. Sin IA, al instante.
 */
export function buildIntermediateRoutine(input: StarterPlanInput) {
  return buildRoutine(input, 'intermediate', `Plan intermedio (${input.goal})`);
}

export type InferredStarterInput = Pick<
  StarterPlanInput,
  'goal' | 'days' | 'equipment' | 'focus' | 'sessionDurationMin'
>;

type SavedRoutineShape = { name: string; days: Array<{ dayName: string; exercises: Array<{ name: string }> }> };

const EQUIPMENTS: RoutineEquipment[] = ['casa', 'pesas', 'gym'];

/** Qué lugares usan un ejercicio con ese nombre (los nombres salen de las tablas de este archivo). */
function equipmentsFor(name: string): RoutineEquipment[] {
  if (name === LOW_IMPACT_HOME_SQUAT.name) return ['casa'];
  if (name === 'Caminata en caminadora') return ['gym'];
  return EQUIPMENTS.filter(
    (equipment) => Object.values(MOVES).some((slot) => slot[equipment].name === name) || CARDIO[equipment].name === name
  );
}

/**
 * Las respuestas con las que se armó un plan de inicio guardado: objetivo (va en el nombre), días, lugar, enfoque
 * y duración. Así la graduación no tiene que volver a preguntar. Con una rutina editada a mano da valores razonables.
 */
export function inferStarterInput(routine: SavedRoutineShape): InferredStarterInput {
  const goalMatch = /\((fuerza|hipertrofia|resistencia)\)\s*$/.exec(routine.name);
  const goal = (goalMatch?.[1] as RoutineGoal | undefined) ?? 'hipertrofia';

  const votes: Record<RoutineEquipment, number> = { casa: 0, pesas: 0, gym: 0 };
  for (const day of routine.days) {
    for (const exercise of day.exercises) for (const equipment of equipmentsFor(exercise.name)) votes[equipment] += 1;
  }
  const equipment = EQUIPMENTS.reduce((best, candidate) => (votes[candidate] > votes[best] ? candidate : best), 'casa');

  const dayNames = routine.days.map((day) => day.dayName);
  const focus: StarterFocus = dayNames.some((name) => name.startsWith('Pierna y glúteo'))
    ? 'pierna_gluteo'
    : dayNames.some((name) => name.startsWith('Tren superior y pierna'))
      ? 'tren_superior'
      : 'equilibrado';

  const strengthCounts = routine.days.filter((day) => day.dayName !== ACTIVE_DAY).map((day) => day.exercises.length);
  const perSession = strengthCounts.length > 0 ? Math.max(...strengthCounts) : 4;
  const sessionDurationMin = perSession <= 4 ? 30 : perSession === 5 ? 45 : 60;

  return { goal, days: Math.min(7, Math.max(1, routine.days.length)), equipment, focus, sessionDurationMin };
}
