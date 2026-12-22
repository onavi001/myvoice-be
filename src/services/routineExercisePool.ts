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
};

export const EXERCISE_POOL: ExerciseTemplate[] = [
  {
    name: 'Sentadilla',
    muscleGroup: ['Piernas'],
    equipment: ['gym', 'casa', 'pesas'],
    strengthSets: 5,
    strengthReps: 5,
    hypertrophySets: 4,
    hypertrophyReps: 10,
    enduranceSets: 3,
    enduranceReps: 15,
    tips: ['Mantener espalda neutra'],
  },
  {
    name: 'Peso muerto rumano',
    muscleGroup: ['Piernas', 'Glúteos'],
    equipment: ['gym', 'pesas'],
    strengthSets: 5,
    strengthReps: 5,
    hypertrophySets: 4,
    hypertrophyReps: 8,
    enduranceSets: 3,
    enduranceReps: 12,
    tips: ['Bisagra de cadera controlada'],
  },
  {
    name: 'Press banca',
    muscleGroup: ['Pecho', 'Tríceps'],
    equipment: ['gym', 'pesas'],
    strengthSets: 5,
    strengthReps: 5,
    hypertrophySets: 4,
    hypertrophyReps: 8,
    enduranceSets: 3,
    enduranceReps: 12,
    tips: ['Escápulas retraídas'],
  },
  {
    name: 'Flexiones',
    muscleGroup: ['Pecho', 'Tríceps'],
    equipment: ['casa'],
    strengthSets: 4,
    strengthReps: 8,
    hypertrophySets: 4,
    hypertrophyReps: 12,
    enduranceSets: 3,
    enduranceReps: 20,
    tips: ['Core firme durante todo el movimiento'],
  },
  {
    name: 'Remo con mancuerna',
    muscleGroup: ['Espalda', 'Bíceps'],
    equipment: ['gym', 'pesas'],
    strengthSets: 5,
    strengthReps: 6,
    hypertrophySets: 4,
    hypertrophyReps: 10,
    enduranceSets: 3,
    enduranceReps: 15,
    tips: ['Tirar con codo, no con cuello'],
  },
  {
    name: 'Remo invertido',
    muscleGroup: ['Espalda', 'Bíceps'],
    equipment: ['casa'],
    strengthSets: 4,
    strengthReps: 8,
    hypertrophySets: 4,
    hypertrophyReps: 12,
    enduranceSets: 3,
    enduranceReps: 15,
    tips: ['Apretar escápulas al final'],
  },
  {
    name: 'Press militar',
    muscleGroup: ['Hombros'],
    equipment: ['gym', 'pesas'],
    strengthSets: 5,
    strengthReps: 5,
    hypertrophySets: 4,
    hypertrophyReps: 10,
    enduranceSets: 3,
    enduranceReps: 14,
    tips: ['Evitar hiperextender la espalda'],
  },
  {
    name: 'Plancha',
    muscleGroup: ['Core'],
    equipment: ['gym', 'casa', 'pesas'],
    strengthSets: 4,
    strengthReps: 30,
    hypertrophySets: 4,
    hypertrophyReps: 40,
    enduranceSets: 4,
    enduranceReps: 50,
    tips: ['Respirar de forma estable'],
  },
  {
    name: 'Zancadas',
    muscleGroup: ['Piernas', 'Glúteos'],
    equipment: ['gym', 'casa', 'pesas'],
    strengthSets: 4,
    strengthReps: 8,
    hypertrophySets: 4,
    hypertrophyReps: 12,
    enduranceSets: 3,
    enduranceReps: 16,
    tips: ['Rodilla alineada al pie'],
  },
  {
    name: 'Curl bíceps',
    muscleGroup: ['Bíceps'],
    equipment: ['gym', 'pesas'],
    strengthSets: 4,
    strengthReps: 6,
    hypertrophySets: 4,
    hypertrophyReps: 12,
    enduranceSets: 3,
    enduranceReps: 15,
    tips: ['No balancear el torso'],
  },
];
