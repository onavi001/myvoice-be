import type { RoutineEquipment } from './routineExercisePlan';

/** Ejercicio base usado para completar rutinas cuando la IA falla o devuelve pocos ejercicios. */
export type ExerciseTemplate = {
  name: string;
  muscleGroup: string[];
  equipment: RoutineEquipment[];
  strengthSets: number;
  strengthReps: number;
  hypertrophySets: number;
  hypertrophyReps: number;
  enduranceSets: number;
  enduranceReps: number;
  tips: string[];
  /** Se cuenta en segundos (isométricos como la plancha); las "reps" son segundos. */
  timed?: boolean;
  /** Con el peso del cuerpo: no se sugiere carga. */
  bodyweight?: boolean;
};

type Scheme = Pick<
  ExerciseTemplate,
  'strengthSets' | 'strengthReps' | 'hypertrophySets' | 'hypertrophyReps' | 'enduranceSets' | 'enduranceReps'
>;

// [fuerza series, reps, hipertrofia series, reps, resistencia series, reps]
const scheme = (values: [number, number, number, number, number, number]): Scheme => ({
  strengthSets: values[0],
  strengthReps: values[1],
  hypertrophySets: values[2],
  hypertrophyReps: values[3],
  enduranceSets: values[4],
  enduranceReps: values[5],
});

const exercise = (
  name: string,
  muscleGroup: string[],
  equipment: RoutineEquipment[],
  values: [number, number, number, number, number, number],
  tip: string,
  extra: Pick<ExerciseTemplate, 'timed' | 'bodyweight'> = {}
): ExerciseTemplate => ({ name, muscleGroup, equipment, ...scheme(values), tips: [tip], ...extra });

const GYM_PESAS: RoutineEquipment[] = ['gym', 'pesas'];
const ALL: RoutineEquipment[] = ['gym', 'casa', 'pesas'];

// El orden alterna pierna, empuje, tirón y core para que cada día salga equilibrado.
export const EXERCISE_POOL: ExerciseTemplate[] = [
  exercise('Sentadilla', ['Piernas'], ALL, [5, 5, 4, 10, 3, 15], 'Mantener espalda neutra'),
  exercise('Press banca', ['Pecho', 'Tríceps'], GYM_PESAS, [5, 5, 4, 8, 3, 12], 'Escápulas retraídas'),
  exercise('Flexiones', ['Pecho', 'Tríceps'], ['casa'], [4, 8, 4, 12, 3, 20], 'Core firme durante todo el movimiento', {
    bodyweight: true,
  }),
  exercise(
    'Remo con mancuerna',
    ['Espalda', 'Bíceps'],
    GYM_PESAS,
    [5, 6, 4, 10, 3, 15],
    'Tirar con codo, no con cuello'
  ),
  exercise('Remo invertido', ['Espalda', 'Bíceps'], ['casa'], [4, 8, 4, 12, 3, 15], 'Apretar escápulas al final', {
    bodyweight: true,
  }),
  exercise('Plancha', ['Core'], ALL, [4, 30, 3, 40, 3, 45], 'Respirar de forma estable', {
    timed: true,
    bodyweight: true,
  }),
  exercise(
    'Peso muerto rumano',
    ['Piernas', 'Glúteos'],
    GYM_PESAS,
    [5, 5, 4, 8, 3, 12],
    'Bisagra de cadera controlada'
  ),
  exercise('Puente de glúteos', ['Glúteos'], ['casa'], [4, 12, 4, 15, 3, 20], 'Apretar glúteos arriba 1 segundo', {
    bodyweight: true,
  }),
  exercise('Press militar', ['Hombros'], GYM_PESAS, [5, 5, 4, 10, 3, 14], 'Evitar hiperextender la espalda'),
  exercise('Flexiones pike', ['Hombros'], ['casa'], [4, 6, 3, 10, 3, 12], 'Cadera alta y cabeza entre los brazos', {
    bodyweight: true,
  }),
  exercise(
    'Jalón al pecho',
    ['Espalda', 'Bíceps'],
    ['gym'],
    [5, 6, 4, 10, 3, 15],
    'Bajar la barra al pecho sin balancearse'
  ),
  exercise('Superman', ['Espalda'], ['casa'], [3, 12, 3, 15, 3, 20], 'Subir brazos y piernas sin forzar el cuello', {
    bodyweight: true,
  }),
  exercise('Zancadas', ['Piernas', 'Glúteos'], ALL, [4, 8, 4, 12, 3, 16], 'Rodilla alineada al pie'),
  exercise(
    'Press inclinado con mancuernas',
    ['Pecho', 'Hombros'],
    GYM_PESAS,
    [4, 6, 4, 10, 3, 14],
    'Bajar controlado hasta la altura del pecho'
  ),
  exercise('Fondos en silla', ['Tríceps'], ['casa'], [4, 8, 3, 12, 3, 15], 'Codos hacia atrás, no hacia afuera', {
    bodyweight: true,
  }),
  exercise('Curl bíceps', ['Bíceps'], GYM_PESAS, [4, 6, 4, 12, 3, 15], 'No balancear el torso'),
  exercise('Escaladores', ['Core'], ['casa'], [3, 20, 3, 30, 4, 40], 'Hombros sobre las manos y ritmo constante', {
    bodyweight: true,
  }),
  exercise(
    'Prensa de piernas',
    ['Piernas', 'Glúteos'],
    ['gym'],
    [5, 6, 4, 12, 3, 15],
    'No bloquear las rodillas arriba'
  ),
  exercise('Hip thrust', ['Glúteos'], GYM_PESAS, [4, 6, 4, 10, 3, 15], 'Barbilla al pecho y cadera arriba sin arquear'),
  exercise('Extensión de tríceps en polea', ['Tríceps'], ['gym'], [4, 8, 3, 12, 3, 15], 'Codos pegados al cuerpo'),
  exercise(
    'Extensión de tríceps con mancuerna',
    ['Tríceps'],
    ['pesas'],
    [4, 8, 3, 12, 3, 15],
    'Codos apuntando al techo'
  ),
  exercise(
    'Sentadilla búlgara',
    ['Piernas', 'Glúteos'],
    ['casa', 'pesas'],
    [4, 6, 3, 10, 3, 12],
    'Torso firme y rodilla estable'
  ),
  exercise(
    'Elevaciones laterales',
    ['Hombros'],
    GYM_PESAS,
    [4, 10, 3, 12, 3, 15],
    'Subir hasta la altura de los hombros'
  ),
  exercise('Remo en polea', ['Espalda'], ['gym'], [5, 6, 4, 10, 3, 15], 'Pecho arriba y codos pegados'),
  exercise('Plancha lateral', ['Core'], ALL, [3, 20, 3, 30, 3, 35], 'Cadera alineada con hombros y pies', {
    timed: true,
    bodyweight: true,
  }),
  exercise('Curl femoral', ['Piernas'], ['gym'], [4, 8, 3, 12, 3, 15], 'Subir y bajar sin tirones'),
];
