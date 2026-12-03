import { Text, View } from 'react-native';
import { peso } from '../../shared/finance';
import type { Report } from '../../src/types';
import { Button, Card, ui } from './ui';
import { router } from 'expo-router';

export function BalanceSummary({ report }: { report: Report }) {
  return <><Card><Text style={ui.label}>REMAINING BALANCE</Text><Text style={ui.number}>{peso(report.closing_balance)}</Text><Text style={ui.subtitle}>Carried over + income minus expenses this month</Text>{[
    ['Opening balance / carried over', report.opening_balance],
    ['Income received this month', report.income],
    ['Total available balance', report.available_balance],
    ['Expenses this month', report.expense],
  ].map(([label, value]) => <View key={label} style={ui.row}><Text style={[ui.subtitle, { flex: 1 }]}>{label}</Text><Text style={ui.heading}>{peso(value)}</Text></View>)}<Text style={ui.label}>Carryover is automatic. If you previously entered leftover money again as income, review those entries to avoid counting it twice.</Text></Card><CarryoverNotice report={report} /></>;
}
export function CarryoverNotice({ report }: { report: Pick<Report, 'carryover_review'> }) {
  return <>{report.carryover_review.count > 0 && <Card><Text style={ui.heading}>Review possible manual carryovers</Text><Text style={ui.subtitle}>{report.carryover_review.count} income entries mention a carried or remaining balance ({peso(report.carryover_review.amount)}). They are included as recorded and may duplicate money now carried forward automatically. No entries have been changed.</Text>{report.carryover_review.items.map(item => <Text key={item.id} style={ui.subtitle}>{item.transaction_date} · {item.description} · {peso(item.amount)}</Text>)}<Text style={ui.label}>Descriptions cannot identify every manual carryover. Review old entries used to bring money forward.</Text><Button title="Review transactions" secondary onPress={() => router.push('/(tabs)/transactions')} /></Card>}</>;
}
