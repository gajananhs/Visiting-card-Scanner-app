import { Asset, requestPermissionsAsync } from 'expo-media-library';

import { saveQrPngToGallery } from '../share';

jest.mock('expo-media-library', () => ({ requestPermissionsAsync: jest.fn(), Asset: { create: jest.fn() } }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('@/services/files', () => ({ areaDir: () => 'file:///exports', writeTextFile: jest.fn() }));
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation((dir: string, name: string) => ({
    uri: `${dir}/${name}`,
    exists: false,
    create: jest.fn(),
    delete: jest.fn(),
    write: jest.fn(),
  })),
}));

const perm = requestPermissionsAsync as jest.Mock;
const create = Asset.create as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe('saveQrPngToGallery', () => {
  it('asks for write-only photo access and saves the PNG', async () => {
    perm.mockResolvedValue({ granted: true });
    create.mockResolvedValue({});
    await expect(saveQrPngToGallery('iVBORw0KGgo=', 'Priya Sharma')).resolves.toEqual({ ok: true });
    expect(perm).toHaveBeenCalledWith(true, ['photo']);
    expect(create).toHaveBeenCalledWith(expect.stringMatching(/^file:\/\/\/exports\/.+-qr\.png$/));
  });

  it('explains when photo access is denied and saves nothing', async () => {
    perm.mockResolvedValue({ granted: false });
    const res = await saveQrPngToGallery('x', 'card');
    expect(res).toMatchObject({ ok: false, reason: 'denied' });
    expect(create).not.toHaveBeenCalled();
  });

  it('reports a failure instead of throwing', async () => {
    perm.mockResolvedValue({ granted: true });
    create.mockRejectedValue(new Error('disk full'));
    await expect(saveQrPngToGallery('x', 'card')).resolves.toMatchObject({ ok: false, reason: 'failed' });
  });
});
