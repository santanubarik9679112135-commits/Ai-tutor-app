export type LanguageMode = 'bengali' | 'banglish' | 'english' | 'hindi';

export type Validity = '1d' | '7d' | '30d' | 'lifetime';

export type PublicConfig = {
  price: number;
  upiId: string;
  priceLabel: string;
  validity: Validity;
};

export type AccessCode = {
  id: string;
  code: string;
  paid: boolean;
  validity: Validity;
  createdAt: string;
  expiresAt: string | null;
  blocked: boolean;
  lastUsedAt: string | null;
};

export type ReferralSubmission = {
  id: string;
  name: string;
  contact: string;
  referralCode: string;
  deviceId: string;
  status: 'trial' | 'pending' | 'approved' | 'rejected' | 'revoked';
  createdAt: string;
  expiresAt: string | null;
  lastActiveAt: string | null;
  userAgent: string;
};

export type PersonaCard = {
  id: string;
  name: string;
  role: string;
  tagline: string;
  avatar: string;
  accentColor: string;
};

export type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  imageDataUrl?: string;
};

export type TurnResponse = {
  transcript: string;
  reply: string;
};

export type GreetingResponse = {
  text: string;
};
