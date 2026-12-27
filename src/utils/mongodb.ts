import mongoose from 'mongoose';
import { MONGO_URI } from '../config';
import { ensurePendingRequestIndexes } from '../models/pendingRequestIndexes';

export const connectDB = async () => {
  if (!MONGO_URI) throw new Error('Please define the MONGO_URI environment variable');
  try {
    // Cada instancia de Vercel abre su propio pool: con el de 100 por defecto, un pico con muchas instancias
    // podría pasar el límite de conexiones de Atlas. serverSelectionTimeoutMS falla antes que el timeout de Vercel.
    await mongoose.connect(MONGO_URI, { maxPoolSize: 10, serverSelectionTimeoutMS: 8000 });
    console.log('MongoDB connected');
    // No bloquea el arranque y nunca falla (ver models/pendingRequestIndexes).
    void ensurePendingRequestIndexes();
  } catch (error) {
    console.error('MongoDB connection error:', error);
    process.exit(1);
  }
};
