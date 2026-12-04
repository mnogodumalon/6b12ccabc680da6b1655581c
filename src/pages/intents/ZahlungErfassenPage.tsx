/**
 * Zahlung erfassen — 2-Schritt-Wizard + Prüfen.
 * Steps: 1) Bestätigte Buchung auswählen → 2) Zahlungsstatus setzen → 3) Prüfen & als bezahlt/erstattet erfassen.
 * Reads: buchungen (raum, beginn, ende, mietpreis, nachname, status, zahlungsstatus). Writes: buchungen.zahlungsstatus (update).
 * Composes: IntentWizardShell, WizardStep, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldDate, fieldNumber, fieldLookup } from '@/lib/journey';
import { useZahlungErfassenFlow } from '@/lib/journey/flows/ZahlungErfassen';
import { tx } from '@/i18n';

function shortDate(iso: string | null): string {
  if (!iso) return '';
  try {
    return format(parseISO(iso), 'dd.MM.yyyy HH:mm');
  } catch {
    return iso;
  }
}

export default function ZahlungErfassenPage() {
  const [step, setStep] = useState(1);
  const flow = useZahlungErfassenFlow({
    steps: { buchungen: 1, zahlungsstatus: 2 },
    items: {
      buchungen: (r, ctx) => {
        const preis = fieldNumber(r, 'mietpreis');
        const zahl = fieldLookup(r, 'zahlungsstatus')?.label;
        return {
          id: r.id,
          title: `${fieldText(r, 'nachname')} — ${ctx.ref('raum') ?? tx('Ohne Raum')}`.trim(),
          subtitle: [shortDate(fieldDate(r, 'beginn')), preis != null ? `${preis.toFixed(2)} €` : '', zahl ?? '']
            .filter(Boolean)
            .join(' · '),
        };
      },
    },
    where: {
      buchungen: r => fieldLookup(r, 'status')?.key === 'bestaetigt',
    },
  });

  return (
    <IntentWizardShell
      title={tx('Zahlung erfassen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Zahlungsstatus einer bestätigten Buchung setzen.'),
        needs: [tx('Eine bestätigte Buchung')],
      }}
    >
      <WizardStep label={tx('Buchung')} description={tx('Welche bestätigte Buchung wurde bezahlt oder erstattet?')}>
        <EntitySelectStep
          {...flow.picks.buchungen.select}
          {...flow.pick('buchungen')}
          searchPlaceholder={tx('Nachname, Vorname oder Verein …')}
          emptyText={tx('Keine bestätigte Buchung gefunden.')}
        />
      </WizardStep>
      <WizardStep label={tx('Zahlungsstatus')} description={tx('Wie ist der aktuelle Zahlungsstand?')} needs={['buchungen']}>
        <div className="space-y-4">
          <Bound form={flow.forms.buchungen} name="zahlungsstatus" />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>
      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            variants={flow.actions}
            whatHappensNext={tx('Der Zahlungsstatus der Buchung wird sofort aktualisiert.')}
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
            { label: tx('Weitere Zahlung erfassen'), onClick: () => { flow.reset(); setStep(1); } },
            { label: tx('Buchungsanfrage bestätigen oder absagen'), href: '#/intents/buchung-bestaetigen-oder-absagen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
