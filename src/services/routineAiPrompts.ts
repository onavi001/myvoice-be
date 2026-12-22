// Prompts para generar e importar rutinas con IA.
import {
  type RoutineEquipment,
  type RoutineGoal,
  type RoutineLevel,
  type SessionPlanResult,
} from './routineExercisePlan';

export function buildRoutineGenerationPrompt(input: {
  name: string;
  goal: RoutineGoal;
  level: RoutineLevel;
  dayCount: number;
  equipment: RoutineEquipment;
  notes: string;
  biologicalSex: 'masculino' | 'femenino';
  heightCm: number;
  weightKg: number;
  sessionDurationMin: number;
  sessionPlan: SessionPlanResult;
}) {
  const { sessionPlan } = input;
  const exercisesPerDay = sessionPlan.exercisesPerDay;

  return `
Genera una rutina de entrenamiento personalizada en ESPAÑOL y devuelve SOLO JSON válido (sin markdown ni texto adicional).
Escribe todos los textos con tildes y eñes correctas (por ejemplo: "Día 1", "Glúteos", "Tríceps", "Bíceps", "Sesión").
La rutina debe ser util para mantenerse varias semanas, no solo para una sesion aislada.

DATOS DEL USUARIO (debes respetarlos estrictamente):
- nombreRutina: ${input.name}
- sexoBiologico: ${input.biologicalSex}
- alturaCm: ${input.heightCm}
- pesoKg: ${input.weightKg}
- imc: ${sessionPlan.bmi}
- categoriaComposicionCorporal: ${sessionPlan.bmiCategory}
- tiempoDisponibleMin: ${input.sessionDurationMin}
- objetivo: ${input.goal}
- nivel: ${input.level}
- diasSolicitados: ${input.dayCount}
- equipoDisponible: ${input.equipment}
- notasUsuario: ${input.notes || 'sin notas'}
- ejerciciosPorDia: ${exercisesPerDay}
- minutosEstimadosPorEjercicio: ~${sessionPlan.minutesPerExercise.toFixed(1)}
- criterioEjerciciosPorDia: ${sessionPlan.planRationale}

REGLAS DE CONSISTENCIA:
1) Debe haber exactamente ${input.dayCount} dias.
2) Cada dia debe tener exactamente ${exercisesPerDay} ejercicios. Este numero ya fue calculado con tiempo (${input.sessionDurationMin} min), sexo biologico, altura, peso, IMC, objetivo, nivel y equipo; NO agregues ni quites ejercicios.
3) Los ejercicios deben ser compatibles con equipo "${input.equipment}".
4) Ajusta series, repeticiones y descansos al nivel "${input.level}" y objetivo "${input.goal}" de forma que la sesion completa (incluye calentamiento) quepa en ${input.sessionDurationMin} min con ${exercisesPerDay} ejercicios (~${sessionPlan.minutesPerExercise.toFixed(1)} min por ejercicio).
5) Evita repetir el mismo ejercicio en dias consecutivos; busca variedad de patrones.
6) Incluye musculosWorked coherente con los ejercicios del dia.
7) warmupOptions debe incluir 2-3 opciones practicas acordes al nivel y composicion corporal.
8) explanation debe mencionar brevemente como se adapto la rutina al perfil (tiempo, objetivo, nivel, datos corporales).
9) Usa nombres de ejercicios realistas y comunes.
10) repsUnit debe ser "count" o "seconds"; weightUnit debe ser "kg" o "lb".
11) rest debe ser string numerico en segundos (ejemplo: "60", "90", "120").
12) Pesos iniciales (kg): calibra con peso corporal ${input.weightKg} kg, altura ${input.heightCm} cm, sexo biologico ${input.biologicalSex} y nivel ${input.level}. Principiante o IMC alto: cargas conservadoras y tecnica; avanzado con IMC normal: progresion mas ambiciosa si aplica. Usa 0 solo en peso corporal o sin carga externa.
13) Si categoriaComposicionCorporal es sobrepeso u obesidad, o nivel principiante, prioriza ejercicios seguros, descansos algo mas largos y menos fatiga articular antes de subir volumen.
14) El sexo biologico influye en recuperacion y cargas relativas; ajusta sin estereotipos ni lenguaje ofensivo.

REGLAS DE VARIEDAD:
- Distribuye patrones de movimiento (empuje, tiron, pierna, core) a lo largo de la semana.
- Alterna enfoque muscular por dia para no saturar los mismos grupos siempre.
- Si objetivo es resistencia, prioriza descansos mas cortos y algun bloque tipo circuito (circuitId cuando aplique).
- Si objetivo es fuerza, prioriza menos repeticiones y descansos mas largos; con ${exercisesPerDay} ejercicios no satures la sesion.
- Si objetivo es hipertrofia, usa volumen moderado-alto con tecnica controlada acorde al tiempo disponible.
- Si hay notas sobre lesiones o limitaciones, evita variantes agresivas y propone opciones seguras.

FORMATO JSON OBLIGATORIO:
{
  "name": "string",
  "days": [
    {
      "dayName": "string",
      "explanation": "string",
      "warmupOptions": ["string", "string"],
      "musclesWorked": ["string", "string"],
      "exercises": [
        {
          "name": "string",
          "muscleGroup": ["string"],
          "sets": 3,
          "reps": 10,
          "repsUnit": "count",
          "weightUnit": "kg",
          "weight": 0,
          "rest": "60",
          "tips": ["string"],
          "notes": "",
          "circuitId": ""
        }
      ]
    }
  ]
}
`.trim();
}

export function buildRoutineImportPrompt(input: {
  name: string;
  notes: string;
  extractedText: string;
  imageCount: number;
}) {
  return `
Analiza el material adjunto (imagenes y/o texto extraido de documentos) y reconstruye la rutina de entrenamiento en ESPANOL.
Devuelve SOLO JSON valido (sin markdown ni texto adicional).

CONTEXTO:
- nombreSugerido: ${input.name || 'Rutina importada'}
- notasUsuario: ${input.notes || 'sin notas'}
- cantidadImagenes: ${input.imageCount}
- textoExtraidoDocumentos:
"""
${input.extractedText || 'sin texto extraido'}
"""

INSTRUCCIONES:
1) Extrae todos los dias y ejercicios que aparezcan en el material. No inventes dias que no esten.
2) Si el material tiene menos detalle en algun ejercicio, completa con valores razonables (sets, reps, rest).
3) Conserva nombres de ejercicios lo mas fieles posible al documento/foto.
4) warmupOptions: 2-3 opciones si el documento no las trae.
5) musclesWorked coherente con ejercicios del dia.
6) repsUnit: "count" o "seconds"; weightUnit: "kg" o "lb"; rest en segundos como string ("60", "90").
7) Cada dia debe tener al menos 1 ejercicio; si hay muchos, incluye todos los listados.
8) "name" del JSON: titulo corto de la rutina detectada o el nombre sugerido.

FORMATO JSON OBLIGATORIO:
{
  "name": "string",
  "days": [
    {
      "dayName": "string",
      "explanation": "string",
      "warmupOptions": ["string"],
      "musclesWorked": ["string"],
      "exercises": [
        {
          "name": "string",
          "muscleGroup": ["string"],
          "sets": 3,
          "reps": 10,
          "repsUnit": "count",
          "weightUnit": "kg",
          "weight": 0,
          "rest": "60",
          "tips": ["string"],
          "notes": "",
          "circuitId": ""
        }
      ]
    }
  ]
}
`.trim();
}
