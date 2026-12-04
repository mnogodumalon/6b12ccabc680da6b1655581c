/**
 * Raumtafel — Vollbild-Ansicht ohne Bedienrahmen (#/ansicht/praesentation).
 * Zeigt den gewählten Raum mit Foto, Größe, Bestuhlung, Ausstattung, Lageplan
 * und die heutigen belegten Zeiten ohne Namen. Aktualisiert sich alle 30 s.
 */
import { useState } from 'react';
import { format, parseISO, isSameDay } from 'date-fns';
import { useLiveRecords } from '@/hooks/useLiveRecords';
import { tx, dateFnsLocale } from '@/i18n';
import { countOf } from '@/config/plan';
import { extractRecordId } from '@/services/livingAppsService';
import { lookupKey } from '@/lib/formatters';
import { useClock } from '@/lib/polish';
import { RaumBuchenQr } from '@/components/widgets/JoinQr';

const BODY = { fontSize: 'clamp(1.5rem, 2.8vh, 3rem)' } as const;
const SMALL = { fontSize: 'clamp(1.25rem, 2.2vh, 2.25rem)' } as const;

export default function PraesentationView() {
  const raeume = useLiveRecords('raeume', { intervalMs: 30000 });
  const buchungen = useLiveRecords('buchungen', { intervalMs: 30000 });
  const clock = useClock();
  const [selected, setSelected] = useState<string | null>(null);

  const room = raeume.records.find(r => r.record_id === selected) ?? raeume.records[0];
  const times = room
    ? buchungen.records
        .filter(b => extractRecordId(b.fields.raum) === room.record_id && lookupKey(b.fields.status) !== 'abgesagt' && b.fields.beginn && isSameDay(parseISO(b.fields.beginn), clock))
        .sort((a, b) => (a.fields.beginn ?? '').localeCompare(b.fields.beginn ?? ''))
    : [];
  const live = !raeume.stale && !buchungen.stale && !raeume.error && !buchungen.error;
  const failed = (raeume.error && raeume.records.length === 0) ? raeume : (buchungen.error && buchungen.records.length === 0) ? buchungen : null;

  return (
    <main className="flex min-h-dvh flex-col gap-6 bg-background p-8 text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-semibold" style={{ fontSize: 'clamp(2rem, 4.5vh, 4.5rem)' }}>{tx('Raumtafel')} · {format(clock, 'EEEE, dd.MM.yyyy', { locale: dateFnsLocale() })}</h1>
        <div className="flex items-center gap-4" style={SMALL}>
          <span className={live ? 'font-medium text-emerald-600' : 'font-medium text-amber-600'}>● {live ? tx('Live') : tx('Verbindung gestört')}</span>
          <span className="text-muted-foreground">{countOf('raeume', raeume.records.length, tx('Räume'))}</span>
        </div>
      </header>

      {failed && (
        <p role="alert" data-live-error className="text-destructive" style={BODY}>
          {failed.unauthorized ? tx('Bitte melde dich an, um diese Ansicht zu sehen.') : tx('Die Daten konnten nicht geladen werden.')}
        </p>
      )}

      <nav className="flex flex-wrap gap-3">
        {raeume.records.map(r => (
          <button
            key={r.record_id}
            type="button"
            onClick={() => setSelected(r.record_id)}
            className={`rounded-xl border px-6 py-3 font-medium ${room?.record_id === r.record_id ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'}`}
            style={SMALL}
          >
            {r.fields.raumname}
          </button>
        ))}
      </nav>

      {room && (
        <div className="grid flex-1 gap-8 lg:grid-cols-2">
          <section className="space-y-5">
            <h2 className="font-semibold" style={{ fontSize: 'clamp(2rem, 4.5vh, 4.5rem)' }}>{room.fields.raumname}</h2>
            {room.fields.foto && <img src={room.fields.foto} alt={room.fields.raumname ?? ''} className="max-h-[40vh] w-full rounded-2xl object-cover" />}
            <p style={BODY}>
              {room.fields.groesse_qm != null && <span>{room.fields.groesse_qm} m²</span>}
              {room.fields.bestuhlung && <span> · {room.fields.bestuhlung.label}</span>}
            </p>
            {(room.fields.ausstattung ?? []).length > 0 && (
              <p className="text-muted-foreground" style={BODY}>{(room.fields.ausstattung ?? []).map(a => a.label).join(' · ')}</p>
            )}
            {room.fields.lageplan && <img src={room.fields.lageplan} alt={tx('Lageplan')} className="max-h-[28vh] rounded-xl border bg-card object-contain" />}
          </section>

          <section className="space-y-5">
            <h2 className="font-semibold" style={{ fontSize: 'clamp(2rem, 4.5vh, 4.5rem)' }}>{tx('Heute belegt')}</h2>
            {times.length === 0 ? (
              <p className="text-emerald-600" style={BODY}>{tx('Heute ist der Raum frei.')}</p>
            ) : (
              <ul className="space-y-3">
                {times.map(b => (
                  <li key={b.record_id} className="rounded-xl border bg-card px-6 py-4 font-medium" style={BODY}>
                    {b.fields.beginn ? format(parseISO(b.fields.beginn), 'HH:mm') : ''} – {b.fields.ende ? format(parseISO(b.fields.ende), 'HH:mm') : ''} {tx('Uhr')}
                  </li>
                ))}
              </ul>
            )}
            <div className="pt-4">
              <p className="mb-2 text-muted-foreground" style={SMALL}>{tx('Raum buchen:')}</p>
              <RaumBuchenQr size="22vh" />
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
