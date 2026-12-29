import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve('firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: unknown };
    if (
      typeof raw.projectId === 'string' &&
      raw.projectId.trim() &&
      raw.projectId !== 'remixed-project-id'
    ) {
      return raw.projectId.trim();
    }
  } catch {
    // Config missing or unreadable
  }
  return null;
}

const projectId = loadFirebaseProjectId();

export function isFirebaseAuthConfigured(): boolean {
  return Boolean(projectId);
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  if (!projectId) {
    throw new Error('Firebase project configuration is missing.');
  }
  // Needs NO IAM or service account key — only projectId is required for public signature verification
  const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(adminApp).verifyIdToken(idToken);
}
