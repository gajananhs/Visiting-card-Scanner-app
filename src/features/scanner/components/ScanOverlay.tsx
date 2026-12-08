import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { Rect, Size } from '../geometry';

function roundedRectPath(r: Rect, radius: number): string {
  const { x, y, width: w, height: h } = r;
  const k = Math.min(radius, w / 2, h / 2);
  return [
    `M${x + k},${y}`,
    `H${x + w - k}`,
    `Q${x + w},${y} ${x + w},${y + k}`,
    `V${y + h - k}`,
    `Q${x + w},${y + h} ${x + w - k},${y + h}`,
    `H${x + k}`,
    `Q${x},${y + h} ${x},${y + h - k}`,
    `V${y + k}`,
    `Q${x},${y} ${x + k},${y}`,
    'Z',
  ].join(' ');
}

function cornersPath(r: Rect, radius: number, len: number): string {
  const { x, y, width: w, height: h } = r;
  const k = radius;
  return [
    // top-left
    `M${x},${y + len} V${y + k} Q${x},${y} ${x + k},${y} H${x + len}`,
    // top-right
    `M${x + w - len},${y} H${x + w - k} Q${x + w},${y} ${x + w},${y + k} V${y + len}`,
    // bottom-right
    `M${x + w},${y + h - len} V${y + h - k} Q${x + w},${y + h} ${x + w - k},${y + h} H${x + w - len}`,
    // bottom-left
    `M${x + len},${y + h} H${x + k} Q${x},${y + h} ${x},${y + h - k} V${y + h - len}`,
  ].join(' ');
}

/** Dimmed camera mask with a card-shaped window and animated corner guides. */
export function ScanOverlay({
  size,
  frame,
  color,
  busy,
}: {
  size: Size;
  frame: Rect;
  color: string;
  busy?: boolean;
}) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = busy
      ? withRepeat(withSequence(withTiming(0.35, { duration: 420 }), withTiming(1, { duration: 420 })), -1)
      : withTiming(1, { duration: 200 });
  }, [busy, pulse]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));

  if (!size.width || !size.height) return null;
  const outer = `M0,0 H${size.width} V${size.height} H0 Z`;
  const radius = 18;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={size.width} height={size.height}>
        <Path d={`${outer} ${roundedRectPath(frame, radius)}`} fill="rgba(0,0,0,0.55)" fillRule="evenodd" />
        <Path d={roundedRectPath(frame, radius)} stroke="rgba(255,255,255,0.22)" strokeWidth={1} fill="none" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, style]}>
        <Svg width={size.width} height={size.height}>
          <Path
            d={cornersPath(frame, radius, Math.min(44, frame.width / 5))}
            stroke={color}
            strokeWidth={4}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}
