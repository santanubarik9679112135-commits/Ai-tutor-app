import { Router, type NextFunction, type Request, type Response } from 'express';
import { getPersona, personaCards } from '../data/personas.js';
import { generateReply } from '../lib/chat.js';
import { synthesize } from '../lib/tts.js';
import {
  checkCode,
  deleteCode,
  deleteReferral,
  generateCode,
  grantFreeAccessCode,
  listCodes,
  listReferrals,
  markUsed,
  publicConfig,
  setBlocked,
  submitReferral,
  submitUtr,
  updateConfig,
  updateReferralStatus,
} from '../lib/store.js';
import type { ChatMessage, LanguageMode } from '../../../shared/types.js';

function parseMode(v: unknown): LanguageMode {
  if (v === 'bengali' || v === 'banglish' || v === 'english' || v === 'hindi') return v;
  return 'bengali';
}

function sanitizeHistory(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m: any) => ({
      role: m.role,
      content: m.content,
      ...(typeof m.imageDataUrl === 'string' && m.imageDataUrl.startsWith('data:image/')
        ? { imageDataUrl: m.imageDataUrl }
        : {}),
    }));
}

export const apiRouter = Router();

const ADMIN_PASSWORD = process.env.BESTIE_ADMIN_PASSWORD || 'santanuadmin';

function userKey(req: Request): string | undefined {
  const key = req.header('x-user-gemini-key');
  return key?.trim() ? key.trim() : undefined;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.header('x-admin-password') !== ADMIN_PASSWORD) {
    res.status(401).json({ error: 'Wrong admin password' });
    return;
  }
  next();
}

function requireAccess(req: Request, res: Response, next: NextFunction): void {
  void checkCode(req.header('x-access-code') || '')
    .then((result) => {
      if (!result.ok) {
        res.status(401).json({ error: result.reason || 'Access code required' });
        return;
      }
      next();
    })
    .catch(next);
}

apiRouter.get('/public/config', async (_req, res) => {
  try {
    res.json(await publicConfig());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not load configuration' });
  }
});

apiRouter.post('/public/verify', async (req, res) => {
  try {
    const result = await checkCode(String(req.body?.code || ''));
    if (!result.ok || !result.code) {
      res.status(401).json({ error: result.reason || 'Invalid access code' });
      return;
    }
    await markUsed(result.code);
    res.json({ ok: true, code: result.code });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not verify code' });
  }
});

apiRouter.post('/public/free-access', async (_req, res) => {
  try {
    const cfg = await publicConfig();
    if (cfg.price > 0) {
      res.status(400).json({ error: 'Subscription is not free' });
      return;
    }
    const code = await grantFreeAccessCode();
    await markUsed(code.code);
    res.json({ ok: true, code: code.code });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not grant free access' });
  }
});

apiRouter.post('/public/submit-utr', async (req, res) => {
  try {
    const { utr, name, phone } = req.body || {};
    const code = await submitUtr(utr, name, phone);
    await markUsed(code.code);
    res.json({ ok: true, code: code.code });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Could not submit UTR' });
  }
});

apiRouter.post('/public/submit-referral', async (req, res) => {
  try {
    const { name, phone, referralCode } = req.body || {};
    let deviceId = req.header('x-device-id');
    if (!deviceId) {
      deviceId = 'dev-' + Math.random().toString(36).slice(2, 10);
    }
    const userAgent = req.header('user-agent') || '';
    const result = await submitReferral({ name, phone, referralCode, deviceId, userAgent });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Could not submit VIP referral' });
  }
});

apiRouter.get('/admin/config', requireAdmin, async (_req, res) => {
  try {
    res.json(await publicConfig());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not load configuration' });
  }
});

apiRouter.put('/admin/config', requireAdmin, async (req, res) => {
  try {
    res.json(await updateConfig({ price: req.body?.price, upiId: req.body?.upiId, validity: req.body?.validity }));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Could not update configuration' });
  }
});

apiRouter.get('/admin/codes', requireAdmin, async (_req, res) => {
  try {
    res.json(await listCodes());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not load codes' });
  }
});

apiRouter.post('/admin/codes', requireAdmin, async (req, res) => {
  try {
    res.status(201).json(await generateCode({ validity: req.body?.validity, paid: req.body?.paid }));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Could not generate code' });
  }
});

apiRouter.post('/admin/codes/:id/block', requireAdmin, async (req, res) => {
  try {
    const code = await setBlocked(req.params.id, true);
    if (!code) {
      res.status(404).json({ error: 'Code not found' });
      return;
    }
    res.json(code);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not block code' });
  }
});

apiRouter.post('/admin/codes/:id/unblock', requireAdmin, async (req, res) => {
  try {
    const code = await setBlocked(req.params.id, false);
    if (!code) {
      res.status(404).json({ error: 'Code not found' });
      return;
    }
    res.json(code);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not unblock code' });
  }
});

apiRouter.delete('/admin/codes/:id', requireAdmin, async (req, res) => {
  try {
    const deleted = await deleteCode(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Code not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not delete code' });
  }
});

apiRouter.get('/admin/referrals', requireAdmin, async (_req, res) => {
  try {
    res.json(await listReferrals());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not load referrals' });
  }
});

apiRouter.post('/admin/referrals/:id/status', requireAdmin, async (req, res) => {
  try {
    const status = req.body?.status;
    if (status !== 'approved' && status !== 'rejected' && status !== 'revoked') {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const updated = await updateReferralStatus(req.params.id, status);
    if (!updated) {
      res.status(404).json({ error: 'Referral not found' });
      return;
    }
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not update referral status' });
  }
});

apiRouter.delete('/admin/referrals/:id', requireAdmin, async (req, res) => {
  try {
    const deleted = await deleteReferral(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Referral not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not delete referral' });
  }
});

apiRouter.use(requireAccess);

apiRouter.get('/personas', (_req, res) => {
  res.json(personaCards());
});

apiRouter.get('/greeting', async (req, res) => {
  try {
    const persona = getPersona(String(req.query.persona || ''));
    if (!persona) {
      res.status(404).json({ error: 'Persona not found' });
      return;
    }
    const mode = parseMode(req.query.mode);
    const text = persona.greeting[mode];

    res.json({ text });
  } catch (err: any) {
    console.error('[greeting]', err);
    res.status(500).json({ error: err?.message || 'Greeting failed' });
  }
});

apiRouter.post('/speak', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (!text) {
      res.status(400).json({ error: 'Nothing to speak' });
      return;
    }
    const mode = parseMode(req.body?.mode);
    const persona = String(req.body?.persona || 'girlfriend');
    const audio = await synthesize(text, mode, persona);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.send(audio);
  } catch (err: any) {
    console.error('[speak]', err);
    res.status(500).json({ error: err?.message || 'Speech failed' });
  }
});

apiRouter.post('/turn', async (req, res) => {
  try {
    const persona = getPersona(String(req.body?.persona || ''));
    if (!persona) {
      res.status(404).json({ error: 'Persona not found' });
      return;
    }

    const mode = parseMode(req.body?.mode);
    const responseLength = req.body?.responseLength === 'detailed' ? 'detailed' : 'short';
    let history: ChatMessage[] = [];
    try {
      history = sanitizeHistory(JSON.parse(String(req.body?.history || '[]')));
    } catch {
      history = [];
    }

    const userText = String(req.body?.text || '').trim();
    const rawImage = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
    const imageDataUrl = rawImage.startsWith('data:image/') ? rawImage : undefined;

    if (!userText && !imageDataUrl) {
      res.status(400).json({ error: 'Nothing to respond to. Please speak or add an image.' });
      return;
    }

    const reply = await generateReply({ persona, mode, history, userText, imageDataUrl, responseLength, apiKey: userKey(req) });

    res.json({
      transcript: userText,
      reply,
    });
  } catch (err: any) {
    console.error('[turn]', err);
    res.status(500).json({ error: err?.message || 'Something went wrong' });
  }
});
