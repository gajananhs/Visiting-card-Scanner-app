import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

/**
 * Native document scanner (react-native-document-scanner-plugin):
 * - iOS: VisionKit `VNDocumentCameraViewController`
 * - Android: Google ML Kit Document Scanner (Google Play services)
 *
 * Both provide automatic edge detection, auto-capture, perspective correction
 * and manual corner adjustment. Requires a development build.
 */
export function isDocumentScannerAvailable(): boolean {
  if (Platform.OS === 'web') return false;
  try {
    return Boolean(TurboModuleRegistry.get('DocumentScanner') ?? NativeModules.DocumentScanner);
  } catch {
    return false;
  }
}

export interface DocumentScanResult {
  images: string[];
  cancelled: boolean;
}

export async function scanWithDocumentScanner(maxPages = 2): Promise<DocumentScanResult> {
  if (!isDocumentScannerAvailable()) {
    throw new Error('The automatic scanner needs a development build of the app.');
  }
  const mod = await import('react-native-document-scanner-plugin');
  const res = await mod.default.scanDocument({
    maxNumDocuments: maxPages,
    croppedImageQuality: 95,
    responseType: mod.ResponseType.ImageFilePath,
  });
  if (res.status === mod.ScanDocumentResponseStatus.Cancel || !res.scannedImages?.length) {
    return { images: [], cancelled: true };
  }
  return {
    images: res.scannedImages.map((p) => (p.startsWith('file://') || p.startsWith('content://') ? p : `file://${p}`)),
    cancelled: false,
  };
}
