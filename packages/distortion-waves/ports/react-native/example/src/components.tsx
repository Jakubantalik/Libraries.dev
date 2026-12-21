/* The designs' shared pieces: the round controls and the details table. */

import React from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import { Icon, type IconName } from "./icons";
import { Ink, Inter } from "./theme";

/** The faint light catching the top and bottom of a round control. */
export function Rim({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="white" stopOpacity={0.24} />
          <Stop offset="0.5" stopColor="white" stopOpacity={0.04} />
          <Stop offset="1" stopColor="white" stopOpacity={0.24} />
        </LinearGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2 - 0.375} stroke="url(#rim)" strokeWidth={0.75} fill="none" />
    </Svg>
  );
}

/** A 42pt round control: the back button, the sheet's close button. */
export function RoundButton({ icon, nudge = 0, shadowed = false }: { icon: IconName; nudge?: number; shadowed?: boolean }) {
  return (
    <View style={[styles.round, shadowed && styles.roundShadow]}>
      <View style={{ transform: [{ translateX: nudge }] }}>
        <Icon name={icon} />
      </View>
      <Rim size={42} />
    </View>
  );
}

/** The designs' table: 54pt rows between faint dividers, in a card whose 1pt
    border counts in its layout, as Figma's inside stroke does. */
export function DetailsCard({ rows, inset = 0, style }: { rows: { label: string; value: string; accessory?: IconName }[]; inset?: number; style?: ViewStyle }) {
  return (
    <View style={[styles.card, { paddingVertical: inset }, style]}>
      {rows.map((row, i) => (
        <React.Fragment key={i}>
          {i > 0 && <View style={styles.divider} />}
          <View style={styles.row}>
            <Text style={styles.label}>{row.label}</Text>
            <View style={styles.value}>
              <Text style={styles.valueText}>{row.value}</Text>
              {row.accessory && <Icon name={row.accessory} />}
            </View>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  round: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  roundShadow: {
    shadowColor: "black",
    shadowOpacity: 0.04,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
  },
  card: {
    backgroundColor: Ink.card,
    borderRadius: 24,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: Ink.hairline,
    paddingHorizontal: 18,
  },
  divider: { height: 1, backgroundColor: Ink.divider },
  row: { height: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { fontFamily: Inter.regular, fontSize: 16, color: Ink.faint },
  value: { flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 8 },
  valueText: { fontFamily: Inter.medium, fontSize: 16, color: "white" },
});
