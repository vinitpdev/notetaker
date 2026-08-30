import { useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  WEEKDAY_LABELS,
  WEEKDAY_PRESET,
  WEEKEND_PRESET,
  addDays,
  buildCheckInMap,
  checkInKey,
  dueHabitsOn,
  eachDateInclusive,
  formatHabitSchedule,
  type HabitCadence,
  type Weekday,
} from "@notetaker/shared";
import { useApp } from "@/context/AppContext";
import { Field, PrimaryButton, Screen } from "@/components/ui";
import { colors } from "@/theme/colors";

type SchedulePreset = "daily" | "weekdays" | "weekends" | "custom";

const SCHEDULE_OPTIONS: { id: SchedulePreset; label: string }[] = [
  { id: "daily", label: "Daily" },
  { id: "weekdays", label: "Weekdays" },
  { id: "weekends", label: "Weekends" },
  { id: "custom", label: "Custom" },
];

function scheduleToCreateOpts(
  preset: SchedulePreset,
  weekdays: Weekday[],
): { cadence: HabitCadence; weekdays: Weekday[] } {
  if (preset === "daily") return { cadence: "daily", weekdays: [] };
  if (preset === "weekdays") return { cadence: "weekly", weekdays: [...WEEKDAY_PRESET] };
  if (preset === "weekends") return { cadence: "weekly", weekdays: [...WEEKEND_PRESET] };
  return { cadence: "weekly", weekdays };
}

export default function HabitsScreen() {
  const { habits: api } = useApp();
  const [name, setName] = useState("");
  const [schedule, setSchedule] = useState<SchedulePreset>("daily");
  const [weekdays, setWeekdays] = useState<Weekday[]>([1, 3, 5]);
  const [creating, setCreating] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const checkMap = useMemo(() => buildCheckInMap(api.checkIns), [api.checkIns]);
  const dueToday = useMemo(
    () => dueHabitsOn(api.habits, api.today),
    [api.habits, api.today],
  );
  const recentDays = useMemo(
    () => eachDateInclusive(addDays(api.today, -13), api.today),
    [api.today],
  );

  const selectSchedule = (preset: SchedulePreset) => {
    setSchedule(preset);
    if (preset === "weekdays") setWeekdays([...WEEKDAY_PRESET]);
    if (preset === "weekends") setWeekdays([...WEEKEND_PRESET]);
    if (preset === "custom" && weekdays.length === 0) setWeekdays([1, 3, 5]);
  };

  const toggleWeekday = (day: Weekday) => {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort(),
    );
  };

  const submit = async () => {
    if (!name.trim()) return;
    const opts = scheduleToCreateOpts(schedule, weekdays);
    if (opts.cadence === "weekly" && opts.weekdays.length === 0) return;
    setCreating(true);
    try {
      await api.create({
        name: name.trim(),
        cadence: opts.cadence,
        weekdays: opts.weekdays,
      });
      setName("");
      setSchedule("daily");
      setWeekdays([1, 3, 5]);
    } catch (e) {
      Alert.alert("Could not create habit", e instanceof Error ? e.message : "Try again.");
    } finally {
      setCreating(false);
    }
  };

  const beginRename = (id: string, current: string) => {
    setRenamingId(id);
    setRenameDraft(current);
  };

  const commitRename = async () => {
    if (!renamingId) return;
    const next = renameDraft.trim();
    if (next) await api.rename(renamingId, next);
    setRenamingId(null);
  };

  return (
    <Screen scroll keyboardOffset={88} style={styles.pad}>
      <Text style={styles.heading}>Today</Text>
      <Text style={styles.sub}>
        Check off what’s due. Custom-day habits only appear on the days you pick.
      </Text>

      <View style={styles.statsRow}>
        <Stat
          label="Perfect"
          value={`${api.stats.percent}%`}
          hint={`${api.stats.perfectDays}/${api.stats.countedDays} · 30d`}
        />
        <Stat label="Streak" value={`${api.streak}`} hint="Perfect days" />
        <Stat
          label="Due"
          value={`${dueToday.length}`}
          hint={
            dueToday.length
              ? `${dueToday.filter((h) => checkMap.has(checkInKey(h.id, api.today))).length} done`
              : "None"
          }
        />
      </View>

      <Text style={styles.section}>Recent</Text>
      <View style={styles.days}>
        {recentDays.map((day) => {
          const due = dueHabitsOn(api.habits, day);
          let tone: "empty" | "partial" | "perfect" | "missed" = "empty";
          if (due.length > 0) {
            const done = due.filter((h) => checkMap.has(checkInKey(h.id, day))).length;
            if (done === due.length) tone = "perfect";
            else if (done === 0 && day < api.today) tone = "missed";
            else if (done > 0) tone = "partial";
            else tone = "missed";
            if (day === api.today && done === 0) tone = "partial";
          }
          return (
            <View
              key={day}
              style={[
                styles.day,
                tone === "perfect" && styles.dayPerfect,
                tone === "partial" && styles.dayPartial,
                tone === "missed" && styles.dayMissed,
                day === api.today && styles.dayToday,
              ]}
            >
              <Text style={styles.dayText}>{day.slice(8)}</Text>
            </View>
          );
        })}
      </View>

      <Text style={styles.section}>Due today</Text>
      {dueToday.length === 0 ? (
        <Text style={styles.empty}>No habits due today.</Text>
      ) : (
        dueToday.map((habit) => {
          const done = checkMap.has(checkInKey(habit.id, api.today));
          return (
            <Pressable
              key={habit.id}
              onPress={() => void api.toggleCheckIn(habit.id, api.today, !done)}
              style={[styles.habitRow, done && styles.habitDone]}
            >
              <View style={[styles.check, done && styles.checkOn]}>
                <Text style={styles.checkMark}>{done ? "✓" : ""}</Text>
              </View>
              <View style={styles.habitBody}>
                <Text style={styles.habitName}>{habit.name}</Text>
                <Text style={styles.habitMeta}>{formatHabitSchedule(habit)}</Text>
              </View>
            </Pressable>
          );
        })
      )}

      <Text style={styles.section}>All habits</Text>
      {api.habits.length === 0 ? (
        <Text style={styles.empty}>No habits yet.</Text>
      ) : (
        api.habits.map((habit) => (
          <View key={habit.id} style={styles.allRow}>
            {renamingId === habit.id ? (
              <TextInput
                autoFocus
                value={renameDraft}
                onChangeText={setRenameDraft}
                onBlur={() => void commitRename()}
                onSubmitEditing={() => void commitRename()}
                style={styles.renameInput}
                placeholderTextColor={colors.inkMuted}
              />
            ) : (
              <Pressable
                style={styles.habitBody}
                onLongPress={() => beginRename(habit.id, habit.name)}
              >
                <Text style={styles.habitName}>{habit.name}</Text>
                <Text style={styles.habitMeta}>{formatHabitSchedule(habit)}</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() =>
                Alert.alert("Delete habit?", `Delete “${habit.name}”?`, [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Delete",
                    style: "destructive",
                    onPress: () => void api.remove(habit.id),
                  },
                ])
              }
            >
              <Text style={styles.delete}>Delete</Text>
            </Pressable>
          </View>
        ))
      )}

      <View style={styles.createCard}>
        <Text style={styles.createTitle}>New habit</Text>
        <Field
          value={name}
          onChangeText={setName}
          placeholder="e.g. Morning stretch"
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
        />
        <Text style={styles.freqLabel}>Frequency</Text>
        <View style={styles.chips}>
          {SCHEDULE_OPTIONS.map((opt) => (
            <Pressable
              key={opt.id}
              onPress={() => selectSchedule(opt.id)}
              style={[styles.chip, schedule === opt.id && styles.chipOn]}
            >
              <Text style={[styles.chipText, schedule === opt.id && styles.chipTextOn]}>
                {opt.label}
              </Text>
            </Pressable>
          ))}
        </View>
        {schedule === "custom" && (
          <View style={styles.chips}>
            {WEEKDAY_LABELS.map((label, idx) => {
              const day = idx as Weekday;
              const on = weekdays.includes(day);
              return (
                <Pressable
                  key={label}
                  onPress={() => toggleWeekday(day)}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        <PrimaryButton
          label="Add habit"
          onPress={() => void submit()}
          loading={creating}
          disabled={!name.trim() || (schedule === "custom" && weekdays.length === 0)}
        />
      </View>
      <View style={{ height: 24 }} />
    </Screen>
  );
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statHint}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 32, gap: 10 },
  heading: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  sub: { color: colors.inkMuted, fontSize: 14, lineHeight: 20, marginBottom: 8 },
  statsRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  stat: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  statLabel: {
    color: colors.inkMuted,
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  statValue: { color: colors.ink, fontSize: 22, fontWeight: "700" },
  statHint: { color: colors.inkMuted, fontSize: 11 },
  section: {
    color: colors.inkMuted,
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.7,
    marginTop: 12,
    marginBottom: 4,
  },
  days: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  day: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  dayPerfect: { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent },
  dayPartial: { backgroundColor: colors.surfaceElevated },
  dayMissed: { backgroundColor: "rgba(0,0,0,0.25)" },
  dayToday: { borderWidth: 1, borderColor: colors.accent },
  dayText: { color: colors.inkMuted, fontSize: 10, fontWeight: "600" },
  empty: { color: colors.inkMuted, fontSize: 14, marginVertical: 8 },
  habitRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 14,
    padding: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  habitDone: {
    backgroundColor: colors.accentSoft,
    borderColor: "rgba(232,168,124,0.35)",
  },
  check: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkMark: { color: "#1a1820", fontWeight: "700", fontSize: 14 },
  habitBody: { flex: 1, minWidth: 0, gap: 2 },
  habitName: { color: colors.ink, fontSize: 15, fontWeight: "600" },
  habitMeta: { color: colors.inkMuted, fontSize: 12 },
  allRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  delete: { color: colors.danger, fontWeight: "600", fontSize: 13 },
  renameInput: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 10,
    backgroundColor: colors.surfaceElevated,
    color: colors.ink,
    fontSize: 15,
  },
  createCard: {
    marginTop: 16,
    borderRadius: 16,
    padding: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  createTitle: { color: colors.ink, fontSize: 15, fontWeight: "600" },
  freqLabel: { color: colors.inkMuted, fontSize: 12, fontWeight: "600" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  chipText: { color: colors.inkSoft, fontSize: 13, fontWeight: "500" },
  chipTextOn: { color: colors.ink },
});
