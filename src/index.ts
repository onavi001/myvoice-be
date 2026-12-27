import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
// @ts-ignore
import swaggerJSDoc from 'swagger-jsdoc';
import { connectDB, requireDb } from './utils/mongodb';
import {
  AUTH_RATE_LIMIT_MAX,
  API_RATE_LIMIT_MAX,
  API_RATE_LIMIT_WINDOW_MS,
  PORT,
  SIGNUP_RATE_LIMIT_MAX,
} from './config';
import userRoutes from './routes/userRoutes';
import authRoutes from './routes/authRoutes';
import profileRoutes from './routes/profileRoutes';
import adminRoutes from './routes/adminRoutes';
import coachRoutes from './routes/coachRoutes';
import routineRoutes from './routes/routineRoutes';
import exerciseRoutes from './routes/exerciseRoutes';
import progressRoutes from './routes/progressRoutes';
import dayRoutes from './routes/dayRoutes';
import videoRoutes from './routes/videoRoutes';
import clientRoutes from './routes/clientRoutes';
import chatBotRoutes from './routes/chatBotRoutes';
import appRoutes from './routes/appRoutes';
import healthRoutes from './routes/healthRoutes';
import feedbackRoutes from './routes/feedbackRoutes';
import { apiNotFound, errorHandler } from './middleware/errorHandler';
import { createCorsOptions } from './utils/corsOptions';
import { applySecurityHeaders } from './middleware/securityHeaders';
import cspReportRoutes from './routes/cspReportRoutes';
import trialRoutes from './routes/trialRoutes';
import sharedRoutineRoutes from './routes/sharedRoutineRoutes';
import clientErrorRoutes from './routes/clientErrorRoutes';
import challengeRoutes from './routes/challengeRoutes';
import handsFreeRoutes from './routes/handsFreeRoutes';

const app = express();
// Vercel pone delante un proxy que reescribe X-Forwarded-For con la IP pública del cliente. Confiando en ese único
// salto, req.ip es la IP de cada usuario; sin esto, los límites por IP se compartían entre todos los que entraban
// por el mismo proxy (los intentos de uno bloqueaban a los demás).
app.set('trust proxy', 1);
applySecurityHeaders(app);

const apiLimiter = rateLimit({
  windowMs: API_RATE_LIMIT_WINDOW_MS,
  max: API_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'Demasiadas solicitudes, intenta nuevamente más tarde',
    data: null,
    error: 'RATE_LIMIT_EXCEEDED',
  },
  skip: (req) => req.method === 'GET' && req.originalUrl.startsWith('/api/auth/verify'),
});

const authLimiter = rateLimit({
  windowMs: API_RATE_LIMIT_WINDOW_MS,
  max: AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'Demasiados intentos de autenticación, espera unos minutos',
    data: null,
    error: 'AUTH_RATE_LIMIT_EXCEEDED',
  },
  skip: (req) => req.method === 'GET' && req.path === '/verify',
});

// Crear cuentas sin freno permitiría saltarse las cuotas gratis, que son por cuenta (IA, chatbot, videos).
const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: SIGNUP_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'Se han creado demasiadas cuentas desde esta conexión. Inténtalo más tarde.',
    data: null,
    error: 'SIGNUP_RATE_LIMIT_EXCEEDED',
  },
});

// Informes CSP de la web: límite propio para no gastar el de la API de quien usa la app desde esa conexión.
const cspReportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Demasiados informes', data: null, error: 'RATE_LIMIT_EXCEEDED' },
});

// Errores de la app: mismo criterio. Una pantalla que falla en bucle no debe gastar el límite de la API.
const clientErrorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Demasiados informes', data: null, error: 'RATE_LIMIT_EXCEEDED' },
});

// Configuración de swagger-jsdoc
const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'MyVoice API',
      version: '1.0.0',
      description: 'Documentación automática de la API de MyVoice',
    },
    tags: [
      { name: 'Auth', description: 'Autenticación y sesión' },
      { name: 'Users', description: 'Gestión de usuarios' },
      { name: 'Profile', description: 'Perfil del usuario autenticado' },
      { name: 'Admin', description: 'Operaciones administrativas' },
      { name: 'Coaches', description: 'Flujo de coach y solicitudes' },
      { name: 'Routines', description: 'Gestión de rutinas' },
      { name: 'Exercises', description: 'Gestión de ejercicios' },
      { name: 'Progress', description: 'Seguimiento de progreso' },
      { name: 'Days', description: 'Días de entrenamiento' },
      { name: 'Videos', description: 'Búsqueda y CRUD de videos' },
      { name: 'App', description: 'Versión mínima y actual de la app móvil' },
      { name: 'Feedback', description: 'Comentarios y sugerencias de usuarios' },
      { name: 'ChatBot', description: 'Coach IA conversacional' },
    ],
    servers: [{ url: 'http://localhost:4000' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            message: { type: 'string', example: 'Error al procesar la solicitud' },
            data: { type: 'null', example: null },
            error: {
              oneOf: [{ type: 'string' }, { type: 'array' }, { type: 'object' }, { type: 'null' }],
              example: null,
            },
          },
        },
        UserSummary: {
          type: 'object',
          properties: {
            _id: { type: 'string', example: '67f0a1b2c3d4e5f678901234' },
            username: { type: 'string', example: 'navi' },
            email: { type: 'string', format: 'email', example: 'navi@example.com' },
            role: { type: 'string', example: 'user' },
          },
        },
        AuthLoginData: {
          type: 'object',
          properties: {
            token: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
            user: { $ref: '#/components/schemas/UserSummary' },
          },
        },
        AuthLoginResponse: {
          type: 'object',
          properties: {
            message: { type: 'string', example: 'Login exitoso' },
            data: { $ref: '#/components/schemas/AuthLoginData' },
            error: { type: 'null', example: null },
          },
        },
        AuthVerifyResponse: {
          type: 'object',
          properties: {
            message: { type: 'string', example: 'Token válido' },
            data: {
              type: 'object',
              properties: {
                user: { $ref: '#/components/schemas/UserSummary' },
                token: {
                  type: 'string',
                  description:
                    'Solo presente cuando el token está por expirar o es legacy: el cliente debe reemplazar el suyo.',
                },
              },
            },
            error: { type: 'null', example: null },
          },
        },
        MessageOnlySuccessResponse: {
          type: 'object',
          properties: {
            message: { type: 'string', example: 'Operación exitosa' },
            data: { nullable: true, example: null },
            error: { type: 'null', example: null },
          },
        },
        AuthLoginRequest: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email', example: 'user@example.com' },
            password: { type: 'string', format: 'password', example: '12345678' },
          },
        },
        ForgotPasswordRequest: {
          type: 'object',
          required: ['email'],
          properties: {
            email: { type: 'string', format: 'email', example: 'user@example.com' },
          },
        },
        ResetPasswordRequest: {
          type: 'object',
          required: ['token', 'password'],
          properties: {
            token: { type: 'string', example: 'jwt-reset-token' },
            password: { type: 'string', format: 'password', minLength: 8, example: 'newPassword123' },
          },
        },
      },
    },
  },
  apis: ['./src/routes/*.ts'], // Documenta tus rutas aquí
};
const swaggerSpec = swaggerJSDoc(swaggerOptions);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, { explorer: true }));

app.use(cors(createCorsOptions()));
app.use(express.json({ limit: '10mb' }));
app.use('/api/csp-report', cspReportLimiter, cspReportRoutes);
app.use('/api/client-errors', clientErrorLimiter, clientErrorRoutes);
app.use('/api', apiLimiter);

app.post('/api/users', signupLimiter);
// Salud y versión de la app responden aunque la base no esté: /api/health dice qué falla.
app.use('/api/health', healthRoutes);
app.use('/api/app', appRoutes);
app.use('/api', requireDb);
app.use('/api/users', userRoutes);
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/coaches', coachRoutes);
app.use('/api/routines', routineRoutes);
app.use('/api/exercises', exerciseRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/days', dayRoutes);
app.use('/api/videos', videoRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/chatBot', chatBotRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/trial', trialRoutes);
app.use('/api/shared-routines', sharedRoutineRoutes);
app.use('/api/challenge', challengeRoutes);
app.use('/api/hands-free', handsFreeRoutes);
app.use('/api', apiNotFound);

app.use(errorHandler);

void connectDB();

// Una promesa rechazada sin manejar apaga Node, y en Vercel eso es un 500 FUNCTION_INVOCATION_FAILED para la
// petición en curso. Se registra para verlo en los logs sin tirar la instancia.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});

/**
 * Vercel lee este objeto al construir (@vercel/node). Sin él la función se corta a los 10 s (plan Hobby) y la IA
 * no alcanza a responder. 60 s es el máximo de Hobby sin Fluid compute.
 */
export const config = { maxDuration: 60 };

export default app;

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}
