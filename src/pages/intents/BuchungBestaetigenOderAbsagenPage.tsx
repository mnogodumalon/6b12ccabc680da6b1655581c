/**
 * Buchungsanfrage bestätigen oder absagen — 3-Schritt-Wizard.
 * Steps: 1) Offene Anfrage wählen → 2) Raum, Zeitraum, Preis und Zahlung ansehen → 3) Bestätigen oder absagen.
 * Reads: buchungen (Anfragen), raeume (Name über die Referenz). Writes: buchungen.status (updateBuchungenEntry via Hook).
 * Composes: IntentWizardShell, EntitySelectStep, StepNav, SummaryStep (variants), SuccessStep (undo).
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { fieldText, fieldDate, fieldNumber, fieldLookup } from '@/lib/journey';
import { useBuchungBestaetigenOderAbsagenFlow } from '@/lib/journey/flows/BuchungBestaetigenOderAbsagen';
import { formatCurrency } from '@/lib/formatters';
import { tx } from '@/i18n';

function fmtDateTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return format(parseISO(iso), 'dd.MM.yyyy HH:mm');
  } catch {
    return iso;
  }
}

export default function BuchungBestaetigenOderAbsagenPage() {
  const [step, setStep] = useState(1);
  const flow = useBuchungBestaetigenOderAbsagenFlow({
    steps: { buchungen: 1 },
    where: { buchungen: r => fieldLookup(r, 'status')?.key === 'angefragt' },
    items: {
      buchungen: (r, ctx) => ({
        id: r.id,
        title: `${fieldText(r, 'vorname')} ${fieldText(r, 'nachname')}`.trim() || tx('Ohne Name'),
        subtitle: [ctx.ref('raum'), fmtDateTime(fieldDate(r, 'beginn'))].filter(Boolean).join(' · '),
      }),
    },
  });

  const pick = flow.pick('buchungen');
  const selectedId = pick.selectedId as string | undefined;
  const rec = selectedId ? flow.picks.buchungen.recordOf(selectedId) : undefined;

  const rows: Array<{ label: string; value: string }> = rec
    ? [
        { label: tx('Raum'), value: flow.picks.buchungen.refLabel(rec, 'raum') ?? '—' },
        { label: tx('Beginn'), value: fmtDateTime(fieldDate(rec, 'beginn')) },
        { label: tx('Ende'), value: fmtDateTime(fieldDate(rec, 'ende')) },
        { label: tx('Mietdauer'), value: tx`${fieldNumber(rec, 'mietdauer_stunden') ?? '—'} Stunden` },
        { label: tx('Mietpreis'), value: formatCurrency(fieldNumber(rec, 'mietpreis') ?? 0) },
        { label: tx('Anfragende Person'), value: `${fieldText(rec, 'vorname')} ${fieldText(rec, 'nachname')}`.trim() || '—' },
        { label: tx('Verein'), value: fieldText(rec, 'verein') || '—' },
        { label: tx('Anlass'), value: fieldText(rec, 'anlass') || '—' },
      ]
    : [];
  const zahlung = rec ? fieldLookup(rec, 'zahlungsstatus') : null;

  return (
    <IntentWizardShell
      title={tx('Buchungsanfrage prüfen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Prüfe eine offene Anfrage und bestätige oder sage sie ab.'),
        needs: [tx('Eine offene Buchungsanfrage')],
      }}
    >
      <WizardStep label={tx('Anfrage')} description={tx('Welche offene Anfrage möchtest du prüfen?')}>
        <EntitySelectStep
          {...flow.picks.buchungen.select}
          {...pick}
          searchPlaceholder={tx('Nachname, Vorname oder Verein …')}
          emptyText={tx('Es gibt keine offenen Buchungsanfragen.')}
        />
      </WizardStep>

      <WizardStep label={tx('Prüfen')} heading={tx('Anfrage ansehen')} description={tx('Raum, Zeitraum, Mietpreis und Zahlung auf einen Blick.')}>
        {rec ? (
          <div className="space-y-4">
            <dl className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {rows.map(row => (
                <div key={row.label} className="flex flex-wrap justify-between gap-2 px-4 py-3">
                  <dt className="text-sm text-muted-foreground">{row.label}</dt>
                  <dd className="min-w-0 break-words text-sm font-medium text-foreground">{row.value}</dd>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <dt className="text-sm text-muted-foreground">{tx('Zahlung')}</dt>
                <dd>
                  <StatusBadge statusKey={zahlung?.key} label={zahlung?.label ?? '—'} />
                </dd>
              </div>
            </dl>
            <StepNav
              onBack={() => setStep(1)}
              onNext={() => flow.validateStep(1)}
              nextStepLabel={tx('Entscheiden')}
            />
          </div>
        ) : (
          <StepNav onBack={() => setStep(1)} nextDisabled>
            {tx('Dieser Schritt braucht die Auswahl aus Schritt 1.')}
          </StepNav>
        )}
      </WizardStep>

      <WizardStep label={tx('Entscheiden')} description={tx('Bestätigen oder absagen — eine Absage gibt den Zeitraum wieder frei.')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            variants={flow.actions}
            whatHappensNext={tx('Bei „Bestätigen“ ist der Raum im Zeitraum belegt, bei „Absagen“ wird er wieder frei.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          next={[
            { label: tx('Nächste Anfrage prüfen'), onClick: () => { flow.submit.reset(); flow.reset(); setStep(1); } },
            { label: tx('Zahlung erfassen'), href: '#/intents/zahlung-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
