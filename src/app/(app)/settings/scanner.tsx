import { StyleSheet } from 'react-native';

import { OptionList } from '@/components/common/OptionList';
import { GroupLabel, ListGroup, Screen, ScreenHeader, Text, ToggleRow } from '@/components/ui';
import { isDocumentScannerAvailable } from '@/features/scanner/documentScanner';
import { isOcrAvailable } from '@/features/ocr/engine';
import { useSettingsStore, type OcrScript } from '@/stores/settingsStore';

const COUNTRIES = [
  { value: 'IN', label: 'India (+91)' },
  { value: 'AE', label: 'United Arab Emirates (+971)' },
  { value: 'SG', label: 'Singapore (+65)' },
  { value: 'US', label: 'United States (+1)' },
  { value: 'GB', label: 'United Kingdom (+44)' },
  { value: 'AU', label: 'Australia (+61)' },
  { value: 'DE', label: 'Germany (+49)' },
] as const;

export default function ScannerSettings() {
  const ocrScript = useSettingsStore((s) => s.ocrScript);
  const country = useSettingsStore((s) => s.defaultCountry);
  const saveImages = useSettingsStore((s) => s.saveOriginalImages);
  const set = useSettingsStore((s) => s.set);
  const ocr = isOcrAvailable();
  const auto = isDocumentScannerAvailable();

  return (
    <Screen header={<ScreenHeader variant="inline" back="back" title="Scanner" />}>
      <Text variant="footnote" color="textSecondary" style={styles.lead}>
        Text recognition runs entirely on this phone with Google ML Kit
        {ocr ? '' : ' — not available in this build (install a development build)'}.
        {auto ? ' Automatic edge detection is available.' : ''}
      </Text>

      <GroupLabel title="Card language" />
      <OptionList<OcrScript>
        value={ocrScript}
        onChange={(v) => set('ocrScript', v)}
        options={[
          { value: 'latin', label: 'English & Latin scripts', subtitle: 'Best for most Indian business cards' },
          { value: 'devanagari', label: 'Hindi, Marathi, Nepali', subtitle: 'Devanagari plus English on the same card' },
          { value: 'chinese', label: 'Chinese' },
          { value: 'japanese', label: 'Japanese' },
          { value: 'korean', label: 'Korean' },
        ]}
      />

      <GroupLabel title="Default country for phone numbers" style={styles.group} />
      <OptionList<string>
        value={country}
        onChange={(v) => set('defaultCountry', v as typeof country)}
        options={COUNTRIES.map((c) => ({ value: c.value, label: c.label }))}
      />

      <GroupLabel title="Card images" style={styles.group} />
      <ListGroup>
        <ToggleRow
          title="Keep card photos with contacts"
          subtitle="Turn off to store only the extracted details"
          value={saveImages}
          onValueChange={(v) => set('saveOriginalImages', v)}
        />
      </ListGroup>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { marginBottom: 18 },
  group: { marginTop: 26 },
});
