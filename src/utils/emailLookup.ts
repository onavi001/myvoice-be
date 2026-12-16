/** Los correos se guardan en minúsculas y sin espacios alrededor. */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Filtro de Mongo que encuentra un correo sin distinguir mayúsculas: las cuentas creadas antes de normalizar
 * guardan el correo tal como se escribió. El correo se escapa para que no funcione como patrón.
 */
export const emailFilter = (email: string) => ({
  $regex: `^${escapeRegExp(normalizeEmail(email))}$`,
  $options: 'i',
});
