import { OAuth2Client } from 'google-auth-library';

export type GoogleIdentity = { email: string; emailVerified: boolean; name: string };

const client = new OAuth2Client();

/**
 * Verifica la firma, la caducidad y el destinatario (`aud`) del ID token de Google.
 * Devuelve null si no es válido para ninguno de nuestros client IDs.
 */
export async function verifyGoogleIdToken(idToken: string, audience: string[]): Promise<GoogleIdentity | null> {
  try {
    const ticket = await client.verifyIdToken({ idToken, audience });
    const payload = ticket.getPayload();
    if (!payload?.email) return null;
    return {
      email: payload.email,
      emailVerified: payload.email_verified === true,
      name: payload.name ?? payload.given_name ?? '',
    };
  } catch {
    return null;
  }
}
