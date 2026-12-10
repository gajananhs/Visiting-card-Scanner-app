import { emptyDraft } from '@/features/contacts/draft';
import { DEFAULT_LEAD_FIELDS, type Contact } from '@/types/models';

import { buildContactContext } from '../context';

describe('buildContactContext', () => {
  const contact: Contact = {
    ...DEFAULT_LEAD_FIELDS,
    ...emptyDraft({
      fullName: 'Priya Sharma',
      jobTitle: 'CTO',
      company: 'Acme',
      phones: [{ kind: 'mobile', value: '+91 98765 43210' }],
      emails: [{ kind: 'work', value: 'priya@acme.in' }],
      address: { street: '12 MG Road', city: 'Pune', state: '', postalCode: '411001', country: 'India' },
      notes: 'Interested in a pilot',
      metAt: 'TiE Summit',
    }),
    id: 'c1',
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
  };

  it('includes only what the assistant needs', () => {
    const ctx = buildContactContext(contact, {
      notes: [
        { id: 'n', contactId: 'c1', kind: 'voice', body: '', audioLocalUri: 'file://x', audioStoragePath: null, durationMs: 1, transcript: 'Call back in May', eventId: null, createdAt: '', updatedAt: '', deletedAt: null },
      ],
    });
    expect(ctx).toMatchObject({ name: 'Priya Sharma', jobTitle: 'CTO', company: 'Acme', metAt: 'TiE Summit' });
    expect(ctx.notes).toEqual(['Interested in a pilot', 'Call back in May']);
    const json = JSON.stringify(ctx);
    expect(json).not.toContain('98765');
    expect(json).not.toContain('priya@acme.in');
    expect(json).not.toContain('MG Road');
  });

  it('truncates very long notes', () => {
    const ctx = buildContactContext({ ...contact, notes: 'x'.repeat(5000) });
    expect(ctx.notes[0].length).toBeLessThanOrEqual(1201);
  });
});
