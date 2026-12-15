/** Un id de Mongo (24 caracteres hexadecimales). Con otro valor, las consultas fallan con un error 500. */
export const isObjectIdString = (value: string) => /^[0-9a-fA-F]{24}$/.test(value);
