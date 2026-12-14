/**
 * Objetivos del usuario como lista limpia. La app los manda como texto separado por comas (perfil y ficha
 * del coach) o como lista; los dos caminos deben guardar lo mismo.
 */
export function parseGoals(value: string | readonly unknown[]): string[] {
  const parts = typeof value === 'string' ? value.split(',') : value.map(String);
  return parts.map((goal) => goal.trim()).filter(Boolean);
}
