import { forwardRef, useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Image as SvgImage, Path, Rect, Text as SvgText } from 'react-native-svg';

import { encodeQr, matrixToPath, type QrEcc } from '../qr';

export interface QRBadge {
  /** Initials or a short mark shown in the centre. */
  label?: string;
  /** Local or remote image (logo / photo) shown in the centre instead of the label. */
  imageUri?: string | null;
  color?: string;
}

export interface QRCodeProps {
  value: string;
  size: number;
  color?: string;
  background?: string;
  /** Quiet zone in modules. */
  quiet?: number;
  ecc?: QrEcc;
  badge?: QRBadge | null;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * QR code drawn as a single SVG path. With a centre badge the error correction
 * is raised to H (30 %) so the covered modules never affect scanning.
 */
export const QRCode = forwardRef<Svg, QRCodeProps>(function QRCode(
  { value, size, color = '#14161A', background = '#FFFFFF', quiet = 2, ecc, badge, style, accessibilityLabel },
  ref,
) {
  const hasBadge = Boolean(badge);
  const level: QrEcc = hasBadge ? 'H' : (ecc ?? 'M');
  const qr = useMemo(() => {
    try {
      const matrix = encodeQr(value, level);
      // Badge covers ~22 % of the width → ~5 % of the area, well inside H's budget.
      const clear = hasBadge ? Math.max(5, Math.round(matrix.size * 0.22)) : 0;
      return matrixToPath(matrix, { quiet, clearCenter: clear });
    } catch {
      return null;
    }
  }, [value, level, quiet, hasBadge]);

  if (!qr) {
    return <View style={[{ width: size, height: size, backgroundColor: background }, style]} />;
  }

  const b = qr.badge;
  const pad = 0.5;
  return (
    <View style={style} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel ?? 'QR code'}>
      <Svg ref={ref} width={size} height={size} viewBox={`0 0 ${qr.viewBox} ${qr.viewBox}`}>
        <Rect x={0} y={0} width={qr.viewBox} height={qr.viewBox} fill={background} />
        <Path d={qr.d} fill={color} />
        {b && badge ? (
          <>
            <Rect
              x={b.x + pad}
              y={b.x + pad}
              width={b.size - pad * 2}
              height={b.size - pad * 2}
              rx={(b.size - pad * 2) * 0.28}
              fill={badge.imageUri ? background : (badge.color ?? color)}
            />
            {badge.imageUri ? (
              <SvgImage
                x={b.x + pad * 2}
                y={b.x + pad * 2}
                width={b.size - pad * 4}
                height={b.size - pad * 4}
                href={{ uri: badge.imageUri }}
                preserveAspectRatio="xMidYMid slice"
              />
            ) : badge.label ? (
              <SvgText
                x={b.x + b.size / 2}
                y={b.x + b.size / 2}
                fill={background}
                fontSize={b.size * (badge.label.length > 2 ? 0.32 : 0.42)}
                fontWeight="700"
                textAnchor="middle"
                alignmentBaseline="central"
              >
                {badge.label}
              </SvgText>
            ) : null}
          </>
        ) : null}
      </Svg>
    </View>
  );
});
