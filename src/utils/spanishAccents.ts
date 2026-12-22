// La IA y algunos textos antiguos escriben sin tildes ("Dia 1", "Gluteos"). Esto corrige las palabras de
// rutina más comunes sin tocar el resto del texto.
const WORD_ACCENTS: Record<string, string> = {
  dia: 'día',
  gluteo: 'glúteo',
  gluteos: 'glúteos',
  triceps: 'tríceps',
  biceps: 'bíceps',
  cuadriceps: 'cuádriceps',
};

const WORD_PATTERN = new RegExp(`(?<![\\p{L}\\p{N}])(${Object.keys(WORD_ACCENTS).join('|')})(?![\\p{L}\\p{N}])`, 'giu');

function matchCase(original: string, accented: string) {
  if (original === original.toUpperCase()) return accented.toUpperCase();
  if (original[0] === original[0].toUpperCase()) return accented[0].toUpperCase() + accented.slice(1);
  return accented;
}

/** Pone la tilde en día, glúteo(s), tríceps, bíceps y cuádriceps cuando aparecen como palabra suelta. */
export function fixRoutineAccents(text: string): string {
  return text.replace(WORD_PATTERN, (word) => matchCase(word, WORD_ACCENTS[word.toLowerCase()]));
}

/** Clave sin tildes ni mayúsculas, para comparar "Gluteos" con "Glúteos". */
export function accentInsensitiveKey(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}
