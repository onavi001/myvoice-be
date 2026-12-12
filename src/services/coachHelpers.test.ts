import { describe, expect, it, vi } from 'vitest';

vi.mock('../models/Users', () => ({ default: {} }));
const { generateCoachCodeCandidate, normalizeCoachCode } = await import('./coachHelpers');

describe('coach codes', () => {
  it('genera códigos MV- con 6 caracteres sin ambigüedades (sin 0/O/1/I)', () => {
    for (let i = 0; i < 200; i += 1) {
      expect(generateCoachCodeCandidate()).toMatch(/^MV-[A-HJ-NP-Z2-9]{6}$/);
    }
  });

  it('normaliza lo que escribe el usuario', () => {
    expect(normalizeCoachCode('  mv-abc234 ')).toBe('MV-ABC234');
  });
});
