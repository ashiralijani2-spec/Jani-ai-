import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ReplyLanguage = 'ur' | 'en' | 'hi' | 'zh';

const ALLOWED_LANGUAGES = new Set<ReplyLanguage>(['ur', 'en', 'hi', 'zh']);
const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

function buildLanguageInstruction(lang: ReplyLanguage): string {
  switch (lang) {
    case 'en':
      return 'Always write the reply field in natural concise English.';
    case 'hi':
      return 'Always write the reply field in natural concise Hindi (Devanagari script).';
    case 'zh':
      return 'Always write the reply field in natural concise Simplified Chinese.';
    case 'ur':
    default:
      return 'Always write the reply field in natural concise Urdu (اردو رسم الخط / Urdu script).';
  }
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/gemini/status', (_req: Request, res: Response) => {
    const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.json({
      configured,
      model: GEMINI_MODEL
    });
  });

  app.post('/api/gemini/fallback', async (req: Request, res: Response) => {
    const rawCommand = typeof req.body?.command === 'string' ? req.body.command.trim() : '';
    const rawUserName = typeof req.body?.userName === 'string' ? req.body.userName.trim() : '';
    const rawLang = typeof req.body?.targetLanguage === 'string' ? req.body.targetLanguage : 'ur';

    if (!rawCommand) {
      res.status(400).json({ error: 'Command text is required.' });
      return;
    }
    if (rawCommand.length > 4000) {
      res.status(400).json({ error: 'Command text exceeds maximum allowed length (4000 chars).' });
      return;
    }

    const targetLanguage: ReplyLanguage = ALLOWED_LANGUAGES.has(rawLang as ReplyLanguage)
      ? (rawLang as ReplyLanguage)
      : 'ur';
    const userName = rawUserName.slice(0, 80) || 'Commander';

    let ai: GoogleGenAI;
    try {
      ai = getGeminiClient();
    } catch {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        code: 'MISSING_GEMINI_API_KEY'
      });
      return;
    }

    const systemInstruction =
      `You are JANI AI v1.0, a Cyber Personal Assistant. Address the user as ${userName}. ` +
      `${buildLanguageInstruction(targetLanguage)} ` +
      `Classify the user command into one structured JSON object with action, target, and reply. ` +
      `Valid actions: OPEN_SETTING (target: microphone|accessibility|overlay|notifications|storage|alarms), ` +
      `TORCH_ON, TORCH_OFF, OPEN_APP (target: whatsapp|tiktok|youtube|browser|dummy_web), ` +
      `OPEN_DEVICE_SETTING (target: wifi|bluetooth|internet|settings), NET_SEARCH (target: search query), ` +
      `RUN_DIAGNOSTICS, LOCK_APP, ANSWER.`;

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Command: ${rawCommand}`,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              action: {
                type: Type.STRING,
                description: 'Selected action identifier.'
              },
              target: {
                type: Type.STRING,
                description: 'Optional target parameter for the action.'
              },
              reply: {
                type: Type.STRING,
                description: 'Natural spoken reply in the requested language.'
              }
            },
            required: ['action', 'target', 'reply']
          }
        }
      });

      const rawText = (response.text ?? '').trim();
      const cleaned = rawText
        .replace(/^```json/i, '')
        .replace(/^```/i, '')
        .replace(/```$/i, '')
        .trim();

      let parsed: { action?: string; target?: string; reply?: string } = {};
      try {
        parsed = JSON.parse(cleaned || '{}');
      } catch {
        parsed = {
          action: 'ANSWER',
          target: '',
          reply: rawText || (targetLanguage === 'en' ? 'Done.' : 'جی، مکمل ہو گیا۔')
        };
      }

      res.json({
        ok: true,
        action: typeof parsed.action === 'string' ? parsed.action : 'ANSWER',
        target: typeof parsed.target === 'string' ? parsed.target : '',
        reply:
          typeof parsed.reply === 'string' && parsed.reply.trim()
            ? parsed.reply.trim()
            : targetLanguage === 'en'
              ? 'Done.'
              : 'جی، مکمل ہو گیا۔',
        language: targetLanguage,
        model: GEMINI_MODEL
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini request failed.';
      const statusMatch = message.match(/\b(400|401|403|404|429|500|502|503)\b/);
      const httpStatus = statusMatch ? Number(statusMatch[1]) : 502;
      res.status(httpStatus).json({
        error: message
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req: Request, res: Response, next) => {
        if (req.path.startsWith('/api/')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`JANI AI server running on http://0.0.0.0:${port}`);
  });
}

void createApp();
