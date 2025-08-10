#!/usr/bin/env ts-node
// @ts-nocheck

import * as fs from 'fs';
import * as path from 'path';

import { ContactCreateOrchestrator } from '../src/services/contact/ContactCreateOrchestrator';
import { ContactDeduplicationService } from '../src/services/contact/ContactDeduplicationService';
import PublicEnhancementLLMService from '../src/services/linkedin/PublicEnhancementLLMService';
import { PromptManager } from '../src/services/PromptManager';
import AIService from '../src/services/AIService';
import TransformersService from '../src/services/TransformersService';
import EmbeddingsService from '../src/services/EmbeddingsService';
import ServiceManager from '../tests/shims/serviceManager.shim';

function parseArgs(argv: string[]) {
  const args: Record<string, any> = { _: [] };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const without = a.replace(/^--/, '');
      if (without.includes('=')) {
        const [k, v] = without.split('=');
        args[k] = v === undefined ? true : v;
      } else {
        const k = without;
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
          args[k] = next;
          i += 1;
        } else {
          args[k] = true;
        }
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

function ensureDir(p: string) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function writeJson(p: string, data: any) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, JSON.stringify(data, null, 2), 'utf8');
}

async function bootstrapFixtures(root = 'fixtures/contacts') {
  const existing = [
    {
      first_name: 'Dana',
      last_name: 'Scully',
      email: 'dana@fbi.gov',
      company: 'FBI',
    },
    {
      first_name: 'Olivier',
      last_name: 'Schaer',
      email: 'olivier@sample.com',
      company: 'Sample Co',
    },
  ];
  const newDana = {
    firstName: 'Dana',
    lastName: 'Scully',
    emails: [{ id: 'email-1', value: 'dana@fbi.gov', isPrimary: true }],
    phones: [{ id: 'phone-1', value: '+1 202-000-0000', isPrimary: true }],
    company: 'FBI',
    jobTitle: '',
    linkedinUrl: '',
    notes: '',
  };
  const newOlivier = {
    firstName: 'Olivier',
    lastName: 'Schaer',
    emails: [{ id: 'email-2', value: 'oschaer@acme.com', isPrimary: true }],
    phones: [],
    company: 'Acme Inc',
    jobTitle: 'Engineer',
    linkedinUrl: '',
    notes: '',
  };

  const rootDir = path.resolve(root);
  ensureDir(rootDir);
  writeJson(path.join(rootDir, 'existing.json'), existing);
  ensureDir(path.join(rootDir, 'new'));
  writeJson(path.join(rootDir, 'new', 'dana.json'), newDana);
  writeJson(path.join(rootDir, 'new', 'olivier.json'), newOlivier);
}

function toUnifiedFormData(input: any) {
  // Map flexible input to UnifiedContactFormData shape expected by services/UI
  const emailsArr = Array.isArray(input.emails)
    ? input.emails.map((e: any, idx: number) =>
        typeof e === 'string'
          ? { id: `email-${idx}`, value: e, isPrimary: idx === 0 }
          : e
      )
    : input.email
      ? [{ id: 'email-0', value: String(input.email), isPrimary: true }]
      : [];
  const phonesArr = Array.isArray(input.phones)
    ? input.phones.map((p: any, idx: number) =>
        typeof p === 'string'
          ? { id: `phone-${idx}`, value: p, isPrimary: idx === 0 }
          : p
      )
    : input.phone
      ? [{ id: 'phone-0', value: String(input.phone), isPrimary: true }]
      : [];
  return {
    firstName: input.firstName || input.first_name || '',
    lastName: input.lastName || input.last_name || '',
    displayName: input.displayName || input.display_name || '',
    emails: emailsArr,
    phones: phonesArr,
    addresses: input.addresses || [],
    meetingIds: input.meetingIds || [],
    company: input.company || '',
    jobTitle: input.jobTitle || input.job_title || '',
    linkedinUrl: input.linkedinUrl || input.linkedin || '',
    notes: input.notes || '',
  };
}

async function seedExistingContacts(contactService: any, filePath: string) {
  const existingRaw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const arr = Array.isArray(existingRaw) ? existingRaw : [existingRaw];
  for (const c of arr) {
    await contactService.create({
      first_name: c.first_name || c.firstName || '',
      last_name: c.last_name || c.lastName || '',
      email:
        c.email ||
        (Array.isArray(c.emails) ? c.emails[0]?.value || c.emails[0] : ''),
      phone:
        c.phone ||
        (Array.isArray(c.phones) ? c.phones[0]?.value || c.phones[0] : ''),
      company: c.company || '',
    });
  }
}

async function collectInputFiles(args: any): Promise<string[]> {
  const files: string[] = [];
  if (args.file) {
    files.push(path.resolve(String(args.file)));
  }
  if (args.dir) {
    const dirPath = path.resolve(String(args.dir));
    const newDir = path.join(dirPath, 'new');
    if (fs.existsSync(newDir)) {
      for (const f of fs.readdirSync(newDir)) {
        if (f.endsWith('.json')) files.push(path.join(newDir, f));
      }
    } else {
      for (const f of fs.readdirSync(dirPath)) {
        if (f.endsWith('.json') && f !== 'existing.json')
          files.push(path.join(dirPath, f));
      }
    }
  }
  if (files.length === 0)
    throw new Error('No input files found. Use --file or --dir.');
  return files;
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.bootstrap) {
    await bootstrapFixtures(args.dir || 'fixtures/contacts');
    console.log(
      `Bootstrapped sample fixtures under ${args.dir || 'fixtures/contacts'}`
    );
    return;
  }

  // Initialize minimal in-memory services (no Electron required)
  const svcMgr = new ServiceManager();
  await svcMgr.initialize();
  const contactService = svcMgr.getService('ContactService');

  // Optional seeding of existing contacts
  const inferredExisting =
    args.existing ||
    (args.dir ? path.join(String(args.dir), 'existing.json') : null);
  if (inferredExisting && fs.existsSync(String(inferredExisting))) {
    await seedExistingContacts(contactService, String(inferredExisting));
  }

  // AI + Prompt setup
  const fakeSettingsService = {
    async getAll() {
      return { aiModel: args['use-local'] ? 'local' : 'local' };
    },
    async getSettings() {
      return { aiModel: args['use-local'] ? 'local' : 'local' };
    },
  } as any;
  const transformers = new TransformersService({
    useLocalModels: !!args['use-local'],
  });
  if (args['use-local']) {
    await transformers.initialize().catch(() => {});
  }
  const aiService = new AIService(fakeSettingsService, transformers, null);
  await aiService.initialize().catch(() => {});

  // Optional embeddings + vector store setup for candidate narrowing
  let vectorStore: any = null;
  let embeddings: EmbeddingsService | null = null;
  if (args['use-embeddings']) {
    try {
      const { default: VectorStoreService } = await import(
        '../src/services/vector/VectorStoreService'
      );
      vectorStore = new (VectorStoreService as any)();
      await vectorStore.initialize('intfloat/e5-small-v2', 384);
      embeddings = new EmbeddingsService(
        transformers as any,
        'intfloat/e5-small-v2'
      );
    } catch (e) {
      vectorStore = null;
      embeddings = null;
    }
  }

  const promptManager = new PromptManager();
  if (!promptManager.isInitialized?.()) {
    await promptManager.initialize?.().catch(() => {});
  }

  const dedupService = new ContactDeduplicationService(
    promptManager as any,
    aiService as any,
    contactService as any
  );
  await dedupService.initializeService?.().catch(() => {});

  // Simple rule-based company extraction (optional)
  let companyExtractionService: any = null;
  try {
    const CompanyExtractionService =
      require('../src/services/company/CompanyExtractionService')
        .CompanyExtractionService ||
      require('../src/services/company/CompanyExtractionService').default;
    companyExtractionService = new CompanyExtractionService();
  } catch {
    companyExtractionService = {
      async extractFromEmail() {
        return { success: false };
      },
    };
  }

  const publicLinkedInScraperService = {
    async searchLinkedInProfile() {
      return { data: [] };
    },
  };
  const publicEnhancementLLM = new PublicEnhancementLLMService(
    aiService as any,
    publicLinkedInScraperService as any,
    promptManager as any
  );

  const services = {
    contactDeduplicationService: dedupService,
    companyExtractionService,
    companyLLMExtractionService: null,
    publicLinkedInScraperService,
    publicEnhancementLLMService: publicEnhancementLLM,
    contactService,
  } as any;

  const files = await collectInputFiles(args);

  const results: any[] = [];
  for (const f of files) {
    const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
    const form = toUnifiedFormData(raw);

    const preSummary: any = {
      file: f,
      firstName: form.firstName,
      lastName: form.lastName,
    };
    try {
      // Optional embedding-based candidate narrowing (no-op if disabled)
      if (vectorStore && embeddings) {
        const vec = await embeddings.embedContact({
          first_name: form.firstName,
          last_name: form.lastName,
          emails: form.emails,
          phones: form.phones,
          company: form.company,
          job_title: form.jobTitle,
          notes: form.notes,
        } as any);
        const neighbors = await vectorStore.search(vec.values, 50);
        preSummary.embeddingNeighbors = neighbors?.length || 0;
      }

      const pre = await ContactCreateOrchestrator.runPreCreate(
        {
          first_name: form.firstName,
          last_name: form.lastName,
          emails: form.emails,
          phones: form.phones,
          company: form.company,
          job_title: form.jobTitle,
          linkedin_url: form.linkedinUrl,
          notes: form.notes,
        },
        services
      );
      preSummary.preCreate = { ok: true, data: pre };
    } catch (e) {
      preSummary.preCreate = {
        ok: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }

    // Optional public enhancement (non-blocking)
    if (!args['skip-enhancement']) {
      try {
        const enh = await publicEnhancementLLM.enhanceFromPublic({
          first_name: form.firstName,
          last_name: form.lastName,
          company: form.company || null,
        });
        preSummary.publicEnhancement = enh;
      } catch (e) {
        preSummary.publicEnhancement = { success: true, data: {} };
      }
    }

    results.push(preSummary);
  }

  // Pretty print
  console.log(
    JSON.stringify(
      {
        ok: true,
        processed: results.length,
        results,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(
    JSON.stringify({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    })
  );
  process.exit(1);
});
