import { CloudDownload, FileImage, FileSpreadsheet, FileText, Presentation, File as FileIcon } from 'lucide-react-native';

import { ListRow } from '@/components/ui';
import { useTheme } from '@/theme';
import type { DocumentItem } from '@/types/models';

import { KIND_LABELS, documentKind, formatBytes, type DocumentKind } from '../rules';
import { isOnDevice } from '../service';

const ICONS: Record<DocumentKind, typeof FileText> = {
  pdf: FileText,
  image: FileImage,
  slides: Presentation,
  doc: FileText,
  sheet: FileSpreadsheet,
  file: FileIcon,
};

export function DocumentRow({
  doc,
  onPress,
  onLongPress,
  trailing,
  showCompany = true,
}: {
  doc: DocumentItem;
  onPress?: () => void;
  onLongPress?: () => void;
  trailing?: React.ReactNode;
  showCompany?: boolean;
}) {
  const theme = useTheme();
  const kind = documentKind(doc.mimeType);
  const local = isOnDevice(doc);
  const meta = [KIND_LABELS[kind], formatBytes(doc.sizeBytes), doc.category, showCompany ? doc.company : '']
    .filter(Boolean)
    .join(' · ');
  return (
    <ListRow
      icon={ICONS[kind]}
      iconTint={kind === 'pdf' ? theme.colors.danger : kind === 'sheet' ? theme.colors.success : theme.colors.info}
      title={doc.title}
      subtitle={local ? meta : `${meta} · in your account`}
      numberOfLines={1}
      onPress={onPress}
      onLongPress={onLongPress}
      trailing={trailing ?? (local ? undefined : <CloudDownload size={18} color={theme.colors.textTertiary} />)}
      chevron={!trailing && !!onPress}
    />
  );
}
