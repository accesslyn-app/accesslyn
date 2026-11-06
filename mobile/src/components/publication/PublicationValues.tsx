import { Text } from "react-native";
import { AppCard, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { measurements } from "@/services/facilityService";
import type { Values } from "@/services/publicationService";

export function PublicationValues({ title, values }: { title: string; values: Values }) {
  return (
    <AppCard title={title}>
      <Text style={styles.body}>Availability: {values.is_available === null ? "Unknown" : values.is_available ? "Present" : "Absent"}</Text>
      {!Object.keys(values.measurements).length && <Text style={styles.body}>No recorded measurements.</Text>}
      {Object.entries(measurements).map(([key, [label, unit]]) => {
        const value = values.measurements[key as keyof typeof measurements];
        return typeof value === "number" ? <Text style={styles.body} key={key}>{label}: {value} {unit}</Text> : null;
      })}
    </AppCard>
  );
}
