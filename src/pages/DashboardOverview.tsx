import { useMemo, useState } from 'react';
import { format, parseISO, isValid, isSameDay, isAfter } from 'date-fns';
import { IconCalendarEvent, IconCash, IconDoor, IconInbox, IconPlus, IconAlertTriangle, IconDeviceTv, IconRuler2, IconArmchair } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor, countOf } from '@/config/plan';
import { tx, appLabel, dateFnsLocale } from '@/i18n';
import { extractRecordId } from '@/services/livingAppsService';
import { formatCurrency, formatDate, lookupKey } from '@/lib/formatters';
import { useClock, gruss, namen } from '@/lib/polish';
import { Button } from '@/components/ui/button';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { CalendarWidget, type CalendarEvent, type CalendarTone } from '@/components/widgets/CalendarWidget';
import type { EnrichedBuchungen } from '@/types/enriched';

type Filter = 'all' | 'angefragt' | 'bestaetigt' | 'offen' | 'abgesagt';

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { raeume } = data;
  const clock = useClock();
  const [filter, setFilter] = useState<Filter>('all');
  const [roomId, setRoomId] = useState<string>('all');

  const goFor = (b: EnrichedBuchungen) => flowActionFor('buchungen', 'status', b.record_id);
  const crud = useEntityCrud(data, {
    footer: (top) => {
      if (top.type !== 'buchungen') return undefined;
      const b = top.record;
      if (lookupKey(b.fields.status) === 'angefragt') {
        const go = goFor(b);
        return go ? { label: tx('Bestätigen oder absagen'), onClick: go } : undefined;
      }
      if (isPayOpen(b)) {
        const pay = flowActionFor('buchungen', 'zahlungsstatus', b.record_id, 'bezahlt');
        return pay ? { label: tx('Zahlung erfassen'), onClick: pay } : undefined;
      }
      return undefined;
    },
  });
  const all: EnrichedBuchungen[] = crud.enriched.buchungen;

  const todayKey = format(clock, 'yyyy-MM-dd');
  const inRoom = (b: EnrichedBuchungen) => roomId === 'all' || extractRecordId(b.fields.raum) === roomId;
  const scoped = all.filter(inRoom);
  const keyOf = (b: EnrichedBuchungen) => lookupKey(b.fields.status);
  const startOf = (b: EnrichedBuchungen) => (b.fields.beginn ? parseISO(b.fields.beginn) : null);

  const angefragt = scoped.filter(b => keyOf(b) === 'angefragt').sort((a, b) => (a.fields.beginn ?? '').localeCompare(b.fields.beginn ?? ''));
  const kommend = scoped.filter(b => keyOf(b) === 'bestaetigt' && (b.fields.ende ?? '') >= format(clock, "yyyy-MM-dd'T'HH:mm"));
  const offeneZahlung = scoped.filter(isPayOpen).sort((a, b) => (a.fields.beginn ?? '').localeCompare(b.fields.beginn ?? ''));
  const abgesagt = scoped.filter(b => keyOf(b) === 'abgesagt');
  const offenSumme = offeneZahlung.reduce((s, b) => s + (b.fields.mietpreis ?? 0), 0);

  const matches = (b: EnrichedBuchungen) => {
    const k = keyOf(b);
    if (filter === 'all') return k !== 'abgesagt';
    if (filter === 'offen') return isPayOpen(b);
    return k === filter;
  };
  const events: CalendarEvent[] = useMemo(() => scoped.filter(matches).flatMap(b => {
    if (!b.fields.beginn) return [];
    const k = keyOf(b);
    const tone: CalendarTone = k === 'angefragt' ? 'warning' : k === 'abgesagt' ? 'destructive' : isPayOpen(b) ? 'primary' : 'success';
    return [{
      id: b.record_id,
      start: b.fields.beginn,
      end: b.fields.ende,
      title: b.fields.verein || `${b.fields.vorname ?? ''} ${b.fields.nachname ?? ''}`.trim(),
      subtitle: b.raumName,
      tone,
    }];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [all, filter, roomId]);

  const open = (id: string) => { const r = all.find(b => b.record_id === id); if (r) crud.buchungen.openDetail(r); };

  const heroGo = angefragt[0] ? goFor(angefragt[0]) : null;

  // Raumtafel-Karte: gewählter Raum (oder der erste)
  const tafelRaum = raeume.find(r => r.record_id === roomId) ?? raeume[0];
  const tafelZeiten = tafelRaum
    ? all.filter(b => extractRecordId(b.fields.raum) === tafelRaum.record_id && keyOf(b) !== 'abgesagt' && b.fields.beginn && isSameDay(parseISO(b.fields.beginn), clock))
        .sort((a, b) => (a.fields.beginn ?? '').localeCompare(b.fields.beginn ?? ''))
    : [];

  const heute = all.filter(b => keyOf(b) === 'bestaetigt' && b.fields.beginn?.startsWith(todayKey));
  const naechste = all.filter(b => keyOf(b) !== 'abgesagt' && startOf(b) && isAfter(startOf(b)!, clock))
    .sort((a, b) => (a.fields.beginn ?? '').localeCompare(b.fields.beginn ?? ''))[0];

  const who = (b: EnrichedBuchungen) => b.fields.verein || `${b.fields.vorname ?? ''} ${b.fields.nachname ?? ''}`.trim();
  const when = (b: EnrichedBuchungen) => {
    const s = startOf(b);
    const e = b.fields.ende ? parseISO(b.fields.ende) : null;
    return s && isValid(s) ? `${format(s, 'EEE dd.MM. HH:mm', { locale: dateFnsLocale() })}${e && isValid(e) ? `–${format(e, 'HH:mm')}` : ''}` : '';
  };

  const context = (() => {
    if (angefragt.length > 0) return tx`${gruss(clock)} ${namen(angefragt.map(b => who(b)))} wartet auf deine Antwort.`;
    if (heute.length > 0) return tx`${gruss(clock)} Heute ist ${namen(heute.map(b => who(b)))} im Haus.`;
    if (naechste) return tx`${gruss(clock)} Nächste Buchung: ${who(naechste)}, ${when(naechste)}.`;
    return tx`${gruss(clock)} Noch keine Buchungen — die Räume sind frei.`;
  })();

  const roomChip = (id: string, label: string) => (
    <Button key={id} size="sm" variant={roomId === id ? 'default' : 'outline'} onClick={() => setRoomId(id)} className="shrink-0">{label}</Button>
  );
  const toggle = (f: Filter) => setFilter(cur => (cur === f ? 'all' : f));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{tx('Bürgerhaus — Raumbuchungen')}</h1>
          <p className="text-muted-foreground">{context}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="#/ansicht/praesentation" target="_blank" rel="noreferrer"><IconDeviceTv size={16} className="shrink-0" />{tx('Raumtafel öffnen')}</a>
          </Button>
          {crud.buchungen.canWrite && (
            <Button size="sm" onClick={() => crud.buchungen.openCreate({ status: 'angefragt', zahlungsstatus: 'offen', ...(roomId !== 'all' ? { raum: roomId } : {}) })}>
              <IconPlus size={16} className="shrink-0" />{tx('Neue Buchung')}
            </Button>
          )}
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={angefragt.length > 0 && (
          <HeroBanner
            icon={<IconAlertTriangle size={18} />}
            action={heroGo
              ? { label: tx('Prüfen'), onClick: heroGo }
              : { label: tx('Anfragen zeigen'), onClick: () => setFilter('angefragt') }}
          >
            <b>{countOf('buchungen', angefragt.length, appLabel('buchungen'))}</b> {tx('warten auf Bestätigung')} — {tx`zuerst ${who(angefragt[0])}, ${when(angefragt[0])}`}.
          </HeroBanner>
        )}
        kpis={(
          <StatStrip>
            <StatStripItem
              title={tx('Bestätigt & kommend')} value={kommend.length}
              icon={<IconCalendarEvent size={18} className="text-muted-foreground" />}
              tone="success" onClick={() => toggle('bestaetigt')} active={filter === 'bestaetigt'}
            />
            <StatStripItem
              title={tx('Zahlung offen')} value={offeneZahlung.length > 0 ? `${offeneZahlung.length} · ${formatCurrency(offenSumme)}` : tx('Alles bezahlt')}
              icon={<IconCash size={18} className="text-muted-foreground" />}
              tone={offeneZahlung.length > 0 ? 'warning' : 'default'} onClick={() => toggle('offen')} active={filter === 'offen'}
            />
            <StatStripItem
              title={tx('Abgesagt (Zeit frei)')} value={abgesagt.length}
              icon={<IconInbox size={18} className="text-muted-foreground" />}
              onClick={() => toggle('abgesagt')} active={filter === 'abgesagt'}
            />
          </StatStrip>
        )}
        primary={(
          <div className="space-y-3">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {roomChip('all', tx('Alle Räume'))}
              {raeume.map(r => roomChip(r.record_id, r.fields.raumname ?? '—'))}
            </div>
            <CalendarWidget
              events={events}
              defaultView="week"
              weekStartsOn={1}
              dayStartHour={7}
              dayEndHour={23}
              onEventClick={ev => open(ev.id)}
              onEmptyClick={crud.buchungen.canWrite ? (d) => crud.buchungen.openCreate({
                status: 'angefragt', zahlungsstatus: 'offen',
                beginn: format(d, "yyyy-MM-dd'T'HH:mm"),
                ...(roomId !== 'all' ? { raum: roomId } : {}),
              }) : undefined}
            />
          </div>
        )}
        aside={(
          <>
            <WorkList
              title={tx('Zahlung offen')}
              icon={<IconCash size={16} />}
              items={offeneZahlung.map(b => {
                const pay = flowActionFor('buchungen', 'zahlungsstatus', b.record_id, 'bezahlt');
                return {
                  id: b.record_id,
                  title: who(b),
                  secondLine: <><span className="font-medium text-amber-600">{formatCurrency(b.fields.mietpreis ?? 0)}</span><span className="text-muted-foreground"> · {b.raumName} · {when(b)}</span></>,
                  action: pay ? { label: tx('Bezahlt'), onClick: pay } : undefined,
                };
              })}
              onItemClick={open}
              empty={{ text: naechste ? tx`Alles bezahlt — nächste Buchung: ${who(naechste)}` : tx('Alles bezahlt.') }}
            />
            <WorkList
              title={tx('Anfragen zur Entscheidung')}
              icon={<IconInbox size={16} />}
              items={angefragt.map(b => {
                const go = goFor(b);
                return {
                  id: b.record_id,
                  title: who(b),
                  secondLine: <><span className="font-medium text-amber-600">{tx('Angefragt')}</span><span className="text-muted-foreground"> · {b.raumName} · {when(b)}</span></>,
                  action: go ? { label: tx('Prüfen'), onClick: go } : undefined,
                };
              })}
              onItemClick={open}
              empty={{ text: naechste ? tx`Keine offenen Anfragen — nächste Buchung: ${who(naechste)}, ${when(naechste)}` : tx('Keine offenen Anfragen.') }}
            />
            {tafelRaum && (
              <div className="overflow-hidden rounded-xl border bg-card">
                <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
                  <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold"><IconDoor size={16} className="shrink-0" /><span className="truncate">{tx('Raumtafel')} · {tafelRaum.fields.raumname}</span></h2>
                  <Button size="sm" variant="ghost" onClick={() => crud.raeume.openDetail(tafelRaum)}>{tx('Details')}</Button>
                </div>
                <div className="space-y-3 p-4">
                  {tafelRaum.fields.foto && <img src={tafelRaum.fields.foto} alt={tafelRaum.fields.raumname ?? ''} className="h-28 w-full rounded-lg object-cover" />}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    {tafelRaum.fields.groesse_qm != null && <span className="inline-flex items-center gap-1"><IconRuler2 size={14} className="shrink-0" />{tafelRaum.fields.groesse_qm} m²</span>}
                    {tafelRaum.fields.bestuhlung && <span className="inline-flex items-center gap-1"><IconArmchair size={14} className="shrink-0" />{tafelRaum.fields.bestuhlung.label}</span>}
                  </div>
                  {(tafelRaum.fields.ausstattung ?? []).length > 0 && (
                    <p className="text-sm">{(tafelRaum.fields.ausstattung ?? []).map(a => a.label).join(' · ')}</p>
                  )}
                  <div>
                    <p className="mb-1 text-xs font-medium uppercase text-muted-foreground">{tx('Heute belegt')} · {formatDate(todayKey)}</p>
                    {tafelZeiten.length === 0
                      ? <p className="text-sm text-muted-foreground">{tx('Heute ist der Raum frei.')}</p>
                      : <ul className="space-y-1 text-sm">{tafelZeiten.map(b => (
                          <li key={b.record_id}>{b.fields.beginn ? format(parseISO(b.fields.beginn), 'HH:mm') : ''}–{b.fields.ende ? format(parseISO(b.fields.ende), 'HH:mm') : ''}</li>
                        ))}</ul>}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      />
      {crud.surfaces}
    </div>
  );
}

function isPayOpen(b: EnrichedBuchungen): boolean {
  const s = lookupKey(b.fields.status);
  const z = lookupKey(b.fields.zahlungsstatus);
  return s !== 'abgesagt' && z !== 'bezahlt' && z !== 'erstattet';
}
