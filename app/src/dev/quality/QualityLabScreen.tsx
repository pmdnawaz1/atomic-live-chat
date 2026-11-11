import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import ScreenHeader from '../../ui/ScreenHeader';
import { ListGroup, ListRow } from '../../ui/Sheet';
import { useTheme } from '../../theme';
import { useChatStore } from '../../store/chatStore';
import { pickBackupFile } from '../../backup';
import { shareTextAsFile } from '../../export/exportThread';
import { analyzeTurns, buildReport, reportToMarkdown } from './report';
import { clearProbes, probeReportToMarkdown, useProbes } from '../../logging/probes';
import { extractTurns } from './turns';
import { HARD_CASES } from './hardCases';
import type { AnalyzedTurn } from './types';
import type { QualityReport } from './report';
import type { RootStackParamList } from '../../navigation/RootNavigator';

const pct = (n: number): string => `${Math.round(n * 100)}%`;

/**
 * Quality Lab (debug builds only).
 *
 * Takes the conversations that are already on the phone — or a backup file
 * the user picks — grades every answer with the same checks the desktop
 * eval harness uses, and shows which file to change for each failure.
 */
export default function QualityLabScreen() {
  const theme = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const threads = useChatStore((s) => s.threads);
  const [report, setReport] = useState<QualityReport | null>(null);
  const [turns, setTurns] = useState<AnalyzedTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<string>('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const probes = useProbes();
  const failingProbes = probes.statuses.filter((s) => s.failCount > 0);

  const analyze = (label: string, list: Parameters<typeof extractTurns>[0]) => {
    setBusy(true);
    try {
      const graded = analyzeTurns(extractTurns(list));
      setTurns(graded);
      setReport(buildReport(graded));
      setSource(label);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } finally {
      setBusy(false);
    }
  };

  const analyzePhone = () => {
    if (threads.length === 0) {
      Alert.alert('Nothing to analyse', 'There are no conversations on this phone yet.');
      return;
    }
    analyze(`chats on this phone (${threads.length})`, threads);
  };

  const analyzeBackup = async () => {
    try {
      const parsed = await pickBackupFile();
      if (!parsed) return;
      analyze(
        `backup ${parsed.backup.exportedAt ? new Date(parsed.backup.exportedAt).toLocaleDateString() : ''}`.trim(),
        parsed.backup.threads
      );
    } catch (e) {
      Alert.alert('Could not read that file', (e as Error).message);
    }
  };

  const shareReport = async () => {
    if (!report) return;
    const markdown = reportToMarkdown(report, 'Answer quality (device)');
    const result = await shareTextAsFile('quality-report', markdown);
    if (result === 'copied') {
      Alert.alert('Report copied', 'Sharing is unavailable — the report is on your clipboard.');
    }
  };

  const shareProbes = async () => {
    const result = await shareTextAsFile('probe-report', probeReportToMarkdown(probes));
    if (result === 'copied') {
      Alert.alert('Report copied', 'Sharing is unavailable — the report is on your clipboard.');
    }
  };

  const copySuggestions = () => {
    if (!report) return;
    Clipboard.setStringAsync(JSON.stringify(report.suggestions, null, 2)).catch(() => undefined);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const intentRows = useMemo(
    () => (report?.intents ?? []).map((i) => ({ ...i, rate: i.total ? i.pass / i.total : 0 })),
    [report]
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScreenHeader title="Quality Lab" />
      <ScrollView contentContainerStyle={styles.content}>
        <ListGroup
          title="Analyse"
          footer="Grades the answers this phone already has, using the same checks as the desktop eval harness. Nothing leaves the device."
        >
          <ListRow
            icon="analytics-outline"
            title={busy ? 'Working…' : 'Analyse chats on this phone'}
            subtitle={`${threads.length} chat(s)`}
            disabled={busy}
            onPress={analyzePhone}
          />
          <ListRow
            icon="folder-open-outline"
            title="Analyse a backup file"
            subtitle="Pick a backup exported from a phone"
            disabled={busy}
            onPress={() => void analyzeBackup()}
          />
        </ListGroup>

        {report ? (
          <>
            <ListGroup title="Result" footer={source}>
              <ListRow icon="speedometer-outline" title="Overall" value={pct(report.score)} />
              <ListRow
                icon="chatbubbles-outline"
                title="Turns analysed"
                value={`${report.turns} in ${report.threads} thread(s)`}
              />
              <ListRow
                icon="share-outline"
                title="Share report"
                onPress={() => void shareReport()}
              />
              <ListRow
                icon="code-working-outline"
                title="Copy suggested eval cases"
                subtitle={`${report.suggestions.length} case(s)`}
                onPress={copySuggestions}
              />
            </ListGroup>

            {intentRows.length > 0 ? (
              <ListGroup
                title="Intent coverage"
                footer="How often the answer did what the question asked for."
              >
                {intentRows.map((i) => (
                  <ListRow
                    key={i.intent}
                    icon={i.rate >= 0.8 ? 'checkmark-circle-outline' : 'alert-circle-outline'}
                    title={i.intent}
                    value={pct(i.rate)}
                  />
                ))}
              </ListGroup>
            ) : null}

            {report.findings.length > 0 ? (
              <ListGroup title="What to fix" footer="Tap a row for the failing questions.">
                {report.findings.map((f) => (
                  <Pressable
                    key={f.check}
                    onPress={() => setExpanded(expanded === f.check ? null : f.check)}
                    accessibilityRole="button"
                  >
                    <View style={styles.finding}>
                      <View style={styles.findingHead}>
                        <Text style={[styles.findingCheck, { color: theme.text }]}>{f.check}</Text>
                        <Text style={[styles.findingCount, { color: theme.danger }]}>
                          {f.count}×
                        </Text>
                      </View>
                      <Text style={[styles.findingFile, { color: theme.accent }]}>{f.file}</Text>
                      <Text style={[styles.findingFix, { color: theme.textMuted }]}>{f.fix}</Text>
                      {expanded === f.check ? (
                        <View style={styles.examples}>
                          {f.examples.map((ex, i) => (
                            <Text
                              key={`${f.check}-${i}`}
                              style={[styles.exampleText, { color: theme.textMuted }]}
                            >
                              • {ex}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  </Pressable>
                ))}
              </ListGroup>
            ) : null}

            {report.worst.length > 0 ? (
              <ListGroup title="Worst answers">
                {report.worst.map((t) => (
                  <View key={`${t.threadId}-${t.index}`} style={styles.worst}>
                    <Text style={[styles.worstScore, { color: theme.danger }]}>
                      {pct(t.grade.score)} · {t.threadTitle} · turn {t.index} ({t.branch})
                    </Text>
                    <Text style={[styles.worstQuestion, { color: theme.text }]}>{t.question}</Text>
                    <Text style={[styles.worstReply, { color: theme.textMuted }]} numberOfLines={6}>
                      {t.reply}
                    </Text>
                    <Text style={[styles.worstFailed, { color: theme.textMuted }]}>
                      Failed: {t.grade.failed.map((c) => c.name).join(', ') || '—'}
                    </Text>
                  </View>
                ))}
              </ListGroup>
            ) : null}
          </>
        ) : null}

        <ListGroup
          title="Probes"
          footer="Fired-vs-never coverage since launch. Share the report after a full manual pass so a human can see what ran, what failed, and what never fired."
        >
          <ListRow
            icon="checkmark-circle-outline"
            title="Fired"
            value={`${probes.firedCount}/${probes.total}`}
          />
          <ListRow icon="alert-circle-outline" title="Failing" value={`${probes.failedCount}`} />
          <ListRow
            icon="help-circle-outline"
            title="Never fired"
            value={`${probes.neverFired.length}`}
          />
          <ListRow
            icon="share-outline"
            title="Share probe report"
            onPress={() => void shareProbes()}
          />
          <ListRow
            icon="copy-outline"
            title="Copy probe report"
            onPress={() => {
              Clipboard.setStringAsync(probeReportToMarkdown(probes)).catch(() => undefined);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            }}
          />
          <ListRow icon="trash-outline" title="Clear probes" onPress={() => clearProbes()} />
        </ListGroup>
        {failingProbes.length > 0 ? (
          <ListGroup title="Failing probes">
            {failingProbes.map((s) => (
              <ListRow
                key={s.id}
                icon="alert-circle-outline"
                title={s.id}
                value={`${s.failCount}×`}
              />
            ))}
          </ListGroup>
        ) : null}
        <ListGroup
          title="Hard-question bench"
          footer="Difficult questions with the correct answer written next to them. Send one to the chat to see how the phone answers it."
        >
          {HARD_CASES.map((c) => (
            <View key={c.id} style={styles.case}>
              <View style={styles.caseHead}>
                <Text style={[styles.caseId, { color: theme.text }]}>{c.id}</Text>
                {c.hard ? (
                  <Text style={[styles.caseTag, { color: theme.danger }]}>hard</Text>
                ) : null}
              </View>
              <Text style={[styles.caseQuestion, { color: theme.text }]}>{c.question}</Text>
              <Text style={[styles.caseWhy, { color: theme.textMuted }]}>{c.why}</Text>
              <Text style={[styles.caseAnswer, { color: theme.textMuted }]}>{c.answer}</Text>
              <Pressable
                onPress={() => {
                  navigation.navigate('Chat', { prefill: c.question, prefillId: Date.now() });
                  Haptics.selectionAsync();
                }}
                accessibilityRole="button"
                accessibilityLabel={`Ask ${c.id} in the chat`}
                style={({ pressed }) => [styles.caseButton, pressed && { opacity: 0.6 }]}
              >
                <Text style={[styles.caseButtonText, { color: theme.accent }]}>Ask in chat</Text>
              </Pressable>
            </View>
          ))}
        </ListGroup>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 48, gap: 16 },
  finding: { paddingVertical: 12, paddingHorizontal: 16 },
  findingHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  findingCheck: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  findingCount: { fontSize: 13, fontWeight: '600' },
  findingFile: { fontSize: 12, marginTop: 2 },
  findingFix: { fontSize: 12, marginTop: 2 },
  examples: { marginTop: 6, gap: 2 },
  exampleText: { fontSize: 12 },
  worst: { paddingVertical: 12, paddingHorizontal: 16, gap: 4 },
  worstScore: { fontSize: 12, fontWeight: '600' },
  worstQuestion: { fontSize: 14, fontWeight: '500' },
  worstReply: { fontSize: 13 },
  worstFailed: { fontSize: 12 },
  case: { paddingVertical: 12, paddingHorizontal: 16, gap: 4 },
  caseHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  caseId: { fontSize: 13, fontWeight: '600' },
  caseTag: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase' },
  caseQuestion: { fontSize: 14 },
  caseWhy: { fontSize: 12 },
  caseAnswer: { fontSize: 12, fontStyle: 'italic' },
  caseButton: { paddingVertical: 6 },
  caseButtonText: { fontSize: 13, fontWeight: '600' },
});
