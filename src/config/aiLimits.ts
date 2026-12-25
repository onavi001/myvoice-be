/** Funciones de IA con límite mensual en el plan gratis. Debe coincidir con src/utils/freemium.ts del frontend. */
export type AiFeature = 'aiGenerate' | 'aiImport' | 'aiRegenerateExercise' | 'aiAdjustSession';

export const AI_FEATURES: AiFeature[] = ['aiGenerate', 'aiImport', 'aiRegenerateExercise', 'aiAdjustSession'];

export const AI_MONTHLY_LIMITS: Record<AiFeature, number> = {
  aiGenerate: 5,
  aiImport: 3,
  aiRegenerateExercise: 15,
  aiAdjustSession: 10,
};

const AI_FEATURE_LABELS: Record<AiFeature, string> = {
  aiGenerate: 'generar rutinas con IA',
  aiImport: 'importar rutinas con IA',
  aiRegenerateExercise: 'regenerar ejercicios con IA',
  aiAdjustSession: 'ajustar sesiones con IA',
};

/** Mismo texto que muestra la app, para que versiones viejas lo enseñen tal cual. */
export function aiQuotaExceededMessage(feature: AiFeature): string {
  return `Límite mensual gratis alcanzado para ${AI_FEATURE_LABELS[feature]} (${AI_MONTHLY_LIMITS[feature]}/mes). My Voice Pro próximamente sin límites ni anuncios.`;
}
