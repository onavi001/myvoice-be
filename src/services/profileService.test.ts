import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import User from '../models/Users';
import { updateProfileService } from './profileService';
import { updateClientProfileService } from './coachClientService';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await User.deleteMany({});
});

const createUser = (extra: Record<string, unknown> = {}) =>
  User.create({ username: 'ana', email: 'ana@x.y', password: 'x', role: 'user', ...extra });
const savedGoals = async (id: string) => (await User.findById(id).lean())?.goals;

describe('objetivos del perfil', () => {
  it('el texto que manda la app se guarda como una lista, igual que cuando lo edita el coach', async () => {
    const user = await createUser();
    await updateProfileService(user.id, { goals: 'Fuerza, Correr 10k ,, ' });
    expect(await savedGoals(user.id)).toEqual(['Fuerza', 'Correr 10k']);

    const coach = await User.create({ username: 'c', email: 'c@x.y', password: 'x', role: 'coach' });
    await User.updateOne({ _id: user.id }, { coachId: coach.id });
    await updateClientProfileService(coach.id, user.id, { goals: 'Fuerza, Correr 10k ,, ' });
    expect(await savedGoals(user.id)).toEqual(['Fuerza', 'Correr 10k']);
  });

  it('una lista se guarda limpia y un texto vacío borra los objetivos', async () => {
    const user = await createUser({ goals: ['Viejo'] });
    await updateProfileService(user.id, { goals: [' Fuerza ', '', 'Movilidad'] });
    expect(await savedGoals(user.id)).toEqual(['Fuerza', 'Movilidad']);

    await updateProfileService(user.id, { goals: '' });
    expect(await savedGoals(user.id)).toEqual([]);
  });

  it('sin goals en la petición no se tocan', async () => {
    const user = await createUser({ goals: ['Fuerza'] });
    await updateProfileService(user.id, { bio: 'hola' });
    expect(await savedGoals(user.id)).toEqual(['Fuerza']);
  });
});
