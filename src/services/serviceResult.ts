/** Resultado de un servicio: datos o un error con el status HTTP que debe responder el controlador. */
export type ServiceError = { ok: false; status: number; message: string };
export type ServiceOk<T> = { ok: true; data: T };
export type ServiceResult<T> = ServiceOk<T> | ServiceError;
