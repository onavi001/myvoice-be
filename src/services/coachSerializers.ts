// Forma pública de coaches y clientes: nunca exponer email, contraseña ni tokens.

export const CLIENT_PROFILE_SELECT = 'username bio goals notes trainingProfile role coachId createdAt updatedAt';

export function serializeCoachPublic(coach: {
  _id?: unknown;
  username?: string;
  bio?: string;
  specialties?: string[] | string;
}) {
  const specialties = Array.isArray(coach.specialties)
    ? coach.specialties
    : coach.specialties
      ? [coach.specialties]
      : undefined;
  return {
    _id: String(coach._id ?? ''),
    username: coach.username,
    bio: coach.bio,
    specialties,
  };
}

/** Texto de las notas privadas si las escribió este coach; de otro coach no se muestran. */
export function coachNotesFor(
  client: { coachNotes?: { coachId?: unknown; text?: string } | null },
  coachId: string
): string {
  const notes = client.coachNotes;
  return notes && String(notes.coachId) === coachId ? (notes.text ?? '') : '';
}

export function serializeClientForCoach(client: {
  _id?: unknown;
  username?: string;
  bio?: string;
  goals?: string[];
  notes?: string;
  trainingProfile?: unknown;
  role?: string;
  coachId?: unknown;
  createdAt?: Date;
  updatedAt?: Date;
}) {
  return {
    _id: String(client._id ?? ''),
    username: client.username,
    bio: client.bio,
    goals: client.goals,
    notes: client.notes,
    trainingProfile: client.trainingProfile,
    role: client.role,
    coachId: client.coachId?.toString(),
    createdAt: client.createdAt,
    updatedAt: client.updatedAt,
  };
}
