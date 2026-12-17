import bcrypt from 'bcryptjs';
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

describe('nombre y correo del perfil', () => {
  it('guarda el nombre sin espacios alrededor y uno en blanco no lo borra', async () => {
    const user = await createUser();
    await updateProfileService(user.id, { username: '  Ana López  ' });
    expect((await User.findById(user.id).lean())?.username).toBe('Ana López');

    await updateProfileService(user.id, { username: '   ' });
    expect((await User.findById(user.id).lean())?.username).toBe('Ana López');
  });

  it('rechaza un nombre nuevo de más de 80 caracteres o un correo nuevo inválido', async () => {
    const user = await createUser();
    expect(await updateProfileService(user.id, { username: 'a'.repeat(81) })).toEqual({
      ok: false,
      status: 400,
      message: 'El nombre no puede exceder 80 caracteres',
    });
    for (const email of ['no-es-correo', 'ana@x', 'a b@x.y', `${'a'.repeat(250)}@x.yz`]) {
      expect(await updateProfileService(user.id, { email })).toEqual({
        ok: false,
        status: 400,
        message: 'Ingresa un correo válido',
      });
    }
    expect(await User.findById(user.id).lean()).toMatchObject({ username: 'ana', email: 'ana@x.y' });
  });

  it('un nombre o correo antiguos que no cumplen la regla no impiden guardar el resto si no cambian', async () => {
    const user = await createUser({ username: 'b'.repeat(90), email: 'legacy' });
    const result = await updateProfileService(user.id, { username: 'b'.repeat(90), email: 'LEGACY', bio: 'Hola' });
    expect(result.ok).toBe(true);
    expect((await User.findById(user.id).lean())?.bio).toBe('Hola');
  });
});

describe('cambiar el correo pide la contraseña actual', () => {
  const createWithPassword = async () =>
    User.create({ username: 'ana', email: 'ana@x.y', password: await bcrypt.hash('secreta-1', 4), role: 'user' });
  const savedEmail = async (id: string) => (await User.findById(id).lean())?.email;

  it('sin contraseña o con una incorrecta no cambia el correo', async () => {
    const user = await createWithPassword();
    expect(await updateProfileService(user.id, { email: 'nuevo@x.y' })).toEqual({
      ok: false,
      status: 400,
      message: 'Escribe tu contraseña actual para cambiar el correo',
    });
    expect(await updateProfileService(user.id, { email: 'nuevo@x.y', oldPassword: 'otra' })).toEqual({
      ok: false,
      status: 400,
      message: 'La contraseña actual es incorrecta',
    });
    expect(await savedEmail(user.id)).toBe('ana@x.y');
  });

  it('con la contraseña correcta cambia el correo', async () => {
    const user = await createWithPassword();
    const result = await updateProfileService(user.id, { email: 'Nuevo@X.y', oldPassword: 'secreta-1' });
    expect(result.ok).toBe(true);
    expect(await savedEmail(user.id)).toBe('nuevo@x.y');
  });

  it('el mismo correo con otras mayúsculas no cuenta como cambio y no pide contraseña', async () => {
    const user = await createWithPassword();
    const result = await updateProfileService(user.id, { email: 'ANA@x.y', bio: 'Hola' });
    expect(result.ok).toBe(true);
    expect((await User.findById(user.id).lean())?.bio).toBe('Hola');
  });
});
