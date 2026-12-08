import { render, screen } from '@testing-library/react-native';


import { DigitalCardView } from '../components/DigitalCardView';
import { QRCode } from '../components/QRCode';
import { TEMPLATES, cardDefaults } from '../model';
import type { CardTemplateId } from '@/types/models';

// lucide ships ESM-only .mjs, which the shared Jest transform does not cover; icons are irrelevant here.
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));

function makeCard(templateId: CardTemplateId) {
  const d = cardDefaults();
  return {
    theme: { ...d.theme, templateId },
    fields: {
      ...d.fields,
      fullName: 'Priya Sharma',
      designation: 'Head of Partnerships',
      company: 'Loom & Lantern',
      phone: '+91 98450 12345',
      email: 'priya@loomlantern.in',
      address: '12 Residency Road, Bengaluru',
    },
    visibility: d.visibility,
    photoLocalUri: null,
    photoUrl: null,
    logoLocalUri: null,
    logoUrl: null,
  };
}

describe('DigitalCardView', () => {
  it.each(TEMPLATES.map((t) => t.id))('renders the %s template', async (id) => {
    await render(<DigitalCardView card={makeCard(id)} width={340} />);
    expect(screen.getAllByText('Priya Sharma').length).toBeGreaterThan(0);
    expect(screen.getByText(/priya@loomlantern\.in/)).toBeTruthy();
  });

  it('never shows private fields in public mode', async () => {
    await render(<DigitalCardView card={makeCard('split')} width={340} publicOnly />);
    expect(screen.queryByText(/Residency Road/)).toBeNull();
    expect(screen.getByLabelText(/Business card: Priya Sharma/)).toBeTruthy();
  });

  it('shows the owner their private fields', async () => {
    await render(<DigitalCardView card={makeCard('split')} width={340} />);
    expect(screen.getByText(/Residency Road/)).toBeTruthy();
  });
});

describe('QRCode', () => {
  it('renders an accessible QR image', async () => {
    await render(<QRCode value="https://cards.example.com/c/AbCdEfGhIjKlMn" size={200} badge={{ label: 'PS' }} accessibilityLabel="Card QR" />);
    expect(screen.getByLabelText('Card QR')).toBeTruthy();
  });
});
