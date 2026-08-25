/**
 * Everything ever written, newest first.
 *
 * Stamped by the database itself -- `created_by` and `created_at` are not
 * something the app fills in and could get wrong -- which is the point of
 * showing it at all. If a figure looks odd, this is the screen that says when
 * it was recorded and by whom.
 *
 * It is capped at 300 entries rather than paged. A committee of ten writes
 * about a dozen rows a month, so 300 is over two years; the alternative is a
 * pager somebody has to work for a list nobody scrolls to the bottom of.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import Screen from "../../src/components/ui/Screen.js";
import {
  Body, Button, Card, CardHeader, DataRow, EmptyState, Money, Small,
} from "../../src/components/ui/index.js";
import { EntryKind } from "../../src/components/committee/index.js";
import { useLedger, useSession } from "../../src/lib/session.js";
import { getActivity, getActivityActors } from "../../src/db/data-service.js";
import { dateTime, dayMonth, monthName } from "../../src/lib/date-helpers.js";
import { space } from "../../src/lib/theme.js";

const LIMIT = 300;

export default function ActivityScreen() {
  const { revise } = useSession();
  const [actorId, setActorId] = useState(null);

  const { data } = useLedger(() => ({
    entries: getActivity({ userId: actorId, limit: LIMIT }),
    actors: getActivityActors(),
  }), [actorId]);

  if (!data) return <Screen title=" " back />;
  const { entries, actors } = data;

  return (
    <Screen
      title="Activity"
      back
      description="Every entry ever written, newest first, with when it was recorded and by whom."
      onRefresh={revise}
      actions={
        actors.length > 1 ? (
          <>
            <Button
              small
              onPress={() => setActorId(null)}
              style={actorId === null ? { borderWidth: 2 } : null}
            >
              Everybody
            </Button>
            {actors.map((actor) => (
              <Button
                key={actor.id}
                small
                onPress={() => setActorId(actor.id)}
                style={actorId === actor.id ? { borderWidth: 2 } : null}
              >
                {actor.full_name}
              </Button>
            ))}
          </>
        ) : null
      }
    >
      <Card>
        <CardHeader
          title={entries.length >= LIMIT ? `The most recent ${LIMIT}` : `${entries.length} entries`}
          description="Nothing here can be edited or deleted. A mistake is corrected by reversing it, and both rows stay."
        />

        {entries.length === 0 ? (
          <EmptyState icon="activity" title="Nothing recorded yet" />
        ) : (
          entries.map((entry) => {
            const cancelled = entry.reversed_by_entry_id || entry.reverses_entry_id;
            return (
              <DataRow key={entry.id} muted={Boolean(cancelled)}>
                <View style={s.top}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Body style={{ fontWeight: "600" }}>{entry.full_name}</Body>
                    <EntryKind entry={entry} />
                  </View>
                  <Money value={entry.fund_delta} tone="auto" bold signed />
                </View>

                <Small>
                  {`${monthName(entry.period_month)} · dated ${dayMonth(entry.entry_date)} · ` +
                   `recorded ${dateTime(entry.created_at)} by ${entry.created_by_name ?? "unknown"}`}
                </Small>

                {entry.note ? <Small>{entry.note}</Small> : null}
              </DataRow>
            );
          })
        )}
      </Card>
    </Screen>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
});
